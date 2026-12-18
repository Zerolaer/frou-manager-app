import { describe, expect, it } from 'vitest'
import { POSITION_STEP, planKanbanPositions } from '@/lib/kanbanOrder'

const col = (...positions: Array<number | null>) => positions.map((p, i) => ({ id: `t${i}`, board_position: p }))
const move = <T>(list: T[], from: number, to: number) => {
  const copy = [...list]
  const [item] = copy.splice(from, 1)
  copy.splice(to, 0, item)
  return copy
}

describe('planKanbanPositions', () => {
  it('moves one card between its neighbours with a single write', () => {
    const list = move(col(1000, 2000, 3000, 4000), 3, 1) // t3 between t0 and t1
    expect([...planKanbanPositions(list, 't3')]).toEqual([['t3', 1500]])
  })

  it('handles the top, the bottom and an empty column', () => {
    expect([...planKanbanPositions(move(col(1000, 2000, 3000), 2, 0), 't2')]).toEqual([['t2', 0]])
    expect([...planKanbanPositions(move(col(1000, 2000, 3000), 0, 2), 't0')]).toEqual([['t0', 4000]])
    expect([...planKanbanPositions(col(null), 't0')]).toEqual([['t0', POSITION_STEP]])
  })

  it('writes nothing when the card is already in place', () => {
    expect(planKanbanPositions(col(1000, 2000, 3000), 't1').size).toBe(0)
  })

  it('keeps a card arriving from another column in place when it already fits', () => {
    const list = [{ id: 'a', board_position: 1000 }, { id: 'new', board_position: 1500 }, { id: 'b', board_position: 2000 }]
    expect(planKanbanPositions(list, 'new').size).toBe(0)
    const misplaced = [{ id: 'a', board_position: 1000 }, { id: 'new', board_position: 9000 }, { id: 'b', board_position: 2000 }]
    expect([...planKanbanPositions(misplaced, 'new')]).toEqual([['new', 1500]])
  })

  it('renumbers the column when cards have no position yet', () => {
    const list = move(col(null, null, 3000), 2, 0)
    expect(Object.fromEntries(planKanbanPositions(list, 't2'))).toEqual({ t2: 1000, t0: 2000, t1: 3000 })
  })

  it('renumbers once repeated moves leave no room between two cards', () => {
    let list = col(1000, 2000, 3000)
    let writes = 0
    for (let i = 0; i < 80; i++) {
      list = move(list, 2, 1) // keep dropping the last card into the first gap
      const plan = planKanbanPositions(list, list[1].id)
      writes += plan.size
      list = list.map((t) => ({ ...t, board_position: plan.get(t.id) ?? t.board_position }))
      const positions = list.map((t) => t.board_position as number)
      expect([...positions].sort((a, b) => a - b)).toEqual(positions) // order always matches
    }
    expect(writes).toBeLessThan(80 * 2) // mostly single writes, an occasional renumber
  })
})
