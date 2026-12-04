// Frou Manager MCP tools, shared by the local stdio server (mcp/frou/server.mjs, Node)
// and the remote server (supabase/functions/mcp, Deno). Plain JS with no imports so both runtimes load it;
// dependencies are injected. `supabase` must carry the user's session so RLS scopes every query.

const BOARD_COLUMNS = ['backlog', 'todo', 'in_progress', 'done']
const PRIORITIES = ['low', 'normal', 'medium', 'high']
const POSITION_STEP = 1000 // same step as ProjectKanbanBoard
const TASK_FIELDS =
  'id,project_id,title,description,date,priority,tag,todos,status,board_status,board_position,created_at,updated_at'

export const SERVER_INFO = { name: 'frou-manager', version: '0.2.0' }

export const SERVER_INSTRUCTIONS =
  'Frou Manager: personal planner. Tasks belong to projects and sit on a kanban board with columns ' +
  'backlog | todo | in_progress | done. Call list_projects before creating a project to avoid duplicates. ' +
  'When asked to turn a plan into tasks, create the project (if needed) and then call create_tasks once with all tasks.'

/**
 * @param server  McpServer instance
 * @param deps.supabase  supabase-js client acting as the user
 * @param deps.getUser   async () => user ({ id, email }); throws if not authenticated
 * @param deps.z         zod
 */
export function registerFrouTools(server, { supabase, getUser, z }) {
  const ok = (data) => ({ content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] })
  const fail = (message) => ({ content: [{ type: 'text', text: `Error: ${message}` }], isError: true })

  /** Wrap a tool handler: ensure a session, turn thrown errors into MCP tool errors. */
  const tool = (handler) => async (args) => {
    try {
      const user = await getUser()
      return ok(await handler(args, user))
    } catch (e) {
      return fail(e?.message || String(e))
    }
  }

  /** Same rule as the app: a closed task is always in Done; null/unknown means To do. */
  function effectiveColumn(task) {
    if (task.status === 'closed') return 'done'
    return ['backlog', 'todo', 'in_progress'].includes(task.board_status) ? task.board_status : 'todo'
  }

  function columnFields(column) {
    if (column === 'done') return { board_status: 'done', status: 'closed' }
    return { board_status: column, status: 'open' }
  }

  function toTodos(items = []) {
    return items.map((text) => ({ id: crypto.randomUUID(), text, done: false }))
  }

  async function getProjectOrThrow(projectId) {
    const { data, error } = await supabase.from('tasks_projects').select('id,name,color').eq('id', projectId).maybeSingle()
    if (error) throw error
    if (!data) throw new Error(`Project ${projectId} not found (or not yours).`)
    return data
  }

  /** Board rows as the app shows them: top-level tasks, recurring series only up to today. */
  function boardFilter(query) {
    const today = new Date().toISOString().slice(0, 10)
    return query.is('parent_task_id', null).or(`recurring_task_id.is.null,date.lte.${today}`)
  }

  async function fetchProjectTasks(projectId) {
    const { data, error } = await boardFilter(supabase.from('tasks_items').select(TASK_FIELDS))
      .eq('project_id', projectId)
      .order('board_position', { ascending: true, nullsFirst: false })
      .order('date', { ascending: true })
      .limit(1000)
    if (error) throw error
    return data ?? []
  }

  async function lastPositionByColumn(projectId) {
    const last = Object.fromEntries(BOARD_COLUMNS.map((c) => [c, 0]))
    for (const t of await fetchProjectTasks(projectId)) {
      const col = effectiveColumn(t)
      last[col] = Math.max(last[col], t.board_position ?? 0)
    }
    return last
  }

  server.registerTool(
    'whoami',
    { title: 'Current user', description: 'Show which Frou account this server acts as.', inputSchema: {} },
    tool(async (_args, user) => ({ id: user.id, email: user.email }))
  )

  server.registerTool(
    'list_projects',
    {
      title: 'List projects',
      description: 'List the user’s task projects with task counts per kanban column.',
      inputSchema: {},
    },
    tool(async () => {
      const [{ data: projects, error }, { data: tasks, error: tErr }] = await Promise.all([
        supabase.from('tasks_projects').select('id,name,color,position,created_at').order('position', { ascending: true }),
        boardFilter(supabase.from('tasks_items').select('project_id,status,board_status'))
          .not('project_id', 'is', null)
          .limit(10000),
      ])
      if (error) throw error
      if (tErr) throw tErr
      return (projects ?? []).map((p) => {
        const counts = Object.fromEntries(BOARD_COLUMNS.map((c) => [c, 0]))
        for (const t of tasks ?? []) if (t.project_id === p.id) counts[effectiveColumn(t)]++
        return { ...p, task_counts: counts }
      })
    })
  )

  server.registerTool(
    'get_project',
    {
      title: 'Get project board',
      description: 'Get a project and its tasks grouped by kanban column.',
      inputSchema: { project_id: z.string().uuid() },
    },
    tool(async ({ project_id }) => {
      const project = await getProjectOrThrow(project_id)
      const board = Object.fromEntries(BOARD_COLUMNS.map((c) => [c, []]))
      for (const t of await fetchProjectTasks(project_id)) board[effectiveColumn(t)].push(t)
      return { project, board }
    })
  )

  server.registerTool(
    'create_project',
    {
      title: 'Create project',
      description: 'Create a new task project. Check list_projects first so you do not create a duplicate.',
      inputSchema: {
        name: z.string().min(1).max(120),
        color: z.string().max(32).optional().describe('Optional color, e.g. #6366f1'),
      },
    },
    tool(async ({ name, color }, user) => {
      const { data: last } = await supabase
        .from('tasks_projects')
        .select('position')
        .order('position', { ascending: false, nullsFirst: false })
        .limit(1)
      const position = (last?.[0]?.position ?? -1) + 1
      const { data, error } = await supabase
        .from('tasks_projects')
        .insert({ user_id: user.id, name: name.trim(), position, ...(color ? { color } : {}) })
        .select('id,name,color,position')
        .single()
      if (error) throw error
      return data
    })
  )

  const taskInput = z.object({
    title: z.string().min(1).max(300),
    description: z.string().max(10000).optional(),
    column: z.enum(BOARD_COLUMNS).default('todo').describe('Kanban column'),
    priority: z.enum(PRIORITIES).default('normal'),
    tag: z.string().max(60).optional(),
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional()
      .describe('YYYY-MM-DD. With a date the task also shows in the weekly planner; without it, only on the board.'),
    checklist: z.array(z.string().min(1).max(300)).max(50).optional().describe('Sub-items shown as a checklist'),
  })

  server.registerTool(
    'create_tasks',
    {
      title: 'Create tasks',
      description: 'Create one or more tasks in a project; they are appended to the end of their kanban columns.',
      inputSchema: { project_id: z.string().uuid(), tasks: z.array(taskInput).min(1).max(100) },
    },
    tool(async ({ project_id, tasks }, user) => {
      await getProjectOrThrow(project_id)
      const last = await lastPositionByColumn(project_id)
      const rows = tasks.map((t, i) => {
        last[t.column] += POSITION_STEP
        return {
          user_id: user.id,
          project_id,
          title: t.title.trim(),
          description: t.description ?? null,
          date: t.date ?? null,
          position: i,
          priority: t.priority,
          tag: t.tag ?? null,
          todos: toTodos(t.checklist),
          board_position: last[t.column],
          ...columnFields(t.column),
        }
      })
      const { data, error } = await supabase.from('tasks_items').insert(rows).select('id,title,board_status,status')
      if (error) throw error
      return { created: data.length, tasks: data }
    })
  )

  server.registerTool(
    'update_task',
    {
      title: 'Update task',
      description: 'Edit a task or move it to another kanban column / project. Only the given fields change.',
      inputSchema: {
        task_id: z.string().uuid(),
        title: z.string().min(1).max(300).optional(),
        description: z.string().max(10000).optional(),
        column: z.enum(BOARD_COLUMNS).optional().describe('Move to this column (appended at the end); done also completes it'),
        priority: z.enum(PRIORITIES).optional(),
        tag: z.string().max(60).optional(),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
        project_id: z.string().uuid().optional(),
      },
    },
    tool(async ({ task_id, column, project_id, ...fields }) => {
      const { data: task, error: findErr } = await supabase
        .from('tasks_items')
        .select('id,project_id')
        .eq('id', task_id)
        .maybeSingle()
      if (findErr) throw findErr
      if (!task) throw new Error(`Task ${task_id} not found (or not yours).`)

      const patch = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined))
      if (project_id) {
        await getProjectOrThrow(project_id)
        patch.project_id = project_id
      }
      const targetProject = project_id ?? task.project_id
      if (column) {
        Object.assign(patch, columnFields(column))
        if (targetProject) patch.board_position = (await lastPositionByColumn(targetProject))[column] + POSITION_STEP
      }
      if (Object.keys(patch).length === 0) throw new Error('Nothing to update.')

      const { data, error } = await supabase.from('tasks_items').update(patch).eq('id', task_id).select(TASK_FIELDS).single()
      if (error) throw error
      return data
    })
  )
}
