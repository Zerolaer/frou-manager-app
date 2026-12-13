import { useState } from 'react'
import { ChevronLeft, Plus, Play, Pencil, Trash2, Star, Folder, Layers, Inbox, MoreHorizontal } from 'lucide-react'
import ActionSheet from '@/mweb/ActionSheet'
import { useMobileWeb } from '@/mweb/useMobileWeb'
import { useSafeTranslation } from '@/utils/safeTranslation'
import type { WorklinkGroup } from '@/features/worklinks/types'

export const WL_ALL = 'ALL'
export const WL_PINNED = 'PINNED'
export const WL_UNFILED = 'UNFILED'

type Props = {
  groups: WorklinkGroup[]
  counts: Record<string, number>
  activeId: string
  collapsed: boolean
  onChange: (id: string) => void
  onToggleCollapse: () => void
  onAddGroup: () => void
  onEditGroup: (group: WorklinkGroup) => void
  onDeleteGroup: (group: WorklinkGroup) => void
  onOpenGroup: (group: WorklinkGroup) => void
  onReorder: (fromId: string, toId: string) => void
}

export default function WorklinksSidebar({
  groups, counts, activeId, collapsed, onChange, onToggleCollapse,
  onAddGroup, onEditGroup, onDeleteGroup, onOpenGroup, onReorder,
}: Props) {
  const { t } = useSafeTranslation()
  const [dragId, setDragId] = useState<string | null>(null)

  const system = [
    { id: WL_ALL, label: t('worklinks.all'), icon: Layers },
    { id: WL_PINNED, label: t('worklinks.pinned'), icon: Star },
    { id: WL_UNFILED, label: t('worklinks.noGroup'), icon: Inbox },
  ]

  // Phone: a row of chips; the selected group gets a button for its actions.
  const touch = useMobileWeb()
  const [sheetOpen, setSheetOpen] = useState(false)
  const activeIndex = groups.findIndex((g) => g.id === activeId)
  const activeGroup = activeIndex >= 0 ? groups[activeIndex] : null

  if (touch) {
    return (
      <nav className="mweb-folders" aria-label={t('worklinks.groups')}>
        <div className="mweb-folders__strip">
          {[...system.map((s) => ({ id: s.id as string, name: s.label, color: null as string | null | undefined, group: false })), ...groups.map((g) => ({ id: g.id, name: g.name, color: g.color, group: true }))].map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={activeId === item.id}
              className={`mweb-folders__chip ${activeId === item.id ? 'is-active' : ''}`}
              onClick={() => onChange(item.id)}
            >
              {item.group && <span className="mweb-dot" style={{ background: item.color ?? '#94a3b8' }} />}
              <span>{item.name} · {counts[item.id] ?? 0}</span>
            </button>
          ))}
        </div>
        {activeGroup && (
          <button type="button" className="mweb-icon-btn" aria-label={t('mweb.links.groupActions', { name: activeGroup.name })} onClick={() => setSheetOpen(true)}>
            <MoreHorizontal aria-hidden />
          </button>
        )}
        <ActionSheet
          open={sheetOpen && !!activeGroup}
          title={activeGroup?.name}
          onClose={() => setSheetOpen(false)}
          actions={activeGroup ? [
            { id: 'open', label: t('worklinks.openGroup'), icon: <Play />, onSelect: () => onOpenGroup(activeGroup) },
            { id: 'edit', label: t('actions.edit'), icon: <Pencil />, onSelect: () => onEditGroup(activeGroup) },
            ...(activeIndex > 0 ? [{ id: 'up', label: t('mweb.moveUp'), onSelect: () => onReorder(activeGroup.id, groups[activeIndex - 1].id) }] : []),
            ...(activeIndex < groups.length - 1 ? [{ id: 'down', label: t('mweb.moveDown'), onSelect: () => onReorder(activeGroup.id, groups[activeIndex + 1].id) }] : []),
            { id: 'delete', label: t('actions.delete'), icon: <Trash2 />, destructive: true, onSelect: () => onDeleteGroup(activeGroup) },
          ] : []}
        />
      </nav>
    )
  }

  return (
    <aside className="notes-folders wl-sidebar" style={{ width: collapsed ? 72 : 280 }}>
      <div className="wl-sidebar-head">
        <button className="sidebar-btn btn-outline" onClick={onToggleCollapse} aria-label={collapsed ? t('aria.expand') : t('aria.collapse')}>
          <ChevronLeft size={16} style={{ transform: collapsed ? 'rotate(180deg)' : 'none', transition: 'transform .3s' }} />
        </button>
        {!collapsed && <div className="wl-sidebar-title">{t('worklinks.groups')}</div>}
        {!collapsed && (
          <button className="sidebar-btn btn-outline" onClick={onAddGroup} aria-label={t('worklinks.newGroup')}>
            <Plus size={16} />
          </button>
        )}
      </div>

      <div className="wl-sidebar-list">
        {system.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            className={`wl-item ${activeId === id ? 'is-active' : ''}`}
            onClick={() => onChange(id)}
            title={collapsed ? label : undefined}
          >
            <Icon size={16} className="wl-item-icon" />
            {!collapsed && <span className="wl-item-name">{label}</span>}
            {!collapsed && <span className="wl-item-count">{counts[id] ?? 0}</span>}
          </button>
        ))}

        {groups.length > 0 && <div className="wl-sidebar-sep" />}

        {groups.map((g) => (
          <div
            key={g.id}
            className={`wl-item-wrap ${dragId === g.id ? 'is-dragging' : ''}`}
            draggable
            onDragStart={() => setDragId(g.id)}
            onDragEnd={() => setDragId(null)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => { if (dragId && dragId !== g.id) onReorder(dragId, g.id); setDragId(null) }}
          >
            <button
              className={`wl-item ${activeId === g.id ? 'is-active' : ''}`}
              onClick={() => onChange(g.id)}
              title={collapsed ? g.name : undefined}
            >
              <Folder size={16} className="wl-item-icon" style={{ color: activeId === g.id ? '#fff' : g.color ?? '#94a3b8' }} fill="currentColor" />
              {!collapsed && <span className="wl-item-name">{g.name}</span>}
              {!collapsed && <span className="wl-item-count">{counts[g.id] ?? 0}</span>}
            </button>
            {!collapsed && (
              <div className="wl-item-tools">
                <button onClick={() => onOpenGroup(g)} aria-label={t('worklinks.openGroup')} title={t('worklinks.openGroup')}><Play size={12} /></button>
                <button onClick={() => onEditGroup(g)} aria-label={t('actions.edit')}><Pencil size={12} /></button>
                <button onClick={() => onDeleteGroup(g)} aria-label={t('actions.delete')} className="is-danger"><Trash2 size={12} /></button>
              </div>
            )}
          </div>
        ))}
      </div>
    </aside>
  )
}
