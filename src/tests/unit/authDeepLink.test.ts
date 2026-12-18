// Native frovo:// auth callbacks accept only a PKCE code, never raw session tokens.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const auth = vi.hoisted(() => ({
  exchangeCodeForSession: vi.fn(async () => ({ data: {}, error: null })),
  setSession: vi.fn(async () => ({ data: {}, error: null })),
}))
vi.mock('@/lib/supabaseClient', () => ({ supabase: { auth } }))

import {
  clearPasswordRecovery,
  completeAuthFromDeepLink,
  consumeAuthRedirectFromUrl,
  isPasswordRecovery,
  markAuthFlowStarted,
  takeIgnoredAuthLink,
} from '@/lib/authFlow'

beforeEach(() => {
  auth.exchangeCodeForSession.mockClear()
  auth.setSession.mockClear()
  clearPasswordRecovery()
  window.localStorage.clear()
  window.sessionStorage.clear()
  window.history.replaceState(null, '', '/login')
})

describe('completeAuthFromDeepLink', () => {
  it('ignores access and refresh tokens in the link', async () => {
    const res = await completeAuthFromDeepLink('frovo://login#access_token=attacker&refresh_token=attacker')
    expect(auth.setSession).not.toHaveBeenCalled()
    expect(auth.exchangeCodeForSession).not.toHaveBeenCalled()
    expect(res).toEqual({ navigateTo: '/login', error: null })
  })

  it('exchanges a PKCE code and opens the app', async () => {
    const res = await completeAuthFromDeepLink('frovo://login?code=abc')
    expect(auth.exchangeCodeForSession).toHaveBeenCalledWith('abc')
    expect(res).toEqual({ navigateTo: '/', error: null })
    expect(isPasswordRecovery()).toBe(false)
  })

  it('routes a reset-password code to the reset page and remembers it across the reload', async () => {
    const res = await completeAuthFromDeepLink('frovo://reset-password?code=xyz')
    expect(res).toEqual({ navigateTo: '/reset-password', error: null })
    expect(isPasswordRecovery()).toBe(true)
  })

  it('ignores other schemes', async () => {
    const res = await completeAuthFromDeepLink('https://evil.example/login?code=abc')
    expect(auth.exchangeCodeForSession).not.toHaveBeenCalled()
    expect(res.navigateTo).toBe('/login')
  })
})

describe('consumeAuthRedirectFromUrl (web)', () => {
  const tokens = 'access_token=a&refresh_token=r&token_type=bearer'

  it('ignores tokens in a link this browser did not start, and strips them from the URL', async () => {
    window.history.replaceState(null, '', `/login#${tokens}`)
    await consumeAuthRedirectFromUrl()
    expect(auth.setSession).not.toHaveBeenCalled()
    expect(window.location.hash).toBe('')
    expect(takeIgnoredAuthLink()).toBe(true)
    expect(takeIgnoredAuthLink()).toBe(false)
  })

  it('applies tokens when this browser started the sign-in, once', async () => {
    markAuthFlowStarted()
    window.history.replaceState(null, '', `/login#${tokens}`)
    await consumeAuthRedirectFromUrl()
    expect(auth.setSession).toHaveBeenCalledWith({ access_token: 'a', refresh_token: 'r' })

    auth.setSession.mockClear()
    window.history.replaceState(null, '', `/login#${tokens}`)
    await consumeAuthRedirectFromUrl()
    expect(auth.setSession).not.toHaveBeenCalled()
  })

  it('accepts password-reset links from any device and unlocks the reset page', async () => {
    window.history.replaceState(null, '', `/reset-password#${tokens}&type=recovery`)
    await consumeAuthRedirectFromUrl()
    expect(auth.setSession).toHaveBeenCalledWith({ access_token: 'a', refresh_token: 'r' })
    expect(isPasswordRecovery()).toBe(true)
    expect(window.location.hash).toBe('')
  })

  it('leaves other hashes alone (project invite tokens)', async () => {
    window.history.replaceState(null, '', '/invite#token=abc')
    await consumeAuthRedirectFromUrl()
    expect(auth.setSession).not.toHaveBeenCalled()
    expect(window.location.hash).toBe('#token=abc')
  })
})
