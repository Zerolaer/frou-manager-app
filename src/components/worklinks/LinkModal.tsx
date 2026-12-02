import { useEffect, useState } from 'react'
import { useSafeTranslation } from '@/utils/safeTranslation'
import { UnifiedModal, useModalActions } from '@/components/ui/ModalSystem'
import { ModalField, ModalInput, ModalSelect } from '@/components/ui/ModalForm'
import type { Worklink, WorklinkGroup } from '@/features/worklinks/types'
import { getFaviconUrl, normalizeUrl } from '@/features/worklinks/utils'

type Props = {
  open: boolean
  link: Worklink | null
  groups: WorklinkGroup[]
  defaultGroupId: string | null
  onClose: () => void
  onSave: (draft: { title: string; url: string; group_id: string | null }, id?: string) => Promise<void>
}

export default function LinkModal({ open, link, groups, defaultGroupId, onClose, onSave }: Props) {
  const { t } = useSafeTranslation()
  const { createSimpleFooter } = useModalActions()
  const [url, setUrl] = useState('')
  const [title, setTitle] = useState('')
  const [groupId, setGroupId] = useState('')
  const [touched, setTouched] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setUrl(link?.url ?? '')
    setTitle(link?.title ?? '')
    setGroupId(link?.group_id ?? defaultGroupId ?? '')
    setTouched(false)
    setSaving(false)
  }, [open, link, defaultGroupId])

  const normalized = normalizeUrl(url)
  const invalid = touched && !normalized

  async function submit() {
    setTouched(true)
    if (!normalized || saving) return
    setSaving(true)
    try {
      await onSave({ title: title.trim(), url: normalized, group_id: groupId || null }, link?.id)
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <UnifiedModal
      open={open}
      onClose={onClose}
      title={link ? t('worklinks.editLink') : t('worklinks.newLink')}
      footer={createSimpleFooter(
        { label: link ? t('actions.save') : t('actions.create'), onClick: submit, loading: saving, disabled: !url.trim() },
        { label: t('actions.cancel'), onClick: onClose },
      )}
    >
      <div className="space-y-4" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void submit() } }}>
        <ModalField label={t('worklinks.url')} required error={invalid ? t('worklinks.invalidUrl') : undefined}>
          <div className="wl-url-field">
            {normalized && <img className="wl-url-favicon" src={getFaviconUrl(normalized, 32)} alt="" />}
            <ModalInput
              autoFocus
              value={url}
              error={invalid}
              onChange={(e) => setUrl(e.target.value)}
              onBlur={() => url.trim() && setTouched(true)}
              placeholder="https://example.com"
              inputMode="url"
            />
          </div>
        </ModalField>
        <ModalField label={t('worklinks.linkTitle')}>
          <ModalInput value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t('worklinks.linkTitlePlaceholder')} />
        </ModalField>
        <ModalField label={t('worklinks.group')}>
          <ModalSelect value={groupId} onChange={(e) => setGroupId(e.target.value)}>
            <option value="">{t('worklinks.noGroup')}</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>{g.name}</option>
            ))}
          </ModalSelect>
        </ModalField>
      </div>
    </UnifiedModal>
  )
}
