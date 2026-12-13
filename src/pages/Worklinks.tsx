import { useCallback, useEffect, useMemo, useState } from 'react'
import { Search, Play, Link2, AlertTriangle, X } from 'lucide-react'
import { useSafeTranslation } from '@/utils/safeTranslation'
import { useMobileWeb } from '@/mweb/useMobileWeb'
import { PageErrorBoundary } from '@/components/ErrorBoundaries'
import { useSupabaseAuth } from '@/hooks/useSupabaseAuth'
import { useModalConfirm } from '@/utils/modalConfirm'
import { logger } from '@/lib/monitoring'
import WorklinkCard from '@/components/worklinks/WorklinkCard'
import LinkModal from '@/components/worklinks/LinkModal'
import GroupModal from '@/components/worklinks/GroupModal'
import WorklinksSidebar, { WL_ALL, WL_PINNED, WL_UNFILED } from '@/components/worklinks/WorklinksSidebar'
import type { Worklink, WorklinkGroup } from '@/features/worklinks/types'
import {
  createGroup, createLink, createLinks, deleteGroup, deleteLink, listGroups, listLinks,
  markOpened, updateGroup, updateLink,
} from '@/features/worklinks/api'
import { openUrls } from '@/features/worklinks/utils'
import '@/notes.css'
import '@/worklinks.css'

const COLLAPSED_KEY = 'frovo_worklinks_sidebar_collapsed'

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message
  if (err && typeof err === 'object' && 'message' in err) return String((err as { message: unknown }).message)
  return String(err)
}

function isMissingTable(err: unknown): boolean {
  const code = err && typeof err === 'object' && 'code' in err ? String((err as { code: unknown }).code) : ''
  return code === '42P01' || code === 'PGRST205' || /worklinks.*(does not exist|schema cache)/i.test(errorMessage(err))
}

function WorklinksPageContent() {
  const { t } = useSafeTranslation()
  const mobileWeb = useMobileWeb()
  const { userId } = useSupabaseAuth()
  const { confirm } = useModalConfirm()

  const [groups, setGroups] = useState<WorklinkGroup[]>([])
  const [links, setLinks] = useState<Worklink[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<{ message: string; missingTable: boolean } | null>(null)
  const [activeId, setActiveId] = useState<string>(WL_ALL)
  const [query, setQuery] = useState('')
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem(COLLAPSED_KEY) === 'true' } catch { return false }
  })
  const [blocked, setBlocked] = useState<string[]>([])

  const [linkModal, setLinkModal] = useState<{ open: boolean; link: Worklink | null }>({ open: false, link: null })
  const [groupModal, setGroupModal] = useState<{ open: boolean; group: WorklinkGroup | null }>({ open: false, group: null })

  const reload = useCallback(async () => {
    if (!userId) return
    setLoading(true)
    setError(null)
    try {
      const [g, l] = await Promise.all([listGroups(), listLinks()])
      setGroups(g)
      setLinks(l)
    } catch (err) {
      logger.error('Error loading worklinks:', err)
      setError({ message: errorMessage(err), missingTable: isMissingTable(err) })
    } finally {
      setLoading(false)
    }
  }, [userId])

  useEffect(() => { void reload() }, [reload])

  const groupMap = useMemo(() => new Map(groups.map((g) => [g.id, g])), [groups])

  const counts = useMemo(() => {
    const c: Record<string, number> = { [WL_ALL]: links.length, [WL_PINNED]: 0, [WL_UNFILED]: 0 }
    for (const l of links) {
      if (l.pinned) c[WL_PINNED]++
      if (!l.group_id) c[WL_UNFILED]++
      else c[l.group_id] = (c[l.group_id] ?? 0) + 1
    }
    return c
  }, [links])

  const activeGroup = groupMap.get(activeId) ?? null

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return links.filter((l) => {
      if (activeId === WL_PINNED && !l.pinned) return false
      if (activeId === WL_UNFILED && l.group_id) return false
      if (activeId !== WL_ALL && activeId !== WL_PINNED && activeId !== WL_UNFILED && l.group_id !== activeId) return false
      if (!q) return true
      return l.title.toLowerCase().includes(q) || l.url.toLowerCase().includes(q)
    })
  }, [links, activeId, query])

  const viewTitle =
    activeId === WL_ALL ? t('worklinks.all')
    : activeId === WL_PINNED ? t('worklinks.pinned')
    : activeId === WL_UNFILED ? t('worklinks.noGroup')
    : activeGroup?.name ?? ''

  // ---- открытие ----
  const touchOpened = useCallback((opened: Worklink[]) => {
    const ids = new Set(opened.map((l) => l.id))
    const now = new Date().toISOString()
    setLinks((prev) => prev.map((l) => (ids.has(l.id) ? { ...l, open_count: l.open_count + 1, last_opened_at: now } : l)))
    void markOpened(opened)
  }, [])

  const openMany = useCallback((list: Worklink[]) => {
    if (list.length === 0) return
    const failed = openUrls(list.map((l) => l.url))
    setBlocked(failed)
    touchOpened(list.filter((l) => !failed.includes(l.url)))
  }, [touchOpened])

  const handleOpenOne = useCallback((link: Worklink) => openMany([link]), [openMany])

  const handleOpenGroup = useCallback((group: WorklinkGroup) => {
    openMany(links.filter((l) => l.group_id === group.id))
  }, [links, openMany])

  // ---- ссылки ----
  const handleSaveLink = useCallback(async (draft: { title: string; url: string; group_id: string | null }, id?: string) => {
    try {
      if (id) {
        const updated = await updateLink(id, draft)
        setLinks((prev) => prev.map((l) => (l.id === id ? updated : l)))
      } else {
        const created = await createLink(draft)
        setLinks((prev) => [created, ...prev])
      }
    } catch (err) {
      logger.error('Error saving worklink:', err)
      setError({ message: errorMessage(err), missingTable: isMissingTable(err) })
      throw err
    }
  }, [])

  const handleTogglePin = useCallback(async (link: Worklink) => {
    setLinks((prev) => prev.map((l) => (l.id === link.id ? { ...l, pinned: !l.pinned } : l)))
    try {
      await updateLink(link.id, { pinned: !link.pinned })
    } catch (err) {
      logger.error('Error toggling pin:', err)
      setLinks((prev) => prev.map((l) => (l.id === link.id ? { ...l, pinned: link.pinned } : l)))
    }
  }, [])

  const handleCopy = useCallback((link: Worklink) => {
    void navigator.clipboard?.writeText(link.url).catch(() => undefined)
  }, [])

  const handleDeleteLink = useCallback(async (link: Worklink) => {
    const ok = await confirm(t('worklinks.confirmDeleteLink'), t('worklinks.deleteLinkTitle'))
    if (!ok) return
    try {
      await deleteLink(link.id)
      setLinks((prev) => prev.filter((l) => l.id !== link.id))
    } catch (err) {
      logger.error('Error deleting worklink:', err)
    }
  }, [confirm, t])

  // ---- группы ----
  const handleSaveGroup = useCallback(async (draft: { name: string; color: string; urls: string[] }, id?: string) => {
    try {
      if (id) {
        const updated = await updateGroup(id, { name: draft.name, color: draft.color })
        setGroups((prev) => prev.map((g) => (g.id === id ? updated : g)))
        return
      }
      const created = await createGroup(draft.name, draft.color, groups.length)
      setGroups((prev) => [...prev, created])
      setActiveId(created.id)
      if (draft.urls.length > 0) {
        const added = await createLinks(draft.urls.map((url) => ({ title: '', url, group_id: created.id })))
        setLinks((prev) => [...added, ...prev])
      }
    } catch (err) {
      logger.error('Error saving group:', err)
      setError({ message: errorMessage(err), missingTable: isMissingTable(err) })
      throw err
    }
  }, [groups.length])

  const handleDeleteGroup = useCallback(async (group: WorklinkGroup) => {
    const ok = await confirm(t('worklinks.confirmDeleteGroup'), t('worklinks.deleteGroupTitle'))
    if (!ok) return
    try {
      await deleteGroup(group.id)
      setGroups((prev) => prev.filter((g) => g.id !== group.id))
      // БД: group_id -> null (on delete set null), отражаем локально
      setLinks((prev) => prev.map((l) => (l.group_id === group.id ? { ...l, group_id: null } : l)))
      if (activeId === group.id) setActiveId(WL_ALL)
    } catch (err) {
      logger.error('Error deleting group:', err)
    }
  }, [activeId, confirm, t])

  const handleReorder = useCallback(async (fromId: string, toId: string) => {
    const list = [...groups]
    const a = list.findIndex((g) => g.id === fromId)
    const b = list.findIndex((g) => g.id === toId)
    if (a < 0 || b < 0) return
    const [moved] = list.splice(a, 1)
    list.splice(b, 0, moved)
    const withPos = list.map((g, i) => ({ ...g, position: i }))
    setGroups(withPos)
    try {
      await Promise.all(withPos.map((g) => updateGroup(g.id, { position: g.position })))
    } catch (err) {
      logger.error('Error reordering groups:', err)
    }
  }, [groups])

  // ---- действия из SubHeader ----
  useEffect(() => {
    const onAction = (event: Event) => {
      const action = (event as CustomEvent).detail
      if (action === 'add-link') setLinkModal({ open: true, link: null })
      else if (action === 'add-group') setGroupModal({ open: true, group: null })
    }
    window.addEventListener('subheader-action', onAction)
    return () => window.removeEventListener('subheader-action', onAction)
  }, [])

  const toggleCollapsed = useCallback(() => {
    setCollapsed((c) => {
      try { localStorage.setItem(COLLAPSED_KEY, String(!c)) } catch { /* ignore */ }
      return !c
    })
  }, [])

  const defaultGroupForNew = activeGroup ? activeGroup.id : null
  const canLaunch = visible.length > 0
  const launchLabel = activeGroup ? t('worklinks.openGroup') : t('worklinks.openAll')

  return (
    <div className={`notes-page worklinks-page ${collapsed ? 'is-collapsed' : ''}`}>
      <WorklinksSidebar
        groups={groups}
        counts={counts}
        activeId={activeId}
        collapsed={collapsed}
        onChange={setActiveId}
        onToggleCollapse={toggleCollapsed}
        onAddGroup={() => setGroupModal({ open: true, group: null })}
        onEditGroup={(group) => setGroupModal({ open: true, group })}
        onDeleteGroup={handleDeleteGroup}
        onOpenGroup={handleOpenGroup}
        onReorder={handleReorder}
      />

      <div className="notes-content wl-content">
        <div className="wl-toolbar">
          <div className="wl-toolbar-title">
            {activeGroup && <span className="wl-dot" style={{ background: activeGroup.color ?? '#94a3b8' }} />}
            <h2>{viewTitle}</h2>
            <span className="wl-toolbar-count">{visible.length}</span>
          </div>
          <div className="wl-search">
            <Search size={15} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('worklinks.search')}
              aria-label={t('worklinks.search')}
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} aria-label={t('worklinks.clearSearch')}><X size={14} /></button>
            )}
          </div>
          <button
            type="button"
            className="btn modal-btn inline-flex items-center gap-2 whitespace-nowrap wl-launch"
            disabled={!canLaunch}
            onClick={() => openMany(visible)}
          >
            <Play size={14} />
            {launchLabel}
            {canLaunch && <span className="wl-launch-count">{visible.length}</span>}
          </button>
        </div>

        {blocked.length > 0 && (
          <div className="wl-banner" role="alert">
            <AlertTriangle size={16} />
            <span>{t('worklinks.popupBlocked', { count: blocked.length })}</span>
            <button type="button" onClick={() => setBlocked(openUrls(blocked))}>{t('worklinks.openRest')}</button>
            <button type="button" className="wl-banner-close" onClick={() => setBlocked([])} aria-label={t('actions.close')}><X size={14} /></button>
          </div>
        )}

        {/* Phone browsers allow one window per tap: list the rest as plain links. */}
        {mobileWeb && blocked.length > 0 && (
          <ul className="mweb-list" aria-label={t('mweb.links.blocked')}>
            {blocked.map((url) => (
              <li key={url} className="mweb-row">
                <a className="mweb-row__main" href={url} target="_blank" rel="noreferrer noopener" onClick={() => setBlocked((list) => list.filter((u) => u !== url))}>
                  <span className="mweb-row__title">{url}</span>
                </a>
              </li>
            ))}
          </ul>
        )}

        {loading ? (
          <div className="wl-state">{t('worklinks.loading')}</div>
        ) : error ? (
          <div className="wl-state wl-state-error">
            <strong>{error.missingTable ? t('worklinks.setupTitle') : t('worklinks.loadError')}</strong>
            <p>{error.missingTable ? t('worklinks.setupHint') : error.message}</p>
            <button type="button" className="btn btn-outline modal-btn" onClick={() => void reload()}>{t('worklinks.retry')}</button>
          </div>
        ) : visible.length === 0 ? (
          <div className="wl-state">
            <Link2 size={32} className="wl-empty-icon" />
            <strong>{query ? t('worklinks.nothingFound') : t('worklinks.emptyTitle')}</strong>
            {!query && <p>{t('worklinks.emptyHint')}</p>}
            {!query && (
              <button type="button" className="btn modal-btn" onClick={() => setLinkModal({ open: true, link: null })}>
                {t('worklinks.newLink')}
              </button>
            )}
          </div>
        ) : (
          <div className="wl-grid">
            {visible.map((l) => (
              <WorklinkCard
                key={l.id}
                link={l}
                group={l.group_id ? groupMap.get(l.group_id) : null}
                showGroup={!activeGroup}
                onOpen={handleOpenOne}
                onTogglePin={handleTogglePin}
                onEdit={(link) => setLinkModal({ open: true, link })}
                onCopy={handleCopy}
                onDelete={handleDeleteLink}
              />
            ))}
          </div>
        )}
      </div>

      <LinkModal
        open={linkModal.open}
        link={linkModal.link}
        groups={groups}
        defaultGroupId={defaultGroupForNew}
        onClose={() => setLinkModal({ open: false, link: null })}
        onSave={handleSaveLink}
      />
      <GroupModal
        open={groupModal.open}
        group={groupModal.group}
        onClose={() => setGroupModal({ open: false, group: null })}
        onSave={handleSaveGroup}
      />
    </div>
  )
}

export default function WorklinksPage() {
  const { t } = useSafeTranslation()
  return (
    <PageErrorBoundary
      pageName={t('pages.worklinks')}
      onError={(error, errorInfo) => logger.error('Worklinks page error:', { error, errorInfo })}
    >
      <WorklinksPageContent />
    </PageErrorBoundary>
  )
}
