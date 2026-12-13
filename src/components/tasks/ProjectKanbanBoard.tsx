import React from 'react'
import { createPortal } from 'react-dom'
import { format, parseISO } from 'date-fns'
import { ru as ruLocale, enUS } from 'date-fns/locale'
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  KeyboardSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragStartEvent,
  type DragOverEvent,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { MoreHorizontal, Plus, Repeat } from 'lucide-react'
import ActionSheet, { type SheetAction } from '@/mweb/ActionSheet'
import { supabase } from '@/lib/supabaseClient'
import { logger } from '@/lib/monitoring'
import { TASK_PROJECT_ALL, TASK_STATUSES } from '@/lib/constants'
import { getPriorityColor, getPriorityText } from '@/lib/taskHelpers'
import { formatTagWithTime, hasTagOrTime } from '@/lib/scheduledTime'
import { useSafeTranslation } from '@/utils/safeTranslation'
import type { TaskItem, Todo } from '@/types/shared'

type Locale = typeof enUS

export const BOARD_STATUSES = ['backlog', 'todo', 'in_progress', 'done'] as const
export type BoardStatus = (typeof BOARD_STATUSES)[number]

type BoardTask = TaskItem & { board_status?: BoardStatus | null; board_position?: number | null }
type Columns = Record<BoardStatus, BoardTask[]>

const POSITION_STEP = 1000

const emptyColumns = (): Columns => ({ backlog: [], todo: [], in_progress: [], done: [] })

/** Completion (`status`) wins: a task closed anywhere in the app is always in Done. */
export function effectiveBoardStatus(task: { status?: string; board_status?: string | null }): BoardStatus {
  if (task.status === TASK_STATUSES.CLOSED) return 'done'
  const s = task.board_status
  if (s === 'backlog' || s === 'todo' || s === 'in_progress') return s
  return 'todo'
}

function sortColumn(list: BoardTask[]): BoardTask[] {
  return [...list].sort((a, b) => {
    const pa = a.board_position
    const pb = b.board_position
    if (pa != null && pb != null && pa !== pb) return pa - pb
    if (pa != null && pb == null) return -1
    if (pa == null && pb != null) return 1
    const da = a.date || ''
    const db = b.date || ''
    if (da !== db) return da < db ? -1 : 1
    return (a.position ?? 0) - (b.position ?? 0)
  })
}

function findColumn(columns: Columns, id: string): BoardStatus | null {
  if ((BOARD_STATUSES as readonly string[]).includes(id)) return id as BoardStatus
  for (const s of BOARD_STATUSES) {
    if (columns[s].some((t) => t.id === id)) return s
  }
  return null
}

export interface ProjectKanbanBoardProps {
  userId: string
  activeProject: string
  selectedProjectIds: string[]
  /** Bump to force a refetch (task modal closed, task created, …). */
  refreshKey: number
  onOpenTask: (task: TaskItem) => void
  onAddTask: (status: BoardStatus) => void
  /** Role in someone else's project; omit for your own tasks. The database enforces it. */
  sharedRole?: 'editor' | 'viewer'
  /** Phone layout: one column at a time, moves by buttons instead of drag-and-drop. */
  touch?: boolean
}

export default function ProjectKanbanBoard({
  userId,
  activeProject,
  selectedProjectIds,
  refreshKey,
  onOpenTask,
  onAddTask,
  sharedRole,
  touch = false,
}: ProjectKanbanBoardProps) {
  const readOnly = sharedRole === 'viewer'
  const [tab, setTab] = React.useState<BoardStatus>('todo')
  const [menuTask, setMenuTask] = React.useState<string | null>(null)
  const { t, i18n } = useSafeTranslation()
  const dateLocale = i18n?.language === 'ru' ? ruLocale : enUS

  const [columns, setColumns] = React.useState<Columns>(emptyColumns)
  const [loading, setLoading] = React.useState(true)
  const [schemaMissing, setSchemaMissing] = React.useState(false)
  const [activeId, setActiveId] = React.useState<string | null>(null)
  /** Local reload after a failed save / cancelled drag. */
  const [reloadTick, setReloadTick] = React.useState(0)
  const columnsRef = React.useRef(columns)
  columnsRef.current = columns
  /** Column the dragged card started in — onDragOver already moves it between columns. */
  const dragOriginRef = React.useRef<BoardStatus | null>(null)
  const fetchGenRef = React.useRef(0)

  const selectedKey = selectedProjectIds.join(',')

  React.useEffect(() => {
    let cancelled = false
    const gen = ++fetchGenRef.current
    ;(async () => {
      const today = format(new Date(), 'yyyy-MM-dd')
      // created_by exists only once the sharing migration is applied, which a shared board implies.
      const columnsList: string =
        'id,project_id,title,description,date,position,priority,tag,scheduled_time,todos,status,recurring_task_id,board_status,board_position,tasks_projects(name)' +
        (sharedRole ? ',created_by' : '')
      let q = supabase
        .from('tasks_items')
        .select(columnsList)
        // Recurring series generate future instances — keep only those already due.
        .or(`recurring_task_id.is.null,date.lte.${today}`)
        .order('date', { ascending: true })
        .order('position', { ascending: true })
        .limit(1000)
      if (activeProject !== TASK_PROJECT_ALL) q = q.eq('project_id', activeProject)
      // Personal boards must not mix in tasks from projects shared with me.
      if (!sharedRole) q = q.eq('user_id', userId)

      const { data, error } = await q
      if (cancelled || gen !== fetchGenRef.current) return

      if (error) {
        const msg = `${error.message || ''} ${(error as { details?: string }).details || ''}`
        if (/board_status|board_position/.test(msg)) setSchemaMissing(true)
        logger.error('Kanban: failed to load tasks', error)
        setLoading(false)
        return
      }
      setSchemaMissing(false)

      let rows = (data || []) as any[]
      if (activeProject === TASK_PROJECT_ALL && selectedProjectIds.length > 0) {
        const allowed = new Set(selectedProjectIds)
        rows = rows.filter((r) => r.project_id == null || allowed.has(r.project_id))
      }

      const next = emptyColumns()
      for (const r of rows) {
        const task: BoardTask = {
          id: r.id,
          project_id: r.project_id,
          title: r.title,
          description: r.description,
          date: r.date,
          position: r.position,
          priority: r.priority,
          tag: r.tag,
          scheduled_time: r.scheduled_time ?? null,
          todos: r.todos || [],
          status: r.status || TASK_STATUSES.OPEN,
          project_name: r.tasks_projects?.name || null,
          recurring_task_id: r.recurring_task_id,
          created_by: r.created_by ?? null,
          board_status: r.board_status,
          board_position: r.board_position,
        }
        next[effectiveBoardStatus(task)].push(task)
      }
      for (const s of BOARD_STATUSES) next[s] = sortColumn(next[s])
      setColumns(next)
      setLoading(false)
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- selectedKey stands in for selectedProjectIds
  }, [userId, activeProject, selectedKey, refreshKey, reloadTick, sharedRole])

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  const activeTask = React.useMemo(() => {
    if (!activeId) return null
    for (const s of BOARD_STATUSES) {
      const hit = columns[s].find((x) => x.id === activeId)
      if (hit) return hit
    }
    return null
  }, [activeId, columns])

  const handleDragStart = (e: DragStartEvent) => {
    const id = String(e.active.id)
    setActiveId(id)
    dragOriginRef.current = findColumn(columnsRef.current, id)
  }

  const handleDragOver = (e: DragOverEvent) => {
    const { active, over } = e
    if (!over) return
    const activeKey = String(active.id)
    const overKey = String(over.id)
    setColumns((prev) => {
      const from = findColumn(prev, activeKey)
      const to = findColumn(prev, overKey)
      if (!from || !to || from === to) return prev
      const fromList = [...prev[from]]
      const idx = fromList.findIndex((x) => x.id === activeKey)
      if (idx < 0) return prev
      const [moved] = fromList.splice(idx, 1)
      const toList = [...prev[to]]
      const overIdx = toList.findIndex((x) => x.id === overKey)
      const insertAt = overIdx >= 0 ? overIdx : toList.length
      toList.splice(insertAt, 0, moved)
      return { ...prev, [from]: fromList, [to]: toList }
    })
  }

  const persist = async (status: BoardStatus, list: BoardTask[], movedId: string, statusChanged: boolean) => {
    const updates: Array<{ id: string; patch: Record<string, unknown> }> = []
    list.forEach((task, i) => {
      const pos = (i + 1) * POSITION_STEP
      const patch: Record<string, unknown> = {}
      if (task.board_position !== pos) patch.board_position = pos
      if (task.id === movedId && statusChanged) {
        patch.board_status = status
        patch.status = status === 'done' ? TASK_STATUSES.CLOSED : TASK_STATUSES.OPEN
      }
      if (Object.keys(patch).length) updates.push({ id: task.id, patch })
    })
    if (!updates.length) return

    // Optimistic local state
    setColumns((prev) => ({
      ...prev,
      [status]: prev[status].map((task, i) => {
        const u = updates.find((x) => x.id === task.id)
        return u ? ({ ...task, ...u.patch, board_position: (i + 1) * POSITION_STEP } as BoardTask) : task
      }),
    }))

    const results = await Promise.all(
      // RLS decides who may write; a refused update comes back as zero rows, not an error.
      updates.map((u) => supabase.from('tasks_items').update(u.patch).eq('id', u.id).select('id'))
    )
    const failed = results.find((r) => r.error || !r.data?.length)
    if (failed) {
      logger.error('Kanban: failed to save move', failed.error)
      setReloadTick((n) => n + 1) // reload the truth from the server
    }
  }

  const handleDragEnd = (e: DragEndEvent) => {
    const { active, over } = e
    const activeKey = String(active.id)
    const origin = dragOriginRef.current
    setActiveId(null)
    dragOriginRef.current = null
    if (!over) return

    const current = columnsRef.current
    const col = findColumn(current, activeKey)
    if (!col) return
    let list = current[col]
    const oldIndex = list.findIndex((x) => x.id === activeKey)
    const overIndex = list.findIndex((x) => x.id === String(over.id))
    if (overIndex >= 0 && oldIndex !== overIndex) {
      list = arrayMove(list, oldIndex, overIndex)
      setColumns((prev) => ({ ...prev, [col]: list }))
    }
    void persist(col, list, activeKey, origin !== col)
  }

  const handleDragCancel = () => {
    setActiveId(null)
    dragOriginRef.current = null
    setReloadTick((n) => n + 1)
  }

  /** Button equivalent of a drag: same column lists, same `persist`. */
  const moveTask = (id: string, to: BoardStatus, index?: number) => {
    const current = columnsRef.current
    const from = findColumn(current, id)
    const task = from ? current[from].find((x) => x.id === id) : undefined
    if (!from || !task) return
    const rest = current[from].filter((x) => x.id !== id)
    const list = from === to ? rest : [...current[to]]
    list.splice(index ?? list.length, 0, task)
    setColumns((prev) => ({ ...prev, [from]: rest, [to]: list }))
    void persist(to, list, id, from !== to)
  }

  const menuColumn = menuTask ? findColumn(columns, menuTask) : null
  const menuIndex = menuColumn ? columns[menuColumn].findIndex((x) => x.id === menuTask) : -1
  const menuActions: SheetAction[] =
    menuTask && menuColumn
      ? [
          ...BOARD_STATUSES.filter((s) => s !== menuColumn).map((s) => ({
            id: s,
            label: `${t('mweb.tasks.moveToColumn')}: ${t(`tasks.kanban.columns.${s}`)}`,
            onSelect: () => moveTask(menuTask, s),
          })),
          ...(menuIndex > 0
            ? [{ id: 'up', label: t('mweb.moveUp'), onSelect: () => moveTask(menuTask, menuColumn, menuIndex - 1) }]
            : []),
          ...(menuIndex < columns[menuColumn].length - 1
            ? [{ id: 'down', label: t('mweb.moveDown'), onSelect: () => moveTask(menuTask, menuColumn, menuIndex + 1) }]
            : []),
        ]
      : []

  if (schemaMissing) {
    return (
      <div className="kanban-board kanban-board--notice">
        <div className="kanban-notice">
          <div className="kanban-notice__title">{t('tasks.kanban.migrationTitle')}</div>
          <div className="kanban-notice__text">{t('tasks.kanban.migrationText')}</div>
          <code className="kanban-notice__code">supabase/migrations/20261202120000_task_board_status.sql</code>
        </div>
      </div>
    )
  }

  if (touch) {
    const addHere = readOnly ? undefined : () => onAddTask(tab)
    return (
      <div className="mweb-board" aria-busy={loading}>
        <div className="mweb-tabs" role="tablist">
          {BOARD_STATUSES.map((status) => (
            <button
              key={status}
              type="button"
              role="tab"
              aria-selected={tab === status}
              className={tab === status ? 'is-active' : ''}
              onClick={() => setTab(status)}
            >
              <span>{t(`tasks.kanban.columns.${status}`)}</span>
              <span className="mweb-tabs__count">{columns[status].length}</span>
            </button>
          ))}
        </div>
        {loading ? <p className="mweb-state">{t('mweb.loading')}</p> : null}
        <ul className="mweb-list">
          {columns[tab].map((task) => (
            <li key={task.id} className="mweb-board__item">
              <button type="button" className="mweb-board__open" onClick={() => onOpenTask(task)}>
                <KanbanCardView
                  task={task}
                  dateLocale={dateLocale}
                  noProjectLabel={t('tasks.noProject')}
                  progressLabel={t('tasks.progress')}
                />
              </button>
              {!readOnly ? (
                <button
                  type="button"
                  className="mweb-icon-btn"
                  aria-label={t('mweb.tasks.taskActions', { title: task.title })}
                  onClick={() => setMenuTask(task.id)}
                >
                  <MoreHorizontal aria-hidden />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
        {!loading && columns[tab].length === 0 ? <p className="mweb-state">{t('tasks.kanban.empty')}</p> : null}
        {addHere ? (
          <button type="button" className="mweb-secondary mweb-secondary--block" onClick={addHere}>
            <Plus aria-hidden />
            {t('mweb.tasks.addHere')}
          </button>
        ) : null}
        <ActionSheet
          open={!!menuTask && menuActions.length > 0}
          title={menuColumn ? columns[menuColumn][menuIndex]?.title : undefined}
          actions={menuActions}
          onClose={() => setMenuTask(null)}
        />
      </div>
    )
  }

  return (
    <DndContext
      sensors={readOnly ? [] : sensors}
      collisionDetection={closestCorners}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <div className="kanban-board" aria-busy={loading}>
        {BOARD_STATUSES.map((status) => (
          <KanbanColumn
            key={status}
            status={status}
            title={t(`tasks.kanban.columns.${status}`)}
            tasks={columns[status]}
            loading={loading}
            emptyLabel={t('tasks.kanban.empty')}
            addLabel={t('tasks.kanban.addTask')}
            onAdd={readOnly ? undefined : () => onAddTask(status)}
            renderCard={(task) => (
              <SortableKanbanCard
                key={task.id}
                task={task}
                dateLocale={dateLocale}
                noProjectLabel={t('tasks.noProject')}
                progressLabel={t('tasks.progress')}
                onOpen={() => onOpenTask(task)}
              />
            )}
          />
        ))}
      </div>
      {createPortal(
        <DragOverlay dropAnimation={{ duration: 180, easing: 'cubic-bezier(0.2, 0, 0, 1)' }}>
          {activeTask ? (
            <KanbanCardView
              task={activeTask}
              dateLocale={dateLocale}
              noProjectLabel={t('tasks.noProject')}
              progressLabel={t('tasks.progress')}
              isOverlay
            />
          ) : null}
        </DragOverlay>,
        document.body
      )}
    </DndContext>
  )
}

/* ───────────────────────────── Column ───────────────────────────── */

function KanbanColumn({
  status,
  title,
  tasks,
  loading,
  emptyLabel,
  addLabel,
  onAdd,
  renderCard,
}: {
  status: BoardStatus
  title: string
  tasks: BoardTask[]
  loading: boolean
  emptyLabel: string
  addLabel: string
  /** Absent on a read-only board. */
  onAdd?: () => void
  renderCard: (task: BoardTask) => React.ReactNode
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status })
  return (
    <section className={`kanban-col kanban-col--${status} ${isOver ? 'is-over' : ''}`} aria-label={title}>
      <header className="kanban-col__head">
        <div className="kanban-col__title">
          <span className={`kanban-dot kanban-dot--${status}`} aria-hidden="true" />
          <span>{title}</span>
          <span className="kanban-col__count tabular-nums">{tasks.length}</span>
        </div>
        {onAdd && (
          <button
            type="button"
            className="kanban-col__add"
            onClick={onAdd}
            aria-label={`${addLabel}: ${title}`}
            title={addLabel}
          >
            <Plus className="w-4 h-4" />
          </button>
        )}
      </header>
      <SortableContext items={tasks.map((x) => x.id)} strategy={verticalListSortingStrategy}>
        <div ref={setNodeRef} className="kanban-col__body">
          {tasks.map(renderCard)}
          {!loading && tasks.length === 0 && onAdd && (
            <button type="button" className="kanban-col__empty" onClick={onAdd}>
              <Plus className="w-3.5 h-3.5" />
              {emptyLabel}
            </button>
          )}
        </div>
      </SortableContext>
    </section>
  )
}

/* ───────────────────────────── Cards ───────────────────────────── */

function SortableKanbanCard({
  task,
  dateLocale,
  noProjectLabel,
  progressLabel,
  onOpen,
}: {
  task: BoardTask
  dateLocale: Locale
  noProjectLabel: string
  progressLabel: string
  onOpen: () => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: task.id })
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  }
  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      onClick={onOpen}
      onKeyDown={(e) => {
        listeners?.onKeyDown?.(e)
        if (e.key === 'Enter' && !e.defaultPrevented) onOpen()
      }}
    >
      <KanbanCardView
        task={task}
        dateLocale={dateLocale}
        noProjectLabel={noProjectLabel}
        progressLabel={progressLabel}
        isPlaceholder={isDragging}
      />
    </div>
  )
}

function KanbanCardView({
  task,
  dateLocale,
  noProjectLabel,
  progressLabel,
  isOverlay,
  isPlaceholder,
}: {
  task: BoardTask
  dateLocale: Locale
  noProjectLabel: string
  progressLabel: string
  isOverlay?: boolean
  isPlaceholder?: boolean
}) {
  const closed = task.status === TASK_STATUSES.CLOSED
  const todos = Array.isArray(task.todos) ? task.todos : []
  const total = todos.length
  const done = todos.filter((x: Todo) => x.done).length
  const priorityText = task.priority ? getPriorityText(task.priority) : ''
  let dateLabel = ''
  if (task.date) {
    try {
      dateLabel = format(parseISO(task.date), 'd MMM', { locale: dateLocale })
    } catch {
      dateLabel = task.date
    }
  }

  return (
    <div
      className={`task-card kanban-card group ${closed ? 'is-closed' : ''} ${isOverlay ? 'is-overlay' : ''} ${
        isPlaceholder ? 'is-placeholder' : ''
      }`}
    >
      <div className="text-sm">
        {(priorityText || hasTagOrTime(task.tag, task.scheduled_time)) && (
          <div className="flex items-center gap-2 flex-wrap mb-2">
            {priorityText && (
              <span
                className={`text-xs font-medium px-2 py-1 rounded-full ${closed ? 'opacity-30' : ''}`}
                style={{
                  backgroundColor: getPriorityColor(task.priority!).background,
                  color: getPriorityColor(task.priority!).text,
                  borderRadius: '999px',
                }}
              >
                {priorityText}
              </span>
            )}
            {hasTagOrTime(task.tag, task.scheduled_time) && (
              <span
                className={`text-xs font-medium px-2 py-1 rounded-full tabular-nums ${closed ? 'opacity-30' : ''}`}
                style={{ backgroundColor: '#f3f4f6', color: '#6b7280', borderRadius: '999px' }}
              >
                {formatTagWithTime(task.tag, task.scheduled_time)}
              </span>
            )}
          </div>
        )}
        <div className="leading-tight clamp-2 break-words mb-2">
          <span className="task-card__title font-medium text-sm">{task.title}</span>
        </div>

        {total > 0 && (
          <div className="space-y-1 mt-2">
            <div className="flex items-center justify-between text-xs text-gray-500">
              <span>{progressLabel}</span>
              <span>
                {done}/{total}
              </span>
            </div>
            <div className="w-full bg-gray-200 rounded-full h-1.5">
              <div
                className="bg-black h-1.5 rounded-full transition-all duration-200"
                style={{ width: `${(done / total) * 100}%`, opacity: done === total ? 0.3 : 1 }}
              />
            </div>
          </div>
        )}

        <div className="border-t border-gray-100 mt-2" />
        <div className="flex items-center justify-between gap-2 text-xs text-gray-500 pt-2">
          <span className="truncate">{task.project_name || noProjectLabel}</span>
          <span className="flex items-center gap-1.5 flex-shrink-0 tabular-nums">
            {task.recurring_task_id && <Repeat className="w-3 h-3" />}
            {dateLabel}
          </span>
        </div>
      </div>
    </div>
  )
}
