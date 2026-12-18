// Tasks tab: projects, kanban board, weekly planner tasks.
import { DESTRUCTIVE, READ, WRITE, defined, deleteByIds, fetchAll, getOrThrow, nextPosition, unwrap } from './util.mjs'

const BOARD_COLUMNS = ['backlog', 'todo', 'in_progress', 'done']
const PRIORITIES = ['low', 'normal', 'medium', 'high']
const POSITION_STEP = 1000 // same step as ProjectKanbanBoard
const TASK_FIELDS =
  'id,project_id,parent_task_id,recurring_task_id,title,description,date,scheduled_time,priority,tag,todos,status,board_status,board_position,created_at,updated_at'

export function registerTaskTools({ tool, supabase, z }) {
  /** Same rule as the app: a closed task is always in Done; null/unknown means To do. */
  function effectiveColumn(task) {
    if (task.status === 'closed') return 'done'
    return ['backlog', 'todo', 'in_progress'].includes(task.board_status) ? task.board_status : 'todo'
  }

  function columnFields(column) {
    if (column === 'done') return { board_status: 'done', status: 'closed' }
    return { board_status: column, status: 'open' }
  }

  const toTodos = (items = []) => items.map((text) => ({ id: crypto.randomUUID(), text, done: false }))

  const getProject = (id) => getOrThrow(supabase, 'tasks_projects', id, 'id,name,color', 'Project')

  /** Board rows as the app shows them: top-level tasks, recurring series only up to today. */
  function boardFilter(query) {
    const today = new Date().toISOString().slice(0, 10)
    return query.is('parent_task_id', null).or(`recurring_task_id.is.null,date.lte.${today}`)
  }

  async function fetchProjectTasks(projectId, fields = TASK_FIELDS) {
    return fetchAll(() =>
      boardFilter(supabase.from('tasks_items').select(fields))
        .eq('project_id', projectId)
        .order('board_position', { ascending: true, nullsFirst: false })
        .order('date', { ascending: true })
        .order('id', { ascending: true })
    )
  }

  async function lastPositionByColumn(projectId) {
    const last = Object.fromEntries(BOARD_COLUMNS.map((c) => [c, 0]))
    if (!projectId) return last
    for (const t of await fetchProjectTasks(projectId, 'id,status,board_status,board_position')) {
      const col = effectiveColumn(t)
      last[col] = Math.max(last[col], t.board_position ?? 0)
    }
    return last
  }

  const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
  const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)

  tool(
    'list_projects',
    { title: 'List projects', description: 'List the user’s task projects with task counts per kanban column.', annotations: READ },
    async () => {
      const [projects, tasks] = await Promise.all([
        supabase.from('tasks_projects').select('id,name,color,position,created_at').order('position', { ascending: true }).then(unwrap),
        fetchAll(() =>
          boardFilter(supabase.from('tasks_items').select('id,project_id,status,board_status'))
            .not('project_id', 'is', null)
            .order('id', { ascending: true })
        ),
      ])
      return (projects ?? []).map((p) => {
        const counts = Object.fromEntries(BOARD_COLUMNS.map((c) => [c, 0]))
        for (const t of tasks) if (t.project_id === p.id) counts[effectiveColumn(t)]++
        return { ...p, task_counts: counts }
      })
    }
  )

  tool(
    'get_project',
    { title: 'Get project board', description: 'Get a project and its tasks grouped by kanban column.', input: { project_id: z.string().uuid() }, annotations: READ },
    async ({ project_id }) => {
      const project = await getProject(project_id)
      const board = Object.fromEntries(BOARD_COLUMNS.map((c) => [c, []]))
      for (const t of await fetchProjectTasks(project_id)) board[effectiveColumn(t)].push(t)
      return { project, board }
    }
  )

  tool(
    'list_tasks',
    {
      title: 'Find tasks',
      description:
        'Find tasks across all projects, including tasks without a project, subtasks and recurring instances. Filter by date range (weekly planner), status, project or text.',
      input: {
        date_from: date.optional(),
        date_to: date.optional(),
        status: z.enum(['open', 'closed']).optional(),
        project_id: z.string().uuid().nullable().optional().describe('null = only tasks without a project'),
        search: z.string().max(200).optional().describe('Matches title, description and tag'),
        limit: z.number().int().min(1).max(500).default(200),
      },
      annotations: READ,
    },
    async ({ date_from, date_to, status, project_id, search, limit }) => {
      const filtered = (fields, options) => {
        let q = supabase.from('tasks_items').select(fields, options)
        if (date_from) q = q.gte('date', date_from)
        if (date_to) q = q.lte('date', date_to)
        if (status) q = q.eq('status', status)
        if (project_id === null) q = q.is('project_id', null)
        else if (project_id) q = q.eq('project_id', project_id)
        return q.order('date', { ascending: true }).order('position', { ascending: true }).order('id', { ascending: true })
      }
      const needle = search?.trim().toLowerCase()
      if (!needle) {
        // One page plus the database's count instead of every matching row.
        const { data, count, error } = await filtered(TASK_FIELDS, { count: 'exact' }).range(0, limit - 1)
        if (error) throw error
        const total = count ?? data.length
        return { total, truncated: total > limit, tasks: data }
      }
      // Search scans the text columns only, then reads the full rows of the first page.
      const hits = (await fetchAll(() => filtered('id,title,description,tag'))).filter((t) =>
        [t.title, t.description, t.tag].some((v) => String(v ?? '').toLowerCase().includes(needle))
      )
      const pageIds = hits.slice(0, limit).map((t) => t.id)
      const byId = new Map()
      if (pageIds.length) {
        for (const t of unwrap(await supabase.from('tasks_items').select(TASK_FIELDS).in('id', pageIds)) ?? []) byId.set(t.id, t)
      }
      return { total: hits.length, truncated: hits.length > limit, tasks: pageIds.map((id) => byId.get(id)).filter(Boolean) }
    }
  )

  tool(
    'create_project',
    {
      title: 'Create project',
      description: 'Create a new task project. Check list_projects first so you do not create a duplicate.',
      input: { name: z.string().min(1).max(120), color: z.string().max(32).optional().describe('Optional color, e.g. #6366f1') },
      annotations: WRITE,
    },
    async ({ name, color }, user) => {
      const position = await nextPosition(supabase, 'tasks_projects')
      return unwrap(
        await supabase
          .from('tasks_projects')
          .insert({ user_id: user.id, name: name.trim(), position, ...(color ? { color } : {}) })
          .select('id,name,color,position')
          .single()
      )
    }
  )

  tool(
    'update_project',
    {
      title: 'Update project',
      description: 'Rename, recolor or reorder a task project.',
      input: {
        project_id: z.string().uuid(),
        name: z.string().min(1).max(120).optional(),
        color: z.string().max(32).optional(),
        position: z.number().int().min(0).optional(),
      },
      annotations: WRITE,
    },
    async ({ project_id, ...fields }) => {
      const patch = defined(fields)
      if (Object.keys(patch).length === 0) throw new Error('Nothing to update.')
      await getProject(project_id)
      return unwrap(await supabase.from('tasks_projects').update(patch).eq('id', project_id).select('id,name,color,position').single())
    }
  )

  tool(
    'delete_project',
    {
      title: 'Delete project',
      description: 'Permanently delete a task project. Its tasks are kept but lose the project.',
      input: { project_id: z.string().uuid() },
      annotations: DESTRUCTIVE,
    },
    async ({ project_id }) => {
      const project = await getProject(project_id)
      await deleteByIds(supabase, 'tasks_projects', [project_id])
      return { deleted: project }
    }
  )

  const taskInput = z.object({
    title: z.string().min(1).max(300),
    description: z.string().max(10000).optional(),
    column: z.enum(BOARD_COLUMNS).default('todo').describe('Kanban column'),
    priority: z.enum(PRIORITIES).default('normal'),
    tag: z.string().max(60).optional(),
    date: date.optional().describe('YYYY-MM-DD. With a date the task also shows in the weekly planner; without it, only on the board.'),
    time: time.optional().describe('HH:mm, 24-hour'),
    checklist: z.array(z.string().min(1).max(300)).max(50).optional().describe('Sub-items shown as a checklist'),
  })

  tool(
    'create_tasks',
    {
      title: 'Create tasks',
      description:
        'Create one or more tasks, appended to the end of their kanban columns. Without project_id they go to the weekly planner (then give each a date). Recurring series cannot be created here.',
      input: { project_id: z.string().uuid().optional(), tasks: z.array(taskInput).min(1).max(100) },
      annotations: WRITE,
    },
    async ({ project_id, tasks }, user) => {
      if (project_id) await getProject(project_id)
      const last = await lastPositionByColumn(project_id)
      const rows = tasks.map((t, i) => {
        last[t.column] += POSITION_STEP
        return {
          user_id: user.id,
          project_id: project_id ?? null,
          title: t.title.trim(),
          description: t.description ?? null,
          date: t.date ?? null,
          scheduled_time: t.time ?? null,
          position: i,
          priority: t.priority,
          tag: t.tag ?? null,
          todos: toTodos(t.checklist),
          board_position: last[t.column],
          ...columnFields(t.column),
        }
      })
      const data = unwrap(await supabase.from('tasks_items').insert(rows).select('id,title,date,board_status,status'))
      return { created: data.length, tasks: data }
    }
  )

  tool(
    'update_task',
    {
      title: 'Update task',
      description: 'Edit a task, tick checklist items, or move it to another kanban column / project. Only the given fields change.',
      input: {
        task_id: z.string().uuid(),
        title: z.string().min(1).max(300).optional(),
        description: z.string().max(10000).optional(),
        column: z.enum(BOARD_COLUMNS).optional().describe('Move to this column (appended at the end); done also completes it'),
        priority: z.enum(PRIORITIES).optional(),
        tag: z.string().max(60).optional(),
        date: date.nullable().optional(),
        time: time.nullable().optional(),
        project_id: z.string().uuid().nullable().optional(),
        checklist: z
          .array(z.object({ id: z.string().optional(), text: z.string().min(1).max(300), done: z.boolean().default(false) }))
          .max(50)
          .optional()
          .describe('Replaces the whole checklist; keep the ids of existing items'),
      },
      annotations: WRITE,
    },
    async ({ task_id, column, project_id, time: at, checklist, ...fields }) => {
      const task = await getOrThrow(supabase, 'tasks_items', task_id, 'id,project_id', 'Task')
      const patch = defined(fields)
      if (at !== undefined) patch.scheduled_time = at
      if (checklist) patch.todos = checklist.map((c) => ({ id: c.id || crypto.randomUUID(), text: c.text, done: c.done }))
      if (project_id !== undefined) {
        if (project_id) await getProject(project_id)
        patch.project_id = project_id
      }
      const targetProject = project_id === undefined ? task.project_id : project_id
      if (column) {
        Object.assign(patch, columnFields(column))
        if (targetProject) patch.board_position = (await lastPositionByColumn(targetProject))[column] + POSITION_STEP
      }
      if (Object.keys(patch).length === 0) throw new Error('Nothing to update.')
      return unwrap(await supabase.from('tasks_items').update(patch).eq('id', task_id).select(TASK_FIELDS).single())
    }
  )

  tool(
    'delete_tasks',
    {
      title: 'Delete tasks',
      description: 'Permanently delete tasks (their subtasks go with them). A recurring instance is deleted alone, the series stays.',
      input: { task_ids: z.array(z.string().uuid()).min(1).max(100) },
      annotations: DESTRUCTIVE,
    },
    async ({ task_ids }) => ({ deleted: await deleteByIds(supabase, 'tasks_items', task_ids) })
  )
}
