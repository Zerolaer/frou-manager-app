import { useState } from 'react'
import {
  BoxSelect,
  Check,
  Copy,
  Link2,
  MoreHorizontal,
  Pencil,
  Sparkles,
  Square,
  StickyNote,
  Plus,
  Trash2,
  Type,
  X,
} from 'lucide-react'
import ActionSheet, { type SheetAction } from './ActionSheet'
import { useSafeTranslation } from '@/utils/safeTranslation'

type Kind = 'card' | 'sticky' | 'text' | 'shape'

type Props = {
  selectedCount: number
  edgeSelected: boolean
  editing: boolean
  connecting: boolean
  selectMode: boolean
  onAdd: (kind: Kind) => void
  onAi: () => void
  onSelectMode: () => void
  onEdit: () => void
  onDoneEditing: () => void
  onConnect: () => void
  onDuplicate: () => void
  onDelete: () => void
  onDeleteEdge: () => void
  onClear: () => void
  /** Everything the desktop selection bubble and section label offer. */
  more: SheetAction[]
}

/** Bottom toolbar of the board: every desktop hover, keyboard or double-click action as a button. */
export default function CanvasTouchBar(props: Props) {
  const { t } = useSafeTranslation()
  const [moreOpen, setMoreOpen] = useState(false)

  const button = (label: string, icon: JSX.Element, onClick: () => void, extra = '') => (
    <button key={label} type="button" className={`mweb-canvasbar__btn ${extra}`} onClick={onClick}>
      {icon}
      <span>{label}</span>
    </button>
  )

  let content: JSX.Element
  if (props.connecting) {
    content = (
      <>
        <p className="mweb-canvasbar__hint" role="status">
          {t('mweb.canvas.connectHint')}
        </p>
        {button(t('mweb.cancel'), <X aria-hidden />, props.onClear)}
      </>
    )
  } else if (props.editing) {
    content = <>{button(t('mweb.canvas.done'), <Check aria-hidden />, props.onDoneEditing, 'is-primary')}</>
  } else if (props.edgeSelected) {
    content = (
      <>
        {button(t('mweb.canvas.removeLink'), <Trash2 aria-hidden />, props.onDeleteEdge, 'is-destructive')}
        {button(t('mweb.canvas.done'), <Check aria-hidden />, props.onClear)}
      </>
    )
  } else if (props.selectedCount > 0) {
    content = (
      <>
        {props.selectedCount === 1 && button(t('mweb.canvas.edit'), <Pencil aria-hidden />, props.onEdit, 'is-primary')}
        {props.selectedCount === 1 && button(t('mweb.canvas.connect'), <Link2 aria-hidden />, props.onConnect)}
        {button(t('mweb.canvas.duplicate'), <Copy aria-hidden />, props.onDuplicate)}
        {button(t('mweb.canvas.remove'), <Trash2 aria-hidden />, props.onDelete, 'is-destructive')}
        {button(t('mweb.more'), <MoreHorizontal aria-hidden />, () => setMoreOpen(true))}
        {button(t('mweb.canvas.done'), <Check aria-hidden />, props.onClear)}
      </>
    )
  } else {
    content = (
      <>
        {button(t('mweb.canvas.addCard'), <Plus aria-hidden />, () => props.onAdd('card'), 'is-primary')}
        {button(t('mweb.canvas.sticky'), <StickyNote aria-hidden />, () => props.onAdd('sticky'))}
        {button(t('mweb.canvas.text'), <Type aria-hidden />, () => props.onAdd('text'))}
        {button(t('mweb.canvas.shape'), <Square aria-hidden />, () => props.onAdd('shape'))}
        {button(t('mweb.canvas.ai'), <Sparkles aria-hidden />, props.onAi)}
        {button(
          t('mweb.canvas.selectMode'),
          <BoxSelect aria-hidden />,
          props.onSelectMode,
          props.selectMode ? 'is-on' : ''
        )}
      </>
    )
  }

  return (
    <div className="mweb-canvasbar" role="toolbar" aria-label={t('canvas.toolbarAria')}>
      {content}
      <ActionSheet open={moreOpen} title={t('mweb.actions')} actions={props.more} onClose={() => setMoreOpen(false)} />
    </div>
  )
}
