// Native frovo:// auth callbacks accept only a PKCE code, never raw session tokens.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const auth = vi.hoisted(() => ({
  exchangeCodeForSession: vi.fn(async () => ({ data: {}, error: null })),
  setSession: vi.fn(async () => ({ data: {}, error: null })),
}))
vi.mock('@/lib/supabaseClient', () => ({ supabase: { auth } }))

import { completeAuthFromDeepLink, isPasswordRecovery, clearPasswordRecovery } from '@/lib/authFlow'

beforeEach(() => {
  auth.exchangeCodeForSession.mockClear()
  auth.setSession.mockClear()
  clearPasswordRecovery()
  window.location.hash = ''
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
