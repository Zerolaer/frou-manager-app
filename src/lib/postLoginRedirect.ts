// Where to go after sign-in when login was started from a page that needs it (e.g. OAuth consent).
// Kept in sessionStorage so it survives the Google/Apple OAuth round-trip through /login.
import { getPendingInvite } from '@/lib/pendingInvite'

const KEY = 'frou.postLoginRedirect'
const ALLOWED_PREFIXES = ['/oauth/consent']

export function setPostLoginRedirect(path: string): void {
  try {
    sessionStorage.setItem(KEY, path)
  } catch {
    /* storage unavailable: user lands on home after login */
  }
}

/** Saved in-app path, only if it is one we allow (never an external URL). */
export function getPostLoginRedirect(fallback = '/'): string {
  try {
    const path = sessionStorage.getItem(KEY)
    if (path && path.startsWith('/') && !path.startsWith('//') && ALLOWED_PREFIXES.some((p) => path.startsWith(p))) {
      return path
    }
  } catch {
    /* ignore */
  }
  // A project invite opened before signing in: go back to accept it.
  if (getPendingInvite()) return '/invite'
  return fallback
}

export function clearPostLoginRedirect(): void {
  try {
    sessionStorage.removeItem(KEY)
  } catch {
    /* ignore */
  }
}
