import { supabase } from '@/lib/supabaseClient'
import { fetchAllPages } from '@/lib/supabasePaging'
import { convertToEUR, type CurrencyCode } from '@/utils/currency'
import { MONTHS_IN_YEAR, FINANCE_TYPES } from '@/lib/constants'
import type { Cat } from '@/types/shared'

export type FinanceCategoryRow = { id: string; name: string; type: string; parent_id: string | null }
export type FinanceEntryRow = {
  category_id: string
  month: number
  amount: number | string | null
  currency: string | null
  included: boolean
}

/** Every entry of one year, read in pages so totals stay right past PostgREST's 1000-row cap. */
export function fetchFinanceEntriesForYear(year: number): Promise<FinanceEntryRow[]> {
  return fetchAllPages<FinanceEntryRow>((from, to) =>
    supabase
      .from('finance_entries')
      .select('category_id,month,amount,currency,included')
      .eq('year', year)
      .order('id', { ascending: true })
      .range(from, to)
  )
}

/**
 * Category rows with monthly EUR sums of their included entries. `hasDirectEntries` counts every
 * stored entry, excluded ones too. Uses the exchange rates active at call time.
 */
export function buildFinanceCategoryRows(
  cats: FinanceCategoryRow[],
  entries: FinanceEntryRow[],
  toEUR: (amount: number, currency: CurrencyCode) => number = convertToEUR
): { income: Cat[]; expense: Cat[] } {
  const byId: Record<string, number[]> = {}
  const hasEntries: Record<string, boolean> = {}
  for (const c of cats) byId[c.id] = Array(MONTHS_IN_YEAR).fill(0)
  for (const e of entries) {
    hasEntries[e.category_id] = true
    if (!e.included) continue
    const i = Math.min(MONTHS_IN_YEAR - 1, Math.max(0, Number(e.month) - 1))
    if (!byId[e.category_id]) byId[e.category_id] = Array(MONTHS_IN_YEAR).fill(0)
    byId[e.category_id][i] += toEUR(Number(e.amount) || 0, (e.currency || 'EUR') as CurrencyCode)
  }
  const toRow = <T extends 'income' | 'expense'>(c: FinanceCategoryRow, type: T) => ({
    id: c.id,
    name: c.name,
    type,
    parent_id: c.parent_id,
    values: byId[c.id] ?? Array(MONTHS_IN_YEAR).fill(0),
    hasDirectEntries: !!hasEntries[c.id],
  })
  return {
    income: cats.filter((c) => c.type === FINANCE_TYPES.INCOME).map((c) => toRow(c, 'income' as const)),
    expense: cats.filter((c) => c.type === FINANCE_TYPES.EXPENSE).map((c) => toRow(c, 'expense' as const)),
  }
}
