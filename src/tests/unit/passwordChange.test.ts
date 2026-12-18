import { beforeEach, describe, expect, it, vi } from 'vitest'

const auth = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  updateUser: vi.fn(),
  reauthenticate: vi.fn(),
}))
vi.mock('@/lib/supabaseClient', () => ({ supabase: { auth } }))

import { changePassword, hasPasswordLogin } from '@/lib/passwordChange'

beforeEach(() => {
  auth.signInWithPassword.mockReset().mockResolvedValue({ data: {}, error: null })
  auth.updateUser.mockReset().mockResolvedValue({ data: {}, error: null })
})

describe('changePassword', () => {
  it('does not change the password when the current one is wrong', async () => {
    auth.signInWithPassword.mockResolvedValue({ data: {}, error: { message: 'Invalid login credentials' } })
    const res = await changePassword({ email: 'a@example.test', newPassword: 'new-password-1', proof: { currentPassword: 'nope' } })
    expect(res).toEqual({ ok: false, reason: 'wrong_current' })
    expect(auth.updateUser).not.toHaveBeenCalled()
  })

  it('verifies the current password, then updates', async () => {
    const res = await changePassword({ email: 'a@example.test', newPassword: 'new-password-1', proof: { currentPassword: 'old' } })
    expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: 'a@example.test', password: 'old' })
    expect(auth.updateUser).toHaveBeenCalledWith({ password: 'new-password-1' })
    expect(res).toEqual({ ok: true })
  })

  it('passes the emailed code as the reauthentication nonce', async () => {
    const res = await changePassword({ email: 'a@example.test', newPassword: 'new-password-1', proof: { emailCode: ' 123456 ' } })
    expect(auth.signInWithPassword).not.toHaveBeenCalled()
    expect(auth.updateUser).toHaveBeenCalledWith({ password: 'new-password-1', nonce: '123456' })
    expect(res).toEqual({ ok: true })
  })

  it('reports a rejected code', async () => {
    auth.updateUser.mockResolvedValue({ data: {}, error: { message: 'Invalid nonce', code: 'reauthentication_not_valid' } })
    const res = await changePassword({ email: 'a@example.test', newPassword: 'new-password-1', proof: { emailCode: '1' } })
    expect(res).toEqual({ ok: false, reason: 'wrong_code' })
  })
})

describe('hasPasswordLogin', () => {
  it('is true only for accounts with an email identity', () => {
    expect(hasPasswordLogin({ identities: [{ provider: 'email' }] } as never)).toBe(true)
    expect(hasPasswordLogin({ identities: [{ provider: 'google' }] } as never)).toBe(false)
    expect(hasPasswordLogin(null)).toBe(false)
  })
})
