// Kanban card order: a dropped card gets a position between its new neighbours, so one
// move is one database write. The whole column is renumbered only when that is impossible
// (cards without a position yet, an order that does not match the positions, or no room
// left between two neighbours after many moves into the same gap).

export const POSITION_STEP = 1000
const MIN_GAP = 1e-6

type Positioned = { id: string; board_position?: number | null }

/**
 * New positions after `movedId` was dropped at its index in `list` (the column in its new
 * display order). Returns only the cards whose position changes.
 */
export function planKanbanPositions<T extends Positioned>(list: T[], movedId: string): Map<string, number> {
  const at = list.findIndex((t) => t.id === movedId)
  if (at < 0) return new Map()

  const others = list.filter((t) => t.id !== movedId)
  const othersInOrder = others.every(
    (t, i) => typeof t.board_position === 'number' && (i === 0 || t.board_position > (others[i - 1].board_position as number))
  )
  if (othersInOrder) {
    const prev = list[at - 1]?.board_position as number | undefined
    const next = list[at + 1]?.board_position as number | undefined
    const current = list[at].board_position
    if (typeof current === 'number' && (prev === undefined || current > prev) && (next === undefined || current < next)) {
      return new Map() // already in place
    }
    let pos: number
    if (prev === undefined && next === undefined) pos = POSITION_STEP
    else if (prev === undefined) pos = (next as number) - POSITION_STEP
    else if (next === undefined) pos = prev + POSITION_STEP
    else pos = prev + (next - prev) / 2
    const fits = (prev === undefined || pos - prev > MIN_GAP) && (next === undefined || next - pos > MIN_GAP)
    if (fits) return list[at].board_position === pos ? new Map() : new Map([[movedId, pos]])
  }

  const renumbered = new Map<string, number>()
  list.forEach((t, i) => {
    const pos = (i + 1) * POSITION_STEP
    if (t.board_position !== pos) renumbered.set(t.id, pos)
  })
  return renumbered
}
