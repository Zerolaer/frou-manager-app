/**
 * After a deploy, a tab still running the old build asks for lazy chunks that no longer exist.
 * Reload once to pick up the new build; if that doesn't help (the chunk is really broken, or the
 * network is down), don't loop: the route error boundary shows a message instead.
 */
const STORAGE_KEY = 'frovo.staleChunkReloadAt'
/** Another reload is allowed after this long, e.g. for the next deploy in the same tab. */
export const STALE_CHUNK_RELOAD_COOLDOWN_MS = 5 * 60 * 1000

const CHUNK_ERROR_PATTERNS = [
  /Failed to fetch dynamically imported module/i,
  /error loading dynamically imported module/i,
  /Importing a module script failed/i,
  /Unable to preload CSS/i,
  /Loading (CSS )?chunk [\w-]+ failed/i,
]

export function isChunkLoadError(error: unknown): boolean {
  if (!error) return false
  const name = (error as { name?: string }).name ?? ''
  const message = (error as { message?: string }).message ?? String(error)
  if (name === 'ChunkLoadError') return true
  return CHUNK_ERROR_PATTERNS.some((re) => re.test(message))
}

/** Pure decision: may we reload now, given when we last reloaded for this reason? */
export function shouldReloadForStaleChunk(lastReloadAt: number | null, now: number): boolean {
  if (lastReloadAt === null || !Number.isFinite(lastReloadAt)) return true
  return now - lastReloadAt > STALE_CHUNK_RELOAD_COOLDOWN_MS
}

function readLastReload(): number | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    return raw ? Number(raw) : null
  } catch {
    return null
  }
}

/**
 * Reloads the page if the guard allows it and returns true; returns false (and does nothing)
 * when we already reloaded recently or sessionStorage is unavailable.
 */
export function tryReloadForStaleChunk(): boolean {
  const now = Date.now()
  if (!shouldReloadForStaleChunk(readLastReload(), now)) return false
  try {
    sessionStorage.setItem(STORAGE_KEY, String(now))
  } catch {
    // Without the guard a reload could loop forever: don't reload
    return false
  }
  window.location.reload()
  return true
}

/** Vite fires `vite:preloadError` when a lazy chunk (or its CSS) fails to load. */
export function installStaleChunkReload(): void {
  window.addEventListener('vite:preloadError', (event) => {
    if (tryReloadForStaleChunk()) event.preventDefault()
  })
}
