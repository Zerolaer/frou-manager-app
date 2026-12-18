import { useEffect, useRef } from 'react'

/**
 * Calls `onHide` when the page is about to go away or into the background (tab closed,
 * reloaded, app switched on mobile). That is the last moment to start saving pending edits;
 * `visibilitychange` fires earlier and more reliably than `pagehide` on mobile.
 */
export function usePageHide(onHide: () => void, enabled = true): void {
  const ref = useRef(onHide)
  ref.current = onHide

  useEffect(() => {
    if (!enabled) return
    const handlePageHide = () => ref.current()
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') ref.current()
    }
    window.addEventListener('pagehide', handlePageHide)
    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      window.removeEventListener('pagehide', handlePageHide)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [enabled])
}
