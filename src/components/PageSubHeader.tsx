import { useSyncExternalStore } from 'react'
import { useLocation } from 'react-router-dom'
import { Plus, Calendar, Target, Bot, FolderPlus, CalendarDays, Columns3, Share2 } from 'lucide-react'
import { useSafeTranslation } from '@/utils/safeTranslation'
import YearSelector from './YearSelector'
import WeekSelector from './WeekSelector'
import ProjectFilterDropdown from './ProjectFilterDropdown'
import { TASK_PROJECT_ALL } from '@/lib/constants'
import {
  dispatchTasksSubheaderAction,
  getTasksViewModeSnapshot,
  subscribeTasksViewMode,
  getTasksAccessSnapshot,
  subscribeTasksAccess,
} from '@/lib/tasksSubheaderBridge'
import { dispatchFinanceSubheaderAction } from '@/lib/financeSubheaderBridge'
import type { Project } from '@/types/shared'

export interface PageSubHeaderProps {
  onAction?: (action: string) => void
  currentYear?: number
  onYearChange?: (year: number) => void
  selectedWeek?: Date
  onWeekChange?: (week: Date) => void
  tasksProjectsData?: {
    projects: Project[]
    selectedProjectIds: string[]
    activeProject: string | null
  } | null
  onProjectsFilterChange?: (projectIds: string[]) => void
}

export default function PageSubHeader({
  onAction,
  currentYear,
  onYearChange,
  selectedWeek,
  onWeekChange,
  tasksProjectsData,
  onProjectsFilterChange,
}: PageSubHeaderProps) {
  const location = useLocation()
  const { t } = useSafeTranslation()
  const tasksViewMode = useSyncExternalStore(subscribeTasksViewMode, getTasksViewModeSnapshot, getTasksViewModeSnapshot)
  const tasksAccess = useSyncExternalStore(subscribeTasksAccess, getTasksAccessSnapshot, getTasksAccessSnapshot)
  /** Someone else's project: kanban board only, no calendar or project filter. */
  const isSharedProject = tasksAccess === 'editor' || tasksAccess === 'viewer'

  const getSubHeaderContent = () => {
    switch (location.pathname) {
      case '/':
        return { title: t('pages.overview'), actions: [] as const }
      case '/finance':
        return {
          title: t('pages.finance'),
          actions: [
            { id: 'add-category', label: t('actions.addCategory'), icon: Plus, variant: 'primary' as const },
            { id: 'ai-assistant', label: t('actions.aiAssistant'), icon: Bot, variant: 'secondary' as const },
            { id: 'annual-stats', label: t('actions.annualStats'), icon: Target, variant: 'secondary' as const },
          ],
        }
      case '/tasks':
        return {
          title: t('pages.tasks'),
          actions: [
            ...(tasksAccess === 'viewer'
              ? []
              : [{ id: 'add-task', label: t('actions.newTask'), icon: Plus, variant: 'primary' as const }]),
            ...(tasksAccess === 'owner'
              ? [{ id: 'share', label: t('sharing.share'), icon: Share2, variant: 'secondary' as const }]
              : []),
            // Week calendar navigation makes no sense on the kanban board
            ...(tasksViewMode === 'kanban' || isSharedProject
              ? []
              : [{ id: 'calendar', label: t('actions.calendar'), icon: Calendar, variant: 'secondary' as const }]),
          ],
        }
      case '/notes':
        return {
          title: t('pages.notes'),
          actions: [
            { id: 'add-note', label: t('actions.newNote'), icon: Plus, variant: 'primary' as const },
          ],
        }
      case '/worklinks':
        return {
          title: t('pages.worklinks'),
          actions: [
            { id: 'add-link', label: t('worklinks.addLink'), icon: Plus, variant: 'primary' as const },
            { id: 'add-group', label: t('worklinks.addGroup'), icon: FolderPlus, variant: 'secondary' as const },
          ],
        }
      case '/habits':
        // PARKED (intentional): unused while HABITS_FEATURE_ENABLED is false. Do not delete.
        return {
          title: t('pages.habits'),
          actions: [
            { id: 'add-habit', label: t('habits.createHabit'), icon: Plus, variant: 'primary' as const },
          ],
        }
      default:
        return null
    }
  }

  const subHeaderContent = getSubHeaderContent()
  if (!subHeaderContent) return null

  const handleAction = (actionId: string) => {
    if (location.pathname === '/tasks') {
      dispatchTasksSubheaderAction(actionId)
      return
    }
    if (location.pathname === '/finance') {
      dispatchFinanceSubheaderAction(actionId)
      return
    }
    onAction?.(actionId)
  }

  return (
    <div className="page-subheader shrink-0 flex items-center min-h-10">
      <div className="flex items-center justify-between w-full gap-3 min-h-10 min-w-0">
        <h1 className="!m-0 !text-lg !font-semibold text-gray-900 leading-none truncate flex items-center">
          {subHeaderContent.title}
        </h1>

        <div className="flex items-center gap-2 min-w-0 flex-shrink-0">
          {location.pathname === '/' && selectedWeek && onWeekChange && (
            <WeekSelector
              selectedWeek={selectedWeek}
              onWeekChange={onWeekChange}
              maxWeeksBack={3}
            />
          )}

          {location.pathname === '/finance' && currentYear && onYearChange && (
            <YearSelector currentYear={currentYear} onYearChange={onYearChange} />
          )}

          {location.pathname === '/tasks' &&
            tasksProjectsData &&
            tasksProjectsData.activeProject === TASK_PROJECT_ALL && (
              <ProjectFilterDropdown
                projects={tasksProjectsData.projects}
                selectedProjectIds={tasksProjectsData.selectedProjectIds}
                onSelectionChange={(projectIds) => {
                  onProjectsFilterChange?.(projectIds)
                }}
              />
            )}

          {location.pathname === '/tasks' && isSharedProject && (
            <span className="text-sm text-gray-500 whitespace-nowrap">{t(`sharing.roles.${tasksAccess}`)}</span>
          )}

          {location.pathname === '/tasks' && !isSharedProject && (
            <div
              className="view-switch"
              role="radiogroup"
              aria-label={t('tasks.view.label')}
              data-mode={tasksViewMode}
            >
              <span className="view-switch__thumb" aria-hidden="true" />
              {([
                { mode: 'week', icon: CalendarDays, label: t('tasks.view.week') },
                { mode: 'kanban', icon: Columns3, label: t('tasks.view.kanban') },
              ] as const).map(({ mode, icon: Icon, label }) => (
                <button
                  key={mode}
                  type="button"
                  role="radio"
                  aria-checked={tasksViewMode === mode}
                  className={`view-switch__item ${tasksViewMode === mode ? 'is-active' : ''}`}
                  onClick={() => dispatchTasksSubheaderAction(mode === 'week' ? 'view-week' : 'view-kanban')}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {label}
                </button>
              ))}
            </div>
          )}

          {subHeaderContent.actions.map((action) => {
            const Icon = action.icon
            const isPrimary = action.variant === 'primary'

            return (
              <button
                type="button"
                key={action.id}
                onClick={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  handleAction(action.id)
                }}
                className={`btn modal-btn inline-flex items-center gap-2 flex-shrink-0 whitespace-nowrap ${
                  isPrimary ? '' : 'btn-outline'
                }`}
                aria-label={action.label}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {action.label}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
