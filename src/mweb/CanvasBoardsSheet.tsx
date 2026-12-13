import { useEffect, useState } from 'react'
import { MoreHorizontal, Pencil, Plus, Trash2 } from 'lucide-react'
import ActionSheet from './ActionSheet'
import { UnifiedModal, useModalActions } from '@/components/ui/ModalSystem'
import { CoreInput } from '@/components/ui/CoreInput'
import { useSafeTranslation } from '@/utils/safeTranslation'

type Board = { id: string; name: string }

type Props = {
  boards: Board[]
  activeId?: string
  onSelect: (id: string) => void
  onCreate: () => void
  onRename: (id: string, name: string) => void
  onDelete: (id: string) => void
}

/** Phone replacement for the desktop projects dock; opened from the header. */
export default function CanvasBoardsSheet({ boards, activeId, onSelect, onCreate, onRename, onDelete }: Props) {
  const { t } = useSafeTranslation()
  const { createSimpleFooter } = useModalActions()
  const [open, setOpen] = useState(false)
  const [menu, setMenu] = useState<Board | null>(null)
  const [renaming, setRenaming] = useState<Board | null>(null)
  const [name, setName] = useState('')

  useEffect(() => {
    const onAction = (event: Event) => {
      if ((event as CustomEvent<string>).detail === 'canvas-boards') setOpen(true)
    }
    window.addEventListener('subheader-action', onAction)
    return () => window.removeEventListener('subheader-action', onAction)
  }, [])

  const save = () => {
    if (renaming && name.trim()) onRename(renaming.id, name.trim())
    setRenaming(null)
  }

  return (
    <>
      <ActionSheet open={open} title={t('mweb.canvas.boards')} onClose={() => setOpen(false)}>
        {boards.map((board) => (
          <div key={board.id} className="mweb-sheet__pair">
            <button
              type="button"
              aria-current={board.id === activeId || undefined}
              className={`mobile-action-sheet__item ${board.id === activeId ? 'mweb-sheet__item--active' : ''}`}
              onClick={() => {
                setOpen(false)
                onSelect(board.id)
              }}
            >
              <span className="mweb-sheet__label">{board.name}</span>
            </button>
            <button
              type="button"
              className="mweb-icon-btn"
              aria-label={t('mweb.canvas.boardActions', { name: board.name })}
              onClick={() => {
                setOpen(false)
                setMenu(board)
              }}
            >
              <MoreHorizontal aria-hidden />
            </button>
          </div>
        ))}
        <button
          type="button"
          className="mobile-action-sheet__item"
          onClick={() => {
            setOpen(false)
            onCreate()
          }}
        >
          <Plus aria-hidden />
          <span className="mweb-sheet__label">{t('mweb.canvas.newBoard')}</span>
        </button>
      </ActionSheet>

      <ActionSheet
        open={!!menu}
        title={menu?.name}
        onClose={() => setMenu(null)}
        actions={
          menu
            ? [
                {
                  id: 'rename',
                  label: t('mweb.canvas.renameBoard'),
                  icon: <Pencil />,
                  onSelect: () => {
                    setName(menu.name)
                    setRenaming(menu)
                  },
                },
                {
                  id: 'delete',
                  label: t('mweb.canvas.deleteBoard'),
                  icon: <Trash2 />,
                  destructive: true,
                  onSelect: () => onDelete(menu.id),
                },
              ]
            : []
        }
      />

      <UnifiedModal
        open={!!renaming}
        onClose={() => setRenaming(null)}
        title={t('mweb.canvas.renameBoard')}
        footer={createSimpleFooter(
          { label: t('actions.save'), onClick: save, disabled: !name.trim() },
          { label: t('actions.cancel'), onClick: () => setRenaming(null) }
        )}
      >
        <CoreInput value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </UnifiedModal>
    </>
  )
}
