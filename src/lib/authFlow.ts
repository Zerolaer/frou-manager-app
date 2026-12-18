import type { AuthError, Session } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabaseClient'
import { isNativeApp, isNativeIOS, NATIVE_APP_SCHEME, nativeAuthRedirectUrl } from '@/platform/nativeApp'

/** Access token still usable (not expired). Stale local sessions must not drive routing. */
export function isSessionFresh(session: Session | null | undefined): boolean {
  if (!session?.access_token) return false
  const expiresAt = session.expires_at
  if (typeof expiresAt !== 'number') return true
  return expiresAt * 1000 > Date.now() + 10_000
}

export type TranslateFn = (key: string, options?: Record<string, unknown>) => string

export const NATIVE_AUTH_LOGIN_REDIRECT = `${NATIVE_APP_SCHEME}://login`
export const NATIVE_AUTH_RESET_REDIRECT = `${NATIVE_APP_SCHEME}://reset-password`

/** Absolute redirect URL for Supabase auth (OAuth, email links). */
export function authRedirectUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`
  if (isNativeIOS()) {
    if (normalized === '/login') return NATIVE_AUTH_LOGIN_REDIRECT
    if (normalized === '/reset-password') return NATIVE_AUTH_RESET_REDIRECT
  }
  return nativeAuthRedirectUrl(path)
}

// --- Web: tokens in the URL are accepted only for a sign-in this browser started ---------------
// Supabase's implicit flow returns tokens in the URL hash. Any site could link to
// /#access_token=…&refresh_token=… with an attacker's tokens and silently sign the visitor into the
// attacker's account (whatever they then type would land there). So the app reads the hash itself
// (detectSessionInUrl is off) and only applies it when this browser started that flow.
// Password-reset links are the exception: they must work from another device, and they only open the
// reset page, which shows the account email.

const FLOW_MARKER_KEY = 'frovo:auth-flow-started'
const FLOW_MARKER_TTL_MS = 24 * 60 * 60 * 1000
const IGNORED_LINK_KEY = 'frovo:auth-link-ignored'

/** Call right before redirecting to Google/Apple or sending a sign-up confirmation email. */
export function markAuthFlowStarted(): void {
  try {
    window.localStorage.setItem(FLOW_MARKER_KEY, String(Date.now()))
  } catch {
    // storage unavailable: the returning link will be ignored and the user signs in by password
  }
}

function consumeAuthFlowMarker(): boolean {
  try {
    const raw = window.localStorage.getItem(FLOW_MARKER_KEY)
    window.localStorage.removeItem(FLOW_MARKER_KEY)
    const startedAt = raw ? Number(raw) : NaN
    return Number.isFinite(startedAt) && Date.now() - startedAt < FLOW_MARKER_TTL_MS
  } catch {
    return false
  }
}

/** A sign-in link was ignored because this browser did not start it (shown once on the login page). */
export function takeIgnoredAuthLink(): boolean {
  try {
    const ignored = window.sessionStorage.getItem(IGNORED_LINK_KEY) === '1'
    window.sessionStorage.removeItem(IGNORED_LINK_KEY)
    return ignored
  } catch {
    return false
  }
}

/**
 * Apply session tokens from the URL hash (web only). Run once at startup, before the router renders.
 * Always strips the tokens from the address bar and history.
 */
export async function consumeAuthRedirectFromUrl(): Promise<void> {
  if (typeof window === 'undefined' || isNativeApp()) return
  const raw = window.location.hash.replace(/^#/, '')
  if (!raw) return
  const params = new URLSearchParams(raw)
  const accessToken = params.get('access_token')
  const refreshToken = params.get('refresh_token')
  if (!accessToken || !refreshToken) return

  const type = params.get('type')
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
  const startedHere = consumeAuthFlowMarker()

  if (type === 'recovery') {
    const { error } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken })
    // Reset emails redirect to /reset-password (authRedirectUrl), which reads this marker.
    if (!error) markPasswordRecovery()
    return
  }

  if (!startedHere) {
    try {
      window.sessionStorage.setItem(IGNORED_LINK_KEY, '1')
    } catch {
      // ignore
    }
    return
  }

  await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken })
}

export async function signInWithGoogle(): Promise<{ error: AuthError | null }> {
  markAuthFlowStarted()
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: authRedirectUrl('/login'),
    },
  })
  return { error }
}

export async function signInWithApple(): Promise<{ error: AuthError | null }> {
  markAuthFlowStarted()
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'apple',
    options: {
      redirectTo: authRedirectUrl('/login'),
    },
  })
  return { error }
}

function parseNativeAuthUrl(url: string): URL | null {
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== `${NATIVE_APP_SCHEME}:`) return null
    return parsed
  } catch {
    return null
  }
}

function authParamsFromUrl(parsed: URL): URLSearchParams {
  const hash = parsed.hash.replace(/^#/, '')
  const params = new URLSearchParams(parsed.search)
  if (hash) {
    const hashParams = new URLSearchParams(hash)
    hashParams.forEach((value, key) => {
      if (!params.has(key)) params.set(key, value)
    })
  }
  return params
}

function routeFromNativeAuthUrl(parsed: URL): '/login' | '/reset-password' {
  const segment = parsed.host || parsed.pathname.replace(/^\//, '') || 'login'
  return segment === 'reset-password' ? '/reset-password' : '/login'
}

const RECOVERY_MARKER_KEY = 'frovo:password-recovery'

/**
 * Handle frovo:// OAuth / email callbacks on native apps.
 * Only a PKCE `code` is accepted: it is worthless without the code verifier this app
 * stored when it started the flow. Raw `access_token` / `refresh_token` in the link are
 * ignored, otherwise any website or app could sign the user into someone else's account.
 * Returns the in-app path to navigate to.
 */
export async function completeAuthFromDeepLink(url: string): Promise<{
  navigateTo: string
  error: AuthError | null
}> {
  const parsed = parseNativeAuthUrl(url)
  if (!parsed) {
    return { navigateTo: '/login', error: null }
  }

  const route = routeFromNativeAuthUrl(parsed)
  const code = authParamsFromUrl(parsed).get('code')
  if (!code) return { navigateTo: route, error: null }

  const { error } = await supabase.auth.exchangeCodeForSession(code)
  if (error) return { navigateTo: route, error }
  // Password-reset emails redirect to frovo://reset-password (authRedirectUrl).
  if (route === '/reset-password') {
    markPasswordRecovery()
    return { navigateTo: '/reset-password', error: null }
  }
  return { navigateTo: '/', error: null }
}

/** Remember (for this tab) that the current session came from a password-reset link. */
function markPasswordRecovery(): void {
  try {
    window.sessionStorage.setItem(RECOVERY_MARKER_KEY, '1')
  } catch {
    // storage unavailable: the reset page falls back to the URL hash
  }
}

export function clearPasswordRecovery(): void {
  try {
    window.sessionStorage.removeItem(RECOVERY_MARKER_KEY)
  } catch {
    // ignore
  }
}

/** Session was opened from a password-reset link (implicit hash or native PKCE deep link). */
export function isPasswordRecovery(): boolean {
  if (isRecoveryHash()) return true
  try {
    return window.sessionStorage.getItem(RECOVERY_MARKER_KEY) === '1'
  } catch {
    return false
  }
}

export function isRecoveryHash(): boolean {
  const hash = window.location.hash.replace(/^#/, '')
  if (!hash) return false
  const params = new URLSearchParams(hash)
  return params.get('type') === 'recovery'
}

/** Map Supabase auth errors to i18n-friendly messages. */
export function mapAuthError(error: AuthError | null, t: TranslateFn): string | null {
  if (!error) return null
  const msg = error.message ?? ''

  if (msg.includes('Invalid login credentials')) {
    return t('login.invalidCredentials')
  }
  if (msg.includes('Email not confirmed')) {
    return t('login.emailNotConfirmed')
  }
  if (msg.includes('User already registered')) {
    return t('auth.signUpAlreadyRegistered')
  }
  if (msg.includes('Password should be at least')) {
    return t('auth.passwordTooShort')
  }
  if (msg.includes('Unable to validate email address')) {
    return t('errors.invalidEmail')
  }
  if (
    msg.includes('upgrade required') ||
    msg.includes('Upgrade Required') ||
    error.status === 426
  ) {
    return t('login.projectUpgradeRequired')
  }
  if (
    msg.includes('fetch') ||
    msg.includes('Failed to fetch') ||
    msg.includes('NetworkError')
  ) {
    return t('errors.networkError')
  }

  return msg || t('errors.unknownError')
}

export function mapAuthException(err: unknown, t: TranslateFn): string {
  const anyErr = err as { message?: string; name?: string }
  if (
    anyErr?.message?.includes('fetch') ||
    anyErr?.message?.includes('Failed to fetch') ||
    anyErr?.name === 'TypeError'
  ) {
    return t('errors.networkError')
  }
  return anyErr?.message || t('errors.networkError')
}
