import type { User } from '@supabase/supabase-js'
import { supabase } from '@/lib/supabaseClient'

/**
 * Changing the password requires proof beyond the session itself, so a stolen session cannot lock
 * the owner out: either the current password, or a one-time code Supabase emails to the account
 * (auth.reauthenticate), which also works for accounts created with Google or Apple.
 */

/** True when the account signed up with email + password (Google/Apple-only accounts have none). */
export function hasPasswordLogin(user: Pick<User, 'identities'> | null | undefined): boolean {
  return !!user?.identities?.some((identity) => identity.provider === 'email')
}

export type PasswordProof = { currentPassword: string } | { emailCode: string }

export type ChangePasswordResult = { ok: true } | { ok: false; reason: 'wrong_current' | 'wrong_code' | 'failed'; message?: string }

/** Email a one-time code that authorises a password change (Supabase reauthentication nonce). */
export async function sendPasswordChangeCode(): Promise<{ error: string | null }> {
  const { error } = await supabase.auth.reauthenticate()
  return { error: error?.message ?? null }
}

export async function changePassword(opts: {
  email: string
  newPassword: string
  proof: PasswordProof
}): Promise<ChangePasswordResult> {
  if ('currentPassword' in opts.proof) {
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: opts.email,
      password: opts.proof.currentPassword,
    })
    if (signInError) return { ok: false, reason: 'wrong_current' }
    const { error } = await supabase.auth.updateUser({ password: opts.newPassword })
    return error ? { ok: false, reason: 'failed', message: error.message } : { ok: true }
  }

  const { error } = await supabase.auth.updateUser({ password: opts.newPassword, nonce: opts.proof.emailCode.trim() })
  if (!error) return { ok: true }
  const code = (error as { code?: string }).code ?? ''
  if (/nonce|reauthentication/i.test(code) || /nonce|reauthentication/i.test(error.message)) {
    return { ok: false, reason: 'wrong_code' }
  }
  return { ok: false, reason: 'failed', message: error.message }
}
