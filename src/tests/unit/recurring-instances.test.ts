import { describe, it, expect, vi, beforeEach } from 'vitest'

const calls: { table: string; op: string; args: unknown[] }[] = []

vi.mock('@/lib/supabaseClient', () => {
  const builder = (table: string) => ({
    upsert: (...args: unknown[]) => {
      calls.push({ table, op: 'upsert', args })
      return { select: () => Promise.resolve({ data: [], error: null }) }
    },
    update: (...args: unknown[]) => {
      calls.push({ table, op: 'update', args })
      return { eq: () => Promise.resolve({ error: null }) }
    },
  })
  return { supabase: { from: (table: string) => builder(table) } }
})

import {
  insertRecurringInstances,
  rewindSeriesAfterPatternChange,
  dayBefore,
  parseLocalDate,
} from '@/lib/recurringInstances'

beforeEach(() => {
  calls.length = 0
})

describe('recurringInstances', () => {
  it('upserts instances keyed by series slot and ignores existing slots', () => {
    insertRecurringInstances([
      { date: '2026-12-01', recurring_task_id: 'r1', title: 'A' },
      { date: '2026-12-02', recurring_task_id: 'r1', title: 'A' },
    ])
    expect(calls).toHaveLength(1)
    const [rows, opts] = calls[0].args as [Array<Record<string, unknown>>, Record<string, unknown>]
    expect(calls[0].table).toBe('tasks_items')
    expect(rows.map((r) => r.recurrence_date)).toEqual(['2026-12-01', '2026-12-02'])
    expect(opts).toEqual({ onConflict: 'recurring_task_id,recurrence_date', ignoreDuplicates: true })
  })

  it('dayBefore / parseLocalDate work on local calendar days', () => {
    expect(dayBefore(new Date(2026, 0, 1))).toBe('2025-12-31')
    expect(dayBefore(new Date(2026, 2, 1))).toBe('2026-02-28')
    const d = parseLocalDate('2026-12-15')
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2026, 11, 15, 0])
  })

  it('rewinds generated_until only when the recurrence pattern changes', async () => {
    const old = { recurrence_type: 'weekly', recurrence_interval: 1, recurrence_day_of_week: 1, generated_until: '2099-01-01' }

    await rewindSeriesAfterPatternChange('r1', old, { recurrence_type: 'weekly', recurrence_interval: 1, recurrence_day_of_week: 1 })
    expect(calls).toHaveLength(0)

    await rewindSeriesAfterPatternChange('r1', old, { recurrence_type: 'weekly', recurrence_interval: 1, recurrence_day_of_week: 3 })
    expect(calls).toHaveLength(1)
    expect(calls[0].args[0]).toEqual({ generated_until: dayBefore(new Date()) })
  })

  it('never moves generated_until forward', async () => {
    await rewindSeriesAfterPatternChange('r1', { recurrence_type: 'daily', generated_until: '2000-01-01' }, { recurrence_type: 'weekly' })
    expect(calls).toHaveLength(0)
  })
})
