import { useEffect, useState } from 'react'
import { addWeeks, format, isSameDay, parseISO, subWeeks } from 'date-fns'
import { enUS, ru } from 'date-fns/locale'
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  MoreHorizontal,
  Repeat,
  RotateCcw,
  SquarePen,
  Trash2,
  Users,
} from 'lucide-react'
import { useSafeTranslation } from '@/utils/safeTranslation'
import MobileModal from '@/components/ui/MobileModal'
import ProjectSidebar from '@/components/ProjectSidebar'
import ProjectKanbanBoard, { type BoardStatus } from '@/components/tasks/ProjectKanbanBoard'
import { getPriorityColor, getPriorityText } from '@/lib/taskHelpers'
import { formatTagWithTime, hasTagOrTime } from '@/lib/scheduledTime'
import { TASK_PROJECT_ALL, TASK_STATUSES } from '@/lib/constants'
import type { SharedProject } from '@/features/sharing/api'
import type { Project, TaskItem } from '@/types/shared'
import type { TasksProjectAccess, TasksViewMode } from '@/lib/tasksSubheaderBridge'
import ActionSheet, { type SheetAction } from './ActionSheet'

export type MwebTasksProps = {
  userId: string
  projects: Project[]
  shared: SharedProject[]
  sharedProject: SharedProject | null
  access: TasksProjectAccess
  activeProject: string
  onProjectChange: (id: string) => void
  /** Reload the project list after it was edited. */
  onProjectsEdited: () => void
  selectedProjectIds: string[]
  onSelectedProjectsChange: (ids: string[]) => void
  viewMode: TasksViewMode
  onViewModeChange: (mode: TasksViewMode) => void
  weekStart: Date
  onWeekStartChange: (next: Date) => void
  days: Date[]
  selectedDay: string
  onSelectDay: (dayKey: string) => void
  tasks: Record<string, TaskItem[]>
  loadState: 'loading' | 'ready' | 'error'
  refreshKey: number
  onRetry: () => void
  onOpenTask: (task: TaskItem) => void
  onAddTask: (date: Date, boardStatus?: BoardStatus) => void
  onToggle: (task: TaskItem, dayKey: string) => void
  onDuplicate: (task: TaskItem, dayKey: string) => void
  onDelete: (task: TaskItem, dayKey: string) => void
  onMoveToDate: (task: TaskItem, dayKey: string, nextDayKey: string) => void
  onReorder: (dayKey: string, index: number, delta: -1 | 1) => void
}

type Scope = 'day' | 'week'

export default function MwebTasks(props: MwebTasksProps) {
  const { t, i18n } = useSafeTranslation()
  const locale = i18n?.language?.startsWith('ru') ? ru : enUS
  const [scope, setScope] = useState<Scope>(
    () => (sessionStorage.getItem('frovo_mweb_tasks_scope') === 'week' ? 'week' : 'day')
  )
  const [projectSheet, setProjectSheet] = useState(false)
  const [manage, setManage] = useState(false)
  const [menu, setMenu] = useState<{ task: TaskItem; dayKey: string; index: number } | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<{ task: TaskItem; dayKey: string } | null>(null)

  useEffect(() => {
    sessionStorage.setItem('frovo_mweb_tasks_scope', scope)
  }, [scope])

  const { activeProject, sharedProject, access, projects, shared, days, tasks, selectedDay, viewMode } = props
  const readOnly = access === 'viewer'
  const isAll = activeProject === TASK_PROJECT_ALL
  const projectName = isAll
    ? t('mweb.tasks.allProjects')
    : sharedProject?.name ?? projects.find((p) => p.id === activeProject)?.name ?? t('mweb.tasks.projects')
  const todayKey = format(new Date(), 'yyyy-MM-dd')

  const goWeek = (delta: -1 | 1) => {
    const next = delta > 0 ? addWeeks(props.weekStart, 1) : subWeeks(props.weekStart, 1)
    props.onWeekStartChange(next)
    props.onSelectDay(format(next, 'yyyy-MM-dd'))
  }

  const switcher: SheetAction[] = [
    { id: TASK_PROJECT_ALL, label: t('mweb.tasks.allProjects'), active: isAll, onSelect: () => props.onProjectChange(TASK_PROJECT_ALL) },
    ...projects.map((p) => ({
      id: p.id,
      label: p.name,
      active: p.id === activeProject,
      icon: <span className="mweb-dot" style={{ background: p.color || '#94a3b8' }} />,
      onSelect: () => props.onProjectChange(p.id),
    })),
    ...shared.map((p) => ({
      id: p.id,
      label: `${p.name} · ${t(`sharing.roles.${p.role}`)}`,
      active: p.id === activeProject,
      icon: <Users className="w-5 h-5" aria-hidden />,
      onSelect: () => props.onProjectChange(p.id),
    })),
    { id: 'manage', label: t('mweb.tasks.manageProjects'), icon: <SquarePen className="w-5 h-5" aria-hidden />, onSelect: () => setManage(true) },
  ]

  const toggleFilter = (id: string) => {
    const current = props.selectedProjectIds
    const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id]
    props.onSelectedProjectsChange(next)
  }

  const menuActions: SheetAction[] = []
  if (menu) {
    const { task, dayKey, index } = menu
    const closed = task.status === TASK_STATUSES.CLOSED
    menuActions.push({ id: 'open', label: t('mweb.tasks.open'), icon: <SquarePen className="w-5 h-5" />, onSelect: () => props.onOpenTask(task) })
    menuActions.push({
      id: 'toggle',
      label: closed ? t('mweb.tasks.reopen') : t('mweb.tasks.complete'),
      icon: closed ? <RotateCcw className="w-5 h-5" /> : <Check className="w-5 h-5" />,
      onSelect: () => props.onToggle(task, dayKey),
    })
    if (index > 0) {
      menuActions.push({ id: 'up', label: t('mweb.moveUp'), icon: <ArrowUp className="w-5 h-5" />, onSelect: () => props.onReorder(dayKey, index, -1) })
    }
    if (index < (tasks[dayKey]?.length ?? 0) - 1) {
      menuActions.push({ id: 'down', label: t('mweb.moveDown'), icon: <ArrowDown className="w-5 h-5" />, onSelect: () => props.onReorder(dayKey, index, 1) })
    }
    menuActions.push({ id: 'duplicate', label: t('mweb.tasks.duplicate'), icon: <Copy className="w-5 h-5" />, onSelect: () => props.onDuplicate(task, dayKey) })
    menuActions.push({
      id: 'delete',
      label: t('mweb.tasks.delete'),
      destructive: true,
      icon: <Trash2 className="w-5 h-5" />,
      // A series asks "this one or all" itself; a single task gets a confirmation here.
      onSelect: () => (task.recurring_task_id ? props.onDelete(task, dayKey) : setConfirmDelete({ task, dayKey })),
    })
  }

  const renderTask = (task: TaskItem, dayKey: string, index: number) => {
    const closed = task.status === TASK_STATUSES.CLOSED
    const todos = Array.isArray(task.todos) ? task.todos : []
    const done = todos.filter((x) => x.done).length
    const priority = task.priority ? getPriorityText(task.priority) : ''
    return (
      <li key={task.id} className={`mweb-task ${closed ? 'is-closed' : ''}`}>
        <button
          type="button"
          role="checkbox"
          aria-checked={closed}
          aria-label={`${closed ? t('mweb.tasks.reopen') : t('mweb.tasks.complete')}: ${task.title}`}
          className="mweb-task__check"
          onClick={() => props.onToggle(task, dayKey)}
        >
          <span>{closed ? <Check aria-hidden /> : null}</span>
        </button>
        <button type="button" className="mweb-task__body" onClick={() => props.onOpenTask(task)}>
          <span className="mweb-task__title">{task.title}</span>
          <span className="mweb-task__meta">
            {priority ? (
              <span className="mweb-chip" style={{ background: getPriorityColor(task.priority!).background, color: getPriorityColor(task.priority!).text }}>
                {priority}
              </span>
            ) : null}
            {hasTagOrTime(task.tag, task.scheduled_time) ? <span className="mweb-chip">{formatTagWithTime(task.tag, task.scheduled_time)}</span> : null}
            {todos.length > 0 ? <span className="mweb-chip">{done}/{todos.length}</span> : null}
            {task.recurring_task_id ? <Repeat className="w-3.5 h-3.5" aria-label={t('mweb.tasks.recurring')} /> : null}
            {isAll ? <span className="mweb-task__project">{task.project_name || t('tasks.noProject')}</span> : null}
          </span>
        </button>
        <button
          type="button"
          className="mweb-icon-btn"
          aria-label={t('mweb.tasks.taskActions', { title: task.title })}
          onClick={() => setMenu({ task, dayKey, index })}
        >
          <MoreHorizontal aria-hidden />
        </button>
      </li>
    )
  }

  const shownDays = scope === 'day' ? days.filter((d) => format(d, 'yyyy-MM-dd') === selectedDay) : days

  return (
    <div className="mweb-page">
      <div className="mweb-toolbar">
        <button type="button" className="mweb-select" aria-haspopup="dialog" onClick={() => setProjectSheet(true)}>
          <span>{projectName}</span>
          <ChevronDown aria-hidden />
        </button>
        {sharedProject ? (
          <span className="mweb-chip">{t(`sharing.roles.${sharedProject.role}`)}</span>
        ) : (
          <div className="mweb-segment" role="radiogroup" aria-label={t('tasks.view.label')}>
            {(['day', 'week', 'board'] as const).map((id) => {
              const active = id === 'board' ? viewMode === 'kanban' : viewMode === 'week' && scope === id
              return (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  className={active ? 'is-active' : ''}
                  onClick={() => {
                    props.onViewModeChange(id === 'board' ? 'kanban' : 'week')
                    if (id !== 'board') setScope(id)
                  }}
                >
                  {t(`mweb.tasks.${id}`)}
                </button>
              )
            })}
          </div>
        )}
      </div>

      {viewMode === 'kanban' ? (
        <ProjectKanbanBoard
          touch
          userId={props.userId}
          sharedRole={sharedProject?.role}
          activeProject={activeProject}
          selectedProjectIds={props.selectedProjectIds}
          refreshKey={props.refreshKey}
          onOpenTask={props.onOpenTask}
          onAddTask={(status) => props.onAddTask(new Date(), status)}
        />
      ) : (
        <>
          <div className="mweb-weekbar">
            <button type="button" className="mweb-icon-btn" aria-label={t('mweb.tasks.previousWeek')} onClick={() => goWeek(-1)}>
              <ChevronLeft aria-hidden />
            </button>
            <span>
              {format(days[0], 'd MMM', { locale })} – {format(days[6], 'd MMM', { locale })}
            </span>
            {!days.some((d) => isSameDay(d, new Date())) ? (
              <button type="button" className="mweb-text-btn" onClick={() => props.onSelectDay(todayKey)}>
                {t('mweb.tasks.today')}
              </button>
            ) : null}
            <button type="button" className="mweb-icon-btn" aria-label={t('mweb.tasks.nextWeek')} onClick={() => goWeek(1)}>
              <ChevronRight aria-hidden />
            </button>
          </div>

          {scope === 'day' ? (
            <div className="mweb-days">
              {days.map((d) => {
                const key = format(d, 'yyyy-MM-dd')
                const count = tasks[key]?.length ?? 0
                return (
                  <button
                    key={key}
                    type="button"
                    className={`${key === selectedDay ? 'is-active' : ''} ${key === todayKey ? 'is-today' : ''}`}
                    aria-pressed={key === selectedDay}
                    aria-label={`${format(d, 'EEEE, d MMMM', { locale })}: ${count}`}
                    onClick={() => props.onSelectDay(key)}
                  >
                    <span>{format(d, 'EEEEEE', { locale })}</span>
                    <strong>{format(d, 'd')}</strong>
                    <i data-on={count > 0 || undefined} />
                  </button>
                )
              })}
            </div>
          ) : null}

          {props.loadState === 'error' ? (
            <div className="mweb-state" role="alert">
              <p>{t('mweb.loadError')}</p>
              <button type="button" className="mweb-secondary" onClick={props.onRetry}>
                {t('mweb.retry')}
              </button>
            </div>
          ) : props.loadState === 'loading' && days.every((d) => !tasks[format(d, 'yyyy-MM-dd')]) ? (
            <p className="mweb-state" role="status">{t('mweb.loading')}</p>
          ) : (
            shownDays.map((d) => {
              const key = format(d, 'yyyy-MM-dd')
              const list = tasks[key] ?? []
              return (
                <section key={key} className="mweb-day">
                  <h2>{format(parseISO(key), 'EEEE, d MMMM', { locale })}</h2>
                  {list.length > 0 ? (
                    <ul className="mweb-list">{list.map((task, index) => renderTask(task, key, index))}</ul>
                  ) : scope === 'day' ? (
                    <div className="mweb-state">
                      <p>{t('mweb.tasks.empty')}</p>
                      {!readOnly ? <p className="mweb-state__hint">{t('mweb.tasks.emptyHint')}</p> : null}
                    </div>
                  ) : null}
                  {!readOnly && scope === 'week' ? (
                    <button type="button" className="mweb-text-btn" onClick={() => props.onAddTask(d)}>
                      + {t('mweb.tasks.addHere')}
                    </button>
                  ) : null}
                </section>
              )
            })
          )}
        </>
      )}

      <ActionSheet open={projectSheet} title={t('mweb.tasks.projects')} actions={switcher} onClose={() => setProjectSheet(false)}>
        {isAll && projects.length > 0 ? (
          <fieldset className="mweb-filter">
            <legend>{t('mweb.tasks.showFrom')}</legend>
            {projects.map((p) => (
              <label key={p.id}>
                <input type="checkbox" checked={props.selectedProjectIds.includes(p.id)} onChange={() => toggleFilter(p.id)} />
                <span>{p.name}</span>
              </label>
            ))}
          </fieldset>
        ) : null}
      </ActionSheet>

      <MobileModal
        open={manage}
        onClose={() => {
          setManage(false)
          props.onProjectsEdited()
        }}
        title={t('mweb.tasks.manageProjects')}
        bodyClassName="p-4"
      >
        {manage ? (
          <ProjectSidebar
            touch
            userId={props.userId}
            activeId={activeProject}
            onChange={(id) => {
              props.onProjectChange(id ?? TASK_PROJECT_ALL)
              props.onProjectsEdited()
              if (id) setManage(false)
            }}
          />
        ) : null}
      </MobileModal>

      <ActionSheet open={!!menu} title={menu?.task.title} actions={menuActions} onClose={() => setMenu(null)}>
        {menu ? (
          <label className="mweb-field">
            <span>{t('mweb.tasks.moveToDate')}</span>
            <input
              type="date"
              value={menu.dayKey}
              onChange={(event) => {
                if (!event.target.value) return
                props.onMoveToDate(menu.task, menu.dayKey, event.target.value)
                setMenu(null)
              }}
            />
          </label>
        ) : null}
      </ActionSheet>

      <ActionSheet
        open={!!confirmDelete}
        title={t('mweb.tasks.deleteConfirm', { title: confirmDelete?.task.title ?? '' })}
        onClose={() => setConfirmDelete(null)}
        actions={[
          {
            id: 'confirm',
            label: t('mweb.tasks.delete'),
            destructive: true,
            onSelect: () => confirmDelete && props.onDelete(confirmDelete.task, confirmDelete.dayKey),
          },
        ]}
      />
    </div>
  )
}
