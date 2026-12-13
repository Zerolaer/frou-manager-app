import { memo, useState } from 'react'
import { Pin, Pencil, Trash2, Copy, ExternalLink, MoreHorizontal } from 'lucide-react'
import ActionSheet from '@/mweb/ActionSheet'
import { useMobileWeb } from '@/mweb/useMobileWeb'
import { useSafeTranslation } from '@/utils/safeTranslation'
import type { Worklink, WorklinkGroup } from '@/features/worklinks/types'
import { getFaviconUrl, getHostname } from '@/features/worklinks/utils'

type Props = {
  link: Worklink
  group?: WorklinkGroup | null
  showGroup: boolean
  onOpen: (link: Worklink) => void
  onTogglePin: (link: Worklink) => void
  onEdit: (link: Worklink) => void
  onCopy: (link: Worklink) => void
  onDelete: (link: Worklink) => void
}

function WorklinkCard({ link, group, showGroup, onOpen, onTogglePin, onEdit, onCopy, onDelete }: Props) {
  const { t } = useSafeTranslation()
  const [iconFailed, setIconFailed] = useState(false)
  const touch = useMobileWeb()
  const [sheetOpen, setSheetOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const host = getHostname(link.url)
  const title = link.title || host
  const stop = (fn: () => void) => (e: React.MouseEvent) => {
    e.stopPropagation()
    fn()
  }

  return (
    <div
      className={`wl-card ${link.pinned ? 'is-pinned' : ''}`}
      role="link"
      tabIndex={0}
      title={link.url}
      onClick={() => onOpen(link)}
      onKeyDown={(e) => { if (e.key === 'Enter') onOpen(link) }}
    >
      <div className="wl-card-icon">
        {iconFailed ? (
          <span className="wl-card-letter">{host.charAt(0).toUpperCase()}</span>
        ) : (
          <img src={getFaviconUrl(link.url)} alt="" loading="lazy" onError={() => setIconFailed(true)} />
        )}
      </div>
      <div className="wl-card-body">
        <div className="wl-card-title">{title}</div>
        <div className="wl-card-host" role="status">{copied ? t('mweb.links.copied') : host}</div>
      </div>
      {touch && (
        // Keeps taps inside the sheet (a portal) from opening the link.
        <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
          <button
            type="button"
            className="mweb-icon-btn"
            aria-label={t('mweb.links.linkActions', { title })}
            onClick={() => setSheetOpen(true)}
          >
            <MoreHorizontal aria-hidden />
          </button>
          <ActionSheet
            open={sheetOpen}
            title={title}
            onClose={() => setSheetOpen(false)}
            actions={[
              { id: 'pin', label: link.pinned ? t('notes.unpin') : t('notes.pin'), icon: <Pin />, onSelect: () => onTogglePin(link) },
              {
                id: 'copy',
                label: t('worklinks.copyLink'),
                icon: <Copy />,
                onSelect: () => {
                  onCopy(link)
                  setCopied(true)
                  setTimeout(() => setCopied(false), 2000)
                },
              },
              { id: 'edit', label: t('actions.edit'), icon: <Pencil />, onSelect: () => onEdit(link) },
              { id: 'delete', label: t('actions.delete'), icon: <Trash2 />, destructive: true, onSelect: () => onDelete(link) },
            ]}
          />
        </span>
      )}
      {showGroup && group && (
        <span className="wl-card-group" style={{ background: `${group.color ?? '#94a3b8'}1f`, color: group.color ?? '#64748b' }}>
          {group.name}
        </span>
      )}
      {!touch && <div className="wl-card-actions">
        <button type="button" onClick={stop(() => onTogglePin(link))} aria-label={link.pinned ? t('notes.unpin') : t('notes.pin')} className={link.pinned ? 'is-on' : ''}>
          <Pin size={14} />
        </button>
        <button type="button" onClick={stop(() => onCopy(link))} aria-label={t('worklinks.copyLink')}>
          <Copy size={14} />
        </button>
        <button type="button" onClick={stop(() => onEdit(link))} aria-label={t('actions.edit')}>
          <Pencil size={14} />
        </button>
        <button type="button" onClick={stop(() => onDelete(link))} aria-label={t('actions.delete')} className="is-danger">
          <Trash2 size={14} />
        </button>
      </div>}
      {!touch && <ExternalLink size={14} className="wl-card-ext" aria-hidden />}
    </div>
  )
}

export default memo(WorklinkCard)
