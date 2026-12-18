import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fetchAllPages } from '@/lib/supabasePaging'
import { createDebouncedTask } from '@/lib/debouncedTask'
import { buildFinanceCategoryRows } from '@/features/finance/yearData'
import { boardContentSignature, nextPersistRetryDelay, CANVAS_PERSIST_MAX_RETRIES, readStoredViewport, writeStoredViewport } from '@/features/canvas/persistence'
import { isChunkLoadError, shouldReloadForStaleChunk, STALE_CHUNK_RELOAD_COOLDOWN_MS } from '@/lib/staleChunkReload'
import { hasFullContent } from '@/features/notes/types'
import { dismissNotice, getNotices, notifyError } from '@/lib/notify'

describe('fetchAllPages', () => {
  const rows = Array.from({ length: 2500 }, (_, i) => i)
  const pager = (data: number[]) =>
    vi.fn(async (from: number, to: number) => ({ data: data.slice(from, to + 1), error: null }))

  it('reads every page until a short one', async () => {
    const fetchPage = pager(rows)
    const all = await fetchAllPages(fetchPage, 1000)
    expect(all).toHaveLength(2500)
    expect(all[2499]).toBe(2499)
    expect(fetchPage.mock.calls).toEqual([[0, 999], [1000, 1999], [2000, 2999]])
  })

  it('makes one extra request when the total is an exact multiple of the page size', async () => {
    const fetchPage = pager(rows.slice(0, 2000))
    const all = await fetchAllPages(fetchPage, 1000)
    expect(all).toHaveLength(2000)
    expect(fetchPage).toHaveBeenCalledTimes(3)
  })

  it('throws the first page error instead of returning partial data', async () => {
    const err = { message: 'boom' }
    const fetchPage = vi.fn(async (from: number) =>
      from === 0 ? { data: [1, 2], error: null } : { data: null, error: err }
    )
    await expect(fetchAllPages(fetchPage, 2)).rejects.toBe(err)
  })

  it('treats null data as an empty last page', async () => {
    const all = await fetchAllPages(async () => ({ data: null, error: null }), 10)
    expect(all).toEqual([])
  })
})

describe('buildFinanceCategoryRows', () => {
  const cats = [
    { id: 'inc', name: 'Salary', type: 'income', parent_id: null },
    { id: 'exp', name: 'Food', type: 'expense', parent_id: null },
  ]
  const toEUR = (amount: number, currency: string) => (currency === 'USD' ? amount * 0.5 : amount)

  it('sums included entries per month in EUR and flags categories with any entries', () => {
    const { income, expense } = buildFinanceCategoryRows(
      cats,
      [
        { category_id: 'inc', month: 1, amount: 100, currency: 'EUR', included: true },
        { category_id: 'inc', month: 1, amount: '50', currency: 'USD', included: true },
        { category_id: 'inc', month: 12, amount: 7, currency: null, included: true },
        { category_id: 'exp', month: 3, amount: 999, currency: 'EUR', included: false },
      ],
      toEUR
    )
    expect(income[0].values[0]).toBe(125)
    expect(income[0].values[11]).toBe(7)
    expect(income[0].hasDirectEntries).toBe(true)
    // Excluded entries don't count but still mark the category as having data
    expect(expense[0].values.every((v) => v === 0)).toBe(true)
    expect(expense[0].hasDirectEntries).toBe(true)
  })

  it('counts more than 1000 entries (no silent truncation in the math)', () => {
    const entries = Array.from({ length: 1500 }, () => ({
      category_id: 'exp', month: 6, amount: 1, currency: 'EUR', included: true,
    }))
    const { expense } = buildFinanceCategoryRows(cats, entries, toEUR)
    expect(expense[0].values[5]).toBe(1500)
  })
})

describe('createDebouncedTask', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('flush runs a waiting save right away instead of dropping it', async () => {
    const saved: string[] = []
    let value = 'a'
    const task = createDebouncedTask(() => {
      const v = value
      return async () => { saved.push(v) }
    }, 1000)
    task.schedule()
    value = 'b'
    expect(task.isPending()).toBe(true)
    await task.flush()
    expect(saved).toEqual(['b'])
    expect(task.isPending()).toBe(false)
    vi.advanceTimersByTime(2000)
    expect(saved).toEqual(['b'])
  })

  it('skips the save when capture returns nothing', async () => {
    const job = vi.fn(async () => {})
    let dirty = false
    const task = createDebouncedTask(() => (dirty ? job : null), 100)
    await task.flush()
    expect(job).not.toHaveBeenCalled()
    dirty = true
    await task.flush()
    expect(job).toHaveBeenCalledTimes(1)
  })

  it('runs saves one at a time, in order', async () => {
    const order: string[] = []
    let release!: () => void
    const gate = new Promise<void>((r) => { release = r })
    let n = 0
    const task = createDebouncedTask(() => {
      const id = ++n
      return async () => {
        order.push(`start${id}`)
        if (id === 1) await gate
        order.push(`end${id}`)
      }
    }, 100)
    const first = task.flush()
    const second = task.flush()
    await Promise.resolve()
    expect(order).toEqual(['start1'])
    release()
    await Promise.all([first, second])
    expect(order).toEqual(['start1', 'end1', 'start2', 'end2'])
  })

  it('flush rejects when the save fails, so the caller can keep the editor open', async () => {
    const task = createDebouncedTask(() => async () => { throw new Error('offline') }, 100)
    await expect(task.flush()).rejects.toThrow('offline')
  })

  it('a timer-fired failure does not cause an unhandled rejection', async () => {
    const task = createDebouncedTask(() => async () => { throw new Error('offline') }, 100)
    task.schedule()
    await vi.advanceTimersByTimeAsync(150)
    expect(task.isRunning()).toBe(false)
  })

  it('cancel drops a waiting save', async () => {
    const job = vi.fn(async () => {})
    const task = createDebouncedTask(() => job, 100)
    task.schedule()
    task.cancel()
    vi.advanceTimersByTime(500)
    expect(job).not.toHaveBeenCalled()
  })
})

describe('canvas persistence', () => {
  it('board signature ignores the viewport', () => {
    const base = { nodes: [{ id: 'n1' }], edges: [], sections: [] } as any
    const a = boardContentSignature({ ...base, viewport: { tx: 0, ty: 0, scale: 1 } } as any)
    const b = boardContentSignature({ ...base, viewport: { tx: 500, ty: -20, scale: 2 } } as any)
    expect(a).toBe(b)
    expect(boardContentSignature({ ...base, nodes: [{ id: 'n2' }] })).not.toBe(a)
  })

  it('retries a failed save a limited number of times with growing delays', () => {
    const delays = Array.from({ length: CANVAS_PERSIST_MAX_RETRIES }, (_, i) => nextPersistRetryDelay(i + 1))
    expect(delays.every((d) => typeof d === 'number' && d > 0)).toBe(true)
    for (let i = 1; i < delays.length; i++) expect(delays[i]!).toBeGreaterThan(delays[i - 1]!)
    expect(nextPersistRetryDelay(CANVAS_PERSIST_MAX_RETRIES + 1)).toBeNull()
    expect(nextPersistRetryDelay(0)).toBeNull()
  })

  it('stores the viewport per board and rejects junk', () => {
    writeStoredViewport('p1', { tx: 10, ty: 20, scale: 1.5 })
    expect(readStoredViewport('p1')).toEqual({ tx: 10, ty: 20, scale: 1.5 })
    expect(readStoredViewport('p2')).toBeNull()
    localStorage.setItem('frovo.canvas.viewport.p3', '{"tx":1,"ty":2,"scale":0}')
    expect(readStoredViewport('p3')).toBeNull()
    localStorage.setItem('frovo.canvas.viewport.p4', 'not json')
    expect(readStoredViewport('p4')).toBeNull()
  })
})

describe('stale chunk reload', () => {
  it('recognises lazy chunk load failures across browsers', () => {
    expect(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: https://x/assets/Finance-abc.js'))).toBe(true)
    expect(isChunkLoadError(new TypeError('error loading dynamically imported module'))).toBe(true)
    expect(isChunkLoadError(new TypeError('Importing a module script failed.'))).toBe(true)
    expect(isChunkLoadError(new Error('Unable to preload CSS for /assets/x.css'))).toBe(true)
    expect(isChunkLoadError(new Error('Cannot read properties of undefined'))).toBe(false)
    expect(isChunkLoadError(undefined)).toBe(false)
  })

  it('reloads once, then not again until the cooldown has passed', () => {
    const now = 1_000_000
    expect(shouldReloadForStaleChunk(null, now)).toBe(true)
    expect(shouldReloadForStaleChunk(now - 1000, now)).toBe(false)
    expect(shouldReloadForStaleChunk(now - STALE_CHUNK_RELOAD_COOLDOWN_MS - 1, now)).toBe(true)
    expect(shouldReloadForStaleChunk(Number.NaN, now)).toBe(true)
  })
})

describe('notes list items', () => {
  it('tells list previews from fully loaded notes', () => {
    const summary = { id: '1', user_id: 'u', title: 't', pinned: false, created_at: '', updated_at: '', content_preview: 'p' }
    expect(hasFullContent(summary)).toBe(false)
    expect(hasFullContent({ ...summary, content: '' })).toBe(true)
    expect(hasFullContent(null)).toBe(false)
  })
})

describe('notify', () => {
  it('shows an error once even if it repeats, and can be dismissed', () => {
    const id = notifyError('Could not save')
    expect(notifyError('Could not save')).toBe(id)
    expect(getNotices().filter((n) => n.message === 'Could not save')).toHaveLength(1)
    dismissNotice(id)
    expect(getNotices().find((n) => n.id === id)).toBeUndefined()
  })
})
