import { useEffect, useState } from 'react'
import { useSafeTranslation } from '@/utils/safeTranslation'
import { UnifiedModal, useModalActions } from '@/components/ui/ModalSystem'
import { ModalField, ModalInput, ModalTextarea } from '@/components/ui/ModalForm'
import type { WorklinkGroup } from '@/features/worklinks/types'
import { parseUrlList } from '@/features/worklinks/utils'

export const GROUP_COLORS = ['#ef4444', '#f97316', '#f59e0b', '#22c55e', '#10b981', '#06b6d4', '#3b82f6', '#6366f1', '#a855f7', '#ec4899', '#64748b']

type Props = {
  open: boolean
  group: WorklinkGroup | null
  onClose: () => void
  onSave: (draft: { name: string; color: string; urls: string[] }, id?: string) => Promise<void>
}

export default function GroupModal({ open, group, onClose, onSave }: Props) {
  const { t } = useSafeTranslation()
  const { createSimpleFooter } = useModalActions()
  const [name, setName] = useState('')
  const [color, setColor] = useState(GROUP_COLORS[6])
  const [bulk, setBulk] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setName(group?.name ?? '')
    setColor(group?.color ?? GROUP_COLORS[6])
    setBulk('')
    setSaving(false)
  }, [open, group])

  const urls = parseUrlList(bulk)

  async function submit() {
    const trimmed = name.trim()
    if (!trimmed || saving) return
    setSaving(true)
    try {
      await onSave({ name: trimmed, color, urls }, group?.id)
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <UnifiedModal
      open={open}
      onClose={onClose}
      title={group ? t('worklinks.editGroup') : t('worklinks.newGroup')}
      footer={createSimpleFooter(
        { label: group ? t('actions.save') : t('actions.create'), onClick: submit, loading: saving, disabled: !name.trim() },
        { label: t('actions.cancel'), onClick: onClose },
      )}
    >
      <div className="space-y-4">
        <ModalField label={t('worklinks.groupName')} required>
          <ModalInput
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void submit() } }}
            placeholder={t('worklinks.groupNamePlaceholder')}
          />
        </ModalField>
        <ModalField label={t('notes.color')}>
          <div className="wl-color-row">
            {GROUP_COLORS.map((c) => (
              <button
                type="button"
                key={c}
                className={`wl-color-dot ${color === c ? 'is-active' : ''}`}
                style={{ background: c }}
                onClick={() => setColor(c)}
                aria-label={c}
                aria-pressed={color === c}
              />
            ))}
          </div>
        </ModalField>
        {!group && (
          <ModalField
            label={t('worklinks.bulkLabel')}
            helpText={urls.length > 0 ? t('worklinks.bulkFound', { count: urls.length }) : t('worklinks.bulkHelp')}
          >
            <ModalTextarea rows={4} value={bulk} onChange={(e) => setBulk(e.target.value)} placeholder={'github.com\nfigma.com\nhttps://notion.so'} />
          </ModalField>
        )}
      </div>
    </UnifiedModal>
  )
}
