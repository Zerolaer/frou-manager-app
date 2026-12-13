import { useEffect, useSyncExternalStore } from 'react'
import { useMobileDetection } from '@/hooks/useMobileDetection'
import { isNativeApp } from '@/platform/nativeApp'

/** Phone-sized browser. The Capacitor shell keeps its own, unchanged mobile UI. */
export function useMobileWeb(): boolean {
  const { isMobile } = useMobileDetection()
  return isMobile && !isNativeApp()
}

export type MwebTheme = 'system' | 'light' | 'dark'

const THEME_KEY = 'frovo_mobile_theme'
const listeners = new Set<() => void>()

function readTheme(): MwebTheme {
  const raw = localStorage.getItem(THEME_KEY)
  return raw === 'light' || raw === 'dark' ? raw : 'system'
}

export function setMwebTheme(next: MwebTheme) {
  localStorage.setItem(THEME_KEY, next)
  listeners.forEach((l) => l())
}

export function useMwebTheme(): MwebTheme {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    readTheme,
    () => 'system' as const
  )
}

/**
 * Marks <html> while the mobile web UI is active. Every rule in mweb.css hangs off
 * these attributes, including rules for portals mounted on <body>.
 */
export function useMwebRoot(active: boolean) {
  const theme = useMwebTheme()

  useEffect(() => {
    if (!active) return
    const root = document.documentElement
    root.classList.add('mweb')

    // iOS keeps the layout viewport when the keyboard opens; size sheets from the visual one.
    const viewport = window.visualViewport
    const sync = () => {
      root.style.setProperty('--mweb-vh', `${Math.round(viewport?.height ?? window.innerHeight)}px`)
      root.style.setProperty('--mweb-vtop', `${Math.round(viewport?.offsetTop ?? 0)}px`)
    }
    sync()
    viewport?.addEventListener('resize', sync)
    viewport?.addEventListener('scroll', sync)
    window.addEventListener('resize', sync)
    return () => {
      viewport?.removeEventListener('resize', sync)
      viewport?.removeEventListener('scroll', sync)
      window.removeEventListener('resize', sync)
      root.classList.remove('mweb')
      root.style.removeProperty('--mweb-vh')
      root.style.removeProperty('--mweb-vtop')
    }
  }, [active])

  useEffect(() => {
    if (!active) return
    const root = document.documentElement
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && media.matches)
      root.classList.toggle('mweb-dark', dark)
    }
    apply()
    media.addEventListener('change', apply)
    return () => {
      media.removeEventListener('change', apply)
      root.classList.remove('mweb-dark')
    }
  }, [active, theme])
}
