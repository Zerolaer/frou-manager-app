import { useCallback, useEffect, useRef } from 'react'
import type React from 'react'

type Viewport = { tx: number; ty: number; scale: number }

type Args = {
  enabled: boolean
  viewportRef: React.RefObject<HTMLDivElement>
  viewportStateRef: React.MutableRefObject<Viewport>
  setViewport: (next: Viewport) => void
  /** Drop any one-finger drag, pan or draft when the second finger lands. */
  cancelGestures: () => void
  min: number
  max: number
}

/** Two-finger zoom and pan for the canvas; one-finger gestures stay with the board. */
export function useCanvasPinch({ enabled, viewportRef, viewportStateRef, setViewport, cancelGestures, min, max }: Args) {
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<{ distance: number; x: number; y: number; start: Viewport } | null>(null)

  const measure = useCallback(() => {
    const [a, b] = [...pointers.current.values()]
    const rect = viewportRef.current!.getBoundingClientRect()
    return {
      distance: Math.hypot(a.x - b.x, a.y - b.y) || 1,
      x: (a.x + b.x) / 2 - rect.left,
      y: (a.y + b.y) / 2 - rect.top,
    }
  }, [viewportRef])

  const release = useCallback((id: number) => {
    pointers.current.delete(id)
    if (pointers.current.size < 2) pinch.current = null
  }, [])

  // A finger lifted outside the board must not be remembered as still down.
  useEffect(() => {
    if (!enabled) return
    const onEnd = (event: PointerEvent) => release(event.pointerId)
    window.addEventListener('pointerup', onEnd)
    window.addEventListener('pointercancel', onEnd)
    return () => {
      window.removeEventListener('pointerup', onEnd)
      window.removeEventListener('pointercancel', onEnd)
    }
  }, [enabled, release])

  if (!enabled) return {}

  return {
    onPointerDownCapture: (e: React.PointerEvent) => {
      if (e.pointerType !== 'touch') return
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (pointers.current.size !== 2) return
      e.stopPropagation()
      cancelGestures()
      pinch.current = { ...measure(), start: viewportStateRef.current }
    },
    onPointerMoveCapture: (e: React.PointerEvent) => {
      if (!pointers.current.has(e.pointerId)) return
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      const p = pinch.current
      if (!p || pointers.current.size < 2) return
      e.stopPropagation()
      const now = measure()
      const scale = Math.min(max, Math.max(min, p.start.scale * (now.distance / p.distance)))
      const worldX = (p.x - p.start.tx) / p.start.scale
      const worldY = (p.y - p.start.ty) / p.start.scale
      setViewport({ scale, tx: now.x - worldX * scale, ty: now.y - worldY * scale })
    },
  }
}
