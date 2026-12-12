import React, { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useSafeTranslation } from '@/utils/safeTranslation'
import { supabase } from '@/lib/supabaseClient'
import AuthLayout from '@/components/auth/AuthLayout'
import AuthErrorBanner from '@/components/auth/AuthErrorBanner'
import { ModalButton } from '@/components/ui/ModalSystem'
import { resolveInvite, type InviteState } from '@/features/sharing/api'
import { clearPendingInvite, getPendingInvite, savePendingInvite } from '@/lib/pendingInvite'

/** The token arrives as /invite#token=…; keep it across sign-in and drop it from the address bar. */
function takeToken(): string | null {
  const fromHash = new URLSearchParams(window.location.hash.replace(/^#/, '')).get('token')
  if (fromHash) {
    savePendingInvite(fromHash)
    window.history.replaceState(window.history.state, '', window.location.pathname)
    return fromHash
  }
  return getPendingInvite()
}

export default function InviteAccept() {
  const { t } = useSafeTranslation()
  const navigate = useNavigate()
  const [token] = useState(takeToken)
  const [state, setState] = useState<InviteState | null>(null)
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  const openProject = useCallback(
    (projectId?: string) => {
      clearPendingInvite()
      navigate(projectId ? `/tasks?project=${encodeURIComponent(projectId)}` : '/tasks', { replace: true })
    },
    [navigate]
  )

  const load = useCallback(async () => {
    setFailed(false)
    if (!token) {
      setState({ status: 'invalid' })
      return
    }
    try {
      const { data } = await supabase.auth.getSession()
      if (!data.session) {
        setState({ status: 'signin' })
        return
      }
      setEmail(data.session.user.email ?? '')
      const next = await resolveInvite(token)
      // Dead links must not keep redirecting future sign-ins here.
      if (['invalid', 'revoked', 'used', 'expired'].includes(next.status)) clearPendingInvite()
      setState(next)
    } catch {
      setFailed(true)
    }
  }, [token])

  useEffect(() => {
    void load()
  }, [load])

  async function accept() {
    if (!token) return
    setBusy(true)
    setFailed(false)
    try {
      const next = await resolveInvite(token, true)
      if (next.status === 'accepted' || next.status === 'already_member') openProject(next.project_id)
      else setState(next)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  async function switchAccount() {
    await supabase.auth.signOut({ scope: 'local' })
    await load()
  }

  function leave() {
    clearPendingInvite()
    navigate('/', { replace: true })
  }

  const status = state?.status

  return (
    <AuthLayout>
      <h1 className="text-lg sm:text-xl md:text-2xl text-gray-900 mb-3 leading-tight font-semibold">
        {t('sharing.invite.title')}
      </h1>

      {failed && <AuthErrorBanner message={t('sharing.invite.failed')} />}
      {!state && !failed && <p className="text-sm text-gray-600">{t('common.loading')}</p>}

      {state && status !== 'ok' && (
        <p className="text-sm text-gray-700 mb-5">
          {t(`sharing.invite.status.${status}`)}
          {status === 'wrong_account' && email ? ` (${email})` : ''}
        </p>
      )}

      {status === 'ok' && (
        <p className="text-sm text-gray-700 mb-5">
          <span className="font-medium">{state?.project_name}</span>
          {' — '}
          {t(`sharing.roles.${state?.role}`)}. {t(`sharing.roleHint.${state?.role}`)}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {status === 'signin' && (
          <>
            <ModalButton onClick={() => navigate('/login')}>{t('login.signIn')}</ModalButton>
            <ModalButton variant="secondary" onClick={() => navigate('/signup')}>
              {t('login.signUp')}
            </ModalButton>
          </>
        )}
        {status === 'ok' && (
          <ModalButton onClick={accept} loading={busy}>
            {t('sharing.invite.accept')}
          </ModalButton>
        )}
        {(status === 'already_member' || status === 'owner') && (
          <ModalButton onClick={() => openProject(state?.project_id)}>{t('sharing.invite.open')}</ModalButton>
        )}
        {(status === 'wrong_account' || status === 'email_unconfirmed') && (
          <ModalButton onClick={switchAccount}>{t('sharing.invite.switchAccount')}</ModalButton>
        )}
        {failed && <ModalButton onClick={() => void load()}>{t('actions.refresh')}</ModalButton>}
        {status && status !== 'already_member' && status !== 'owner' && (
          <ModalButton variant="ghost" onClick={leave}>
            {t('actions.close')}
          </ModalButton>
        )}
      </div>
    </AuthLayout>
  )
}
