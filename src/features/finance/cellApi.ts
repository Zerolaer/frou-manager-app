import { supabase } from '@/lib/supabaseClient'

export type CellEntryInput = {
  amount: number
  currency: string | null
  note?: string | null
  included: boolean
}

/**
 * Replaces every record of one cell in one server-side transaction
 * (`finance_replace_cell_entries`): either the whole paste lands or the cell is left as it was.
 * Throws on failure. `month` is 1–12.
 */
export async function replaceFinanceCellEntries(args: {
  categoryId: string
  year: number
  month: number
  entries: CellEntryInput[]
}): Promise<number> {
  const { data, error } = await supabase.rpc('finance_replace_cell_entries', {
    p_category_id: args.categoryId,
    p_year: args.year,
    p_month: args.month,
    p_entries: args.entries.map((e) => ({
      amount: Number(e.amount) || 0,
      currency: e.currency || 'EUR',
      note: e.note ?? null,
      included: e.included !== false,
    })),
  })
  if (error) throw error
  return typeof data === 'number' ? data : args.entries.length
}
