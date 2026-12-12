// Invite token waiting for sign-in / sign-up. localStorage (not sessionStorage) so it
// survives the "confirm your email" link opening in a new tab.
const KEY = 'frou.pendingInvite'
const TTL_MS = 24 * 60 * 60 * 1000

export function savePendingInvite(token: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ token, savedAt: Date.now() }))
  } catch {
    /* storage unavailable: the user reopens the link after signing in */
  }
}

export function getPendingInvite(): string | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const { token, savedAt } = JSON.parse(raw)
    if (typeof token === 'string' && Date.now() - savedAt < TTL_MS) return token
    localStorage.removeItem(KEY)
  } catch {
    /* ignore */
  }
  return null
}

export function clearPendingInvite(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* ignore */
  }
}
