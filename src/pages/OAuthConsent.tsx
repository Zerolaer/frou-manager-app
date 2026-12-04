import React, { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import type { OAuthAuthorizationDetails } from '@supabase/supabase-js'
import { useSafeTranslation } from '@/utils/safeTranslation'
import { supabase } from '@/lib/supabaseClient'
import AuthLayout from '@/components/auth/AuthLayout'
import AuthErrorBanner from '@/components/auth/AuthErrorBanner'
import { clearPostLoginRedirect, setPostLoginRedirect } from '@/lib/postLoginRedirect'

type Phase = 'loading' | 'ready' | 'submitting' | 'redirecting' | 'error'

/**
 * Supabase OAuth 2.1 consent screen (Authentication → OAuth Server → Authorization Path = /oauth/consent).
 * External AI clients (ChatGPT, Claude) send the user here to grant access to their Frou data via MCP.
 */
export default function OAuthConsent() {
  const { t } = useSafeTranslation()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const authorizationId = params.get('authorization_id')
  const [phase, setPhase] = useState<Phase>('loading')
  const [details, setDetails] = useState<OAuthAuthorizationDetails | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      if (!authorizationId) {
        setError(t('oauthConsent.missingId'))
        setPhase('error')
        return
      }
      const { data: userData } = await supabase.auth.getUser()
      if (cancelled) return
      if (!userData.user) {
        setPostLoginRedirect(`/oauth/consent?authorization_id=${encodeURIComponent(authorizationId)}`)
        navigate('/login', { replace: true })
        return
      }
      clearPostLoginRedirect()

      const { data, error: detailsError } = await supabase.auth.oauth.getAuthorizationDetails(authorizationId)
      if (cancelled) return
      if (detailsError || !data) {
        setError(detailsError?.message || t('oauthConsent.loadFailed'))
        setPhase('error')
        return
      }
      // Already approved earlier: Auth hands back the client redirect straight away.
      if (data.redirect_url) {
        setPhase('redirecting')
        window.location.assign(data.redirect_url)
        return
      }
      setDetails(data)
      setPhase('ready')
    })()
    return () => {
      cancelled = true
    }
  }, [authorizationId, navigate, t])

  async function decide(approve: boolean) {
    if (!authorizationId) return
    setPhase('submitting')
    setError(null)
    const api = supabase.auth.oauth
    const { data, error: decideError } = approve
      ? await api.approveAuthorization(authorizationId, { skipBrowserRedirect: true })
      : await api.denyAuthorization(authorizationId, { skipBrowserRedirect: true })
    if (decideError || !data?.redirect_url) {
      setError(decideError?.message || t('oauthConsent.decisionFailed'))
      setPhase('ready')
      return
    }
    setPhase('redirecting')
    window.location.assign(data.redirect_url)
  }

  const clientName = details?.client?.name || t('oauthConsent.unknownApp')

  return (
    <AuthLayout>
      {phase === 'loading' && <p className="text-sm text-gray-600">{t('common.loading')}</p>}

      {phase === 'redirecting' && <p className="text-sm text-gray-600">{t('oauthConsent.redirecting')}</p>}

      {phase === 'error' && <AuthErrorBanner message={error ?? t('oauthConsent.loadFailed')} />}

      {(phase === 'ready' || phase === 'submitting') && details && (
        <div>
          <div className="mb-5 sm:mb-6 flex items-center gap-3">
            {details.client.logo_uri && (
              <img
                src={details.client.logo_uri}
                alt=""
                className="w-10 h-10 rounded-lg object-contain border border-gray-200"
                referrerPolicy="no-referrer"
              />
            )}
            <h1 className="text-lg sm:text-xl md:text-2xl text-gray-900 leading-tight font-semibold">
              {t('oauthConsent.title', { app: clientName })}
            </h1>
          </div>

          {details.client.uri && (
            <p className="text-xs text-gray-500 mb-4 break-all">{details.client.uri}</p>
          )}

          <p className="text-sm text-gray-700 mb-3">
            {t('oauthConsent.account')} <span className="font-medium">{details.user.email}</span>
          </p>

          <p className="text-sm text-gray-700 mb-2">{t('oauthConsent.willBeAbleTo', { app: clientName })}</p>
          <ul className="list-disc pl-5 text-sm text-gray-700 space-y-1 mb-4">
            <li>{t('oauthConsent.permRead')}</li>
            <li>{t('oauthConsent.permWrite')}</li>
          </ul>
          <p className="text-xs text-gray-500 mb-6">{t('oauthConsent.revokeHint')}</p>

          {error && <AuthErrorBanner message={error} />}

          <div className="flex flex-col-reverse xs:flex-row gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => decide(false)}
              disabled={phase === 'submitting'}
              className="flex-1 border border-gray-300 text-gray-900 hover:bg-gray-50 px-4 py-3 rounded-xl font-medium text-sm transition-colors disabled:opacity-60 min-h-[44px]"
            >
              {t('oauthConsent.deny')}
            </button>
            <button
              type="button"
              onClick={() => decide(true)}
              disabled={phase === 'submitting'}
              aria-busy={phase === 'submitting'}
              className="flex-1 bg-black text-white hover:bg-gray-800 px-4 py-3 rounded-xl font-medium text-sm transition-colors disabled:opacity-60 min-h-[44px]"
            >
              {phase === 'submitting' ? t('common.loading') : t('oauthConsent.approve')}
            </button>
          </div>
        </div>
      )}
    </AuthLayout>
  )
}
