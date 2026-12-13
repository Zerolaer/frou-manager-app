import { useState, useSyncExternalStore } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { CalendarDays, FolderPlus, LayoutGrid, MoreHorizontal, Plus, Share2 } from 'lucide-react'
import { useSafeTranslation } from '@/utils/safeTranslation'
import WeekSelector from '@/components/WeekSelector'
import {
  dispatchTasksSubheaderAction,
  getTasksAccessSnapshot,
  getTasksViewModeSnapshot,
  subscribeTasksAccess,
  subscribeTasksViewMode,
} from '@/lib/tasksSubheaderBridge'
import { dispatchFinanceSubheaderAction } from '@/lib/financeSubheaderBridge'
import ActionSheet, { type SheetAction } from './ActionSheet'

type Props = {
  selectedWeek: Date
  onWeekChange: (week: Date) => void
  /** Same `subheader-action` events the desktop subheader sends. */
  onAction: (action: string) => void
}

/** Page title plus the one primary action of the screen. */
export default function MwebHeader({ selectedWeek, onWeekChange, onAction }: Props) {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { t } = useSafeTranslation()
  const access = useSyncExternalStore(subscribeTasksAccess, getTasksAccessSnapshot, getTasksAccessSnapshot)
  const viewMode = useSyncExternalStore(subscribeTasksViewMode, getTasksViewModeSnapshot, getTasksViewModeSnapshot)
  const [menuOpen, setMenuOpen] = useState(false)

  let title = ''
  let primary: { label: string; run: () => void } | null = null
  const icons: { id: string; label: string; icon: typeof Plus; run: () => void }[] = []
  let menu: SheetAction[] = []

  if (pathname === '/') {
    title = t('pages.overview')
    primary = { label: t('mweb.newTask'), run: () => navigate('/tasks?new=1') }
  } else if (pathname === '/tasks') {
    title = t('pages.tasks')
    if (access !== 'viewer') primary = { label: t('mweb.newTask'), run: () => dispatchTasksSubheaderAction('add-task') }
    if (access === 'owner') {
      icons.push({ id: 'share', label: t('sharing.share'), icon: Share2, run: () => dispatchTasksSubheaderAction('share') })
    }
    if (viewMode === 'week' && (access === 'all' || access === 'owner')) {
      icons.push({ id: 'calendar', label: t('actions.calendar'), icon: CalendarDays, run: () => dispatchTasksSubheaderAction('calendar') })
    }
  } else if (pathname === '/finance') {
    title = t('pages.finance')
    primary = { label: t('mweb.add'), run: () => dispatchFinanceSubheaderAction('add-entry') }
    menu = [
      { id: 'add-category', label: t('mweb.finance.addCategory'), onSelect: () => dispatchFinanceSubheaderAction('add-category') },
      { id: 'annual-stats', label: t('mweb.finance.stats'), onSelect: () => dispatchFinanceSubheaderAction('annual-stats') },
      { id: 'ai-assistant', label: t('mweb.finance.assistant'), onSelect: () => dispatchFinanceSubheaderAction('ai-assistant') },
    ]
  } else if (pathname === '/notes') {
    title = t('pages.notes')
    primary = { label: t('actions.newNote'), run: () => onAction('add-note') }
  } else if (pathname === '/worklinks') {
    title = t('pages.worklinks')
    primary = { label: t('worklinks.addLink'), run: () => onAction('add-link') }
    icons.push({ id: 'add-group', label: t('worklinks.addGroup'), icon: FolderPlus, run: () => onAction('add-group') })
  } else if (pathname.startsWith('/canvas')) {
    title = t('nav.canvas')
    icons.push({ id: 'boards', label: t('mweb.canvas.boards'), icon: LayoutGrid, run: () => onAction('canvas-boards') })
  } else if (pathname === '/settings') {
    title = t('mweb.settings')
  }

  if (!title) return null

  return (
    <header className={`mweb-header ${pathname.startsWith('/canvas') ? 'mweb-header--compact' : ''}`}>
      <div className="mweb-header__row">
        <h1>{title}</h1>
        {icons.map(({ id, label, icon: Icon, run }) => (
          <button key={id} type="button" className="mweb-icon-btn" aria-label={label} title={label} onClick={run}>
            <Icon aria-hidden />
          </button>
        ))}
        {menu.length > 0 ? (
          <button type="button" className="mweb-icon-btn" aria-label={t('mweb.actions')} onClick={() => setMenuOpen(true)}>
            <MoreHorizontal aria-hidden />
          </button>
        ) : null}
        {primary ? (
          <button type="button" className="mweb-primary" aria-label={primary.label} onClick={primary.run}>
            <Plus aria-hidden />
            <span>{primary.label}</span>
          </button>
        ) : null}
      </div>
      {pathname === '/' ? (
        <div className="mweb-header__sub">
          <WeekSelector selectedWeek={selectedWeek} onWeekChange={onWeekChange} maxWeeksBack={3} />
        </div>
      ) : null}
      <ActionSheet open={menuOpen} title={title} actions={menu} onClose={() => setMenuOpen(false)} />
    </header>
  )
}
