import React, { useCallback, useEffect, useState } from 'react'
import { UnifiedModal, ModalButton } from '@/components/ui/ModalSystem'
import {
  ModalContent,
  ModalDivider,
  ModalField,
  ModalInput,
  ModalSelect,
} from '@/components/ui/ModalForm'
import { useSafeTranslation } from '@/utils/safeTranslation'
import { useModalConfirm } from '@/utils/modalConfirm'
import { logger } from '@/lib/monitoring'
import {
  createInviteLink,
  listProjectAccess,
  revokeInvite,
  revokeMember,
  setMemberRole,
  type ProjectInvite,
  type ProjectMember,
  type ShareRole,
} from '@/features/sharing/api'

const KNOWN_ERRORS = ['invalid_email', 'own_email', 'already_member']

/** Owner-only: invite by link, see who has access, change role, revoke. Mount while open. */
export default function ProjectShareModal({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const { t } = useSafeTranslation()
  const { confirm } = useModalConfirm()
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<ShareRole>('viewer')
  const [link, setLink] = useState('')
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [members, setMembers] = useState<ProjectMember[]>([])
  const [invites, setInvites] = useState<ProjectInvite[]>([])

  const fail = useCallback(
    (e: unknown) => {
      logger.error('Project sharing failed', e)
      const message = (e as { message?: string })?.message || ''
      const code = KNOWN_ERRORS.find((c) => message.includes(c))
      setError(t(`sharing.errors.${code ?? 'generic'}`))
    },
    [t]
  )

  const reload = useCallback(async () => {
    try {
      const next = await listProjectAccess(projectId)
      setMembers(next.members)
      setInvites(next.invites)
    } catch (e) {
      fail(e)
    }
  }, [projectId, fail])

  useEffect(() => {
    void reload()
  }, [reload])

  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (e) {
      fail(e)
    }
    await reload()
    setBusy(false)
  }

  const invite = () =>
    run(async () => {
      setLink('')
      setCopied(false)
      setLink(await createInviteLink(projectId, email.trim(), role))
    })

  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
    } catch {
      setError(t('sharing.errors.copy'))
    }
  }

  async function revoke(member: ProjectMember) {
    if (!(await confirm(`${t('sharing.revokeConfirm')}\n${member.email}`, t('sharing.revoke')))) return
    await run(() => revokeMember(projectId, member.user_id))
  }

  const roleOptions = (
    <>
      <option value="viewer">{t('sharing.roles.viewer')}</option>
      <option value="editor">{t('sharing.roles.editor')}</option>
    </>
  )

  return (
    <UnifiedModal open onClose={onClose} title={t('sharing.title')}>
      <ModalContent>
        <ModalField label={t('login.email')}>
          <ModalInput
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t('login.emailPlaceholder')}
          />
        </ModalField>
        <ModalField label={t('sharing.role')} helpText={t(`sharing.roleHint.${role}`)}>
          <ModalSelect value={role} onChange={(e) => setRole(e.target.value as ShareRole)}>
            {roleOptions}
          </ModalSelect>
        </ModalField>
        <ModalButton onClick={invite} loading={busy} disabled={!email.trim()}>
          {t('sharing.createLink')}
        </ModalButton>

        {link && (
          <ModalField label={t('sharing.link')} helpText={t('sharing.linkHint')}>
            <div className="flex items-center gap-2">
              <ModalInput readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
              <ModalButton variant="secondary" onClick={copy}>
                {copied ? t('sharing.copied') : t('common.copy')}
              </ModalButton>
            </div>
          </ModalField>
        )}

        {error && <p className="text-sm text-red-600" role="alert">{error}</p>}

        <ModalDivider />

        <div className="space-y-2">
          <div className="text-sm font-medium text-gray-700">{t('sharing.members')}</div>
          {members.length === 0 && invites.length === 0 && (
            <p className="text-sm text-gray-500">{t('sharing.noMembers')}</p>
          )}
          {members.map((m) => (
            <div key={m.user_id} className="mweb-member flex items-center gap-2">
              <span className="text-sm truncate flex-1" title={m.email}>{m.email}</span>
              <ModalSelect
                className="!w-40"
                value={m.role}
                disabled={busy}
                aria-label={`${t('sharing.role')}: ${m.email}`}
                onChange={(e) => run(() => setMemberRole(projectId, m.user_id, e.target.value as ShareRole))}
              >
                {roleOptions}
              </ModalSelect>
              <ModalButton variant="danger" disabled={busy} onClick={() => revoke(m)}>
                {t('sharing.revoke')}
              </ModalButton>
            </div>
          ))}
          {invites.map((i) => (
            <div key={i.id} className="mweb-member flex items-center gap-2">
              <span className="text-sm truncate flex-1 text-gray-500" title={i.email}>{i.email}</span>
              <span className="text-xs text-gray-500">
                {t(`sharing.roles.${i.role}`)} · {t('sharing.pending')}
              </span>
              <ModalButton variant="secondary" disabled={busy} onClick={() => run(() => revokeInvite(i.id))}>
                {t('sharing.revoke')}
              </ModalButton>
            </div>
          ))}
        </div>
      </ModalContent>
    </UnifiedModal>
  )
}
