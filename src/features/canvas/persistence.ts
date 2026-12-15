import type { CanvasBoardState, CanvasViewport } from './types'

/**
 * What decides whether a board needs saving: cards, connections and sections. The viewport is
 * left out on purpose, so panning and zooming never rewrite board_state.
 */
export function boardContentSignature(board: Pick<CanvasBoardState, 'nodes' | 'edges' | 'sections'>): string {
  return JSON.stringify([board.nodes, board.edges, board.sections ?? []])
}

const VIEWPORT_KEY_PREFIX = 'frovo.canvas.viewport.'

function isViewport(v: unknown): v is CanvasViewport {
  const p = v as Partial<CanvasViewport> | null
  return (
    !!p &&
    Number.isFinite(p.tx) &&
    Number.isFinite(p.ty) &&
    Number.isFinite(p.scale) &&
    (p.scale as number) > 0
  )
}

/** The pan/zoom this device last used on a board, if any. */
export function readStoredViewport(projectId: string): CanvasViewport | null {
  try {
    const raw = localStorage.getItem(VIEWPORT_KEY_PREFIX + projectId)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    return isViewport(parsed) ? { tx: parsed.tx, ty: parsed.ty, scale: parsed.scale } : null
  } catch {
    return null
  }
}

export function writeStoredViewport(projectId: string, viewport: CanvasViewport): void {
  try {
    localStorage.setItem(VIEWPORT_KEY_PREFIX + projectId, JSON.stringify(viewport))
  } catch {
    // Storage full or blocked: the view just won't be restored next time
  }
}

/** Automatic retries of a failed board save before it is reported as not saved. */
export const CANVAS_PERSIST_MAX_RETRIES = 4
const CANVAS_PERSIST_BASE_DELAY_MS = 1500

/**
 * Delay before retry number `failures` (1 = after the first failure), doubling each time, or
 * null once the retries are used up: from then on only a new edit, the Retry button or the
 * browser coming back online tries again.
 */
export function nextPersistRetryDelay(failures: number): number | null {
  if (failures < 1 || failures > CANVAS_PERSIST_MAX_RETRIES) return null
  return CANVAS_PERSIST_BASE_DELAY_MS * 2 ** (failures - 1)
}
