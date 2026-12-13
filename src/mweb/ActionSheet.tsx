import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useSafeTranslation } from '@/utils/safeTranslation'
import '@/mobile-shell.css'

export type SheetAction = {
  id: string
  label: string
  icon?: ReactNode
  destructive?: boolean
  active?: boolean
  onSelect: () => void
}

type Props = {
  open: boolean
  title?: string
  actions?: SheetAction[]
  children?: ReactNode
  onClose: () => void
}

/** Short choices only. Forms with typing use a full-screen modal instead. */
export default function ActionSheet({ open, title, actions = [], children, onClose }: Props) {
  const { t } = useSafeTranslation()
  const panelRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!open) return
    const previous = document.activeElement as HTMLElement | null
    panelRef.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      previous?.focus?.()
    }
  }, [open])

  if (!open) return null

  return createPortal(
    <div className="mobile-action-sheet" onClick={(e) => e.stopPropagation()}>
      <button type="button" className="mobile-action-sheet__backdrop" aria-label={t('mweb.close')} onClick={onClose} />
      <div ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className="mobile-action-sheet__panel mweb-sheet">
        {title ? <p className="mweb-sheet__title">{title}</p> : null}
        <div className="mweb-sheet__scroll">
          {children}
          {actions.map((action) => (
            <button
              key={action.id}
              type="button"
              aria-current={action.active || undefined}
              className={`mobile-action-sheet__item ${action.destructive ? 'is-destructive' : ''} ${action.active ? 'mweb-sheet__item--active' : ''}`}
              onClick={() => {
                onClose()
                action.onSelect()
              }}
            >
              {action.icon}
              <span className="mweb-sheet__label">{action.label}</span>
            </button>
          ))}
        </div>
        <button type="button" className="mobile-action-sheet__cancel" onClick={onClose}>
          {t('mweb.close')}
        </button>
      </div>
    </div>,
    document.body
  )
}
