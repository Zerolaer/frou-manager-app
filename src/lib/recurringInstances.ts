import { supabase } from '@/lib/supabaseClient'
import { logger } from '@/lib/monitoring'

/**
 * Recurring series instances are unique per (recurring_task_id, recurrence_date)
 * — see supabase/migrations/20261215130000_recurring_task_instances.sql.
 * recurrence_date is the slot the row fills; it stays put when the task is dragged to another day.
 */
export const RECURRENCE_SLOT_CONFLICT = 'recurring_task_id,recurrence_date'

type InstanceRow = { date: string; recurring_task_id?: string | null } & Record<string, unknown>

/**
 * Insert generated instances of a series, silently skipping slots that already exist
 * (another tab/device generated them, or the user moved that occurrence elsewhere).
 * Returns the query builder, so callers can chain `.select()` (only newly inserted rows come back).
 */
export function insertRecurringInstances<T extends InstanceRow>(rows: T[]) {
  return supabase
    .from('tasks_items')
    .upsert(
      rows.map((row) => ({ ...row, recurrence_date: row.date })),
      { onConflict: RECURRENCE_SLOT_CONFLICT, ignoreDuplicates: true }
    )
}

/** Day before `date` as yyyy-MM-dd (local calendar). */
export function dayBefore(date: Date): string {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1)
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mm}-${dd}`
}

/** Parse yyyy-MM-dd as a local-midnight Date (no UTC shift). */
export function parseLocalDate(value: string): Date {
  const [y, m, d] = value.split('-').map(Number)
  return new Date(y, m - 1, d)
}

const PATTERN_FIELDS = [
  'recurrence_type',
  'recurrence_interval',
  'recurrence_day_of_week',
  'recurrence_day_of_month',
] as const

/**
 * After the recurrence pattern of a series changes, let the generator fill the new pattern
 * from today on: move generated_until back to yesterday (never forward). Slots that already
 * exist are skipped by the upsert, past occurrences are untouched.
 * Best effort — a failure only delays new-pattern occurrences, so it is logged, not thrown.
 */
export async function rewindSeriesAfterPatternChange(
  recurringTaskId: string,
  oldSeries: Record<string, unknown> | null | undefined,
  newValues: Record<string, unknown>
): Promise<void> {
  if (!oldSeries) return
  // eslint-disable-next-line eqeqeq -- null and undefined mean the same "unset" here
  const changed = PATTERN_FIELDS.some((k) => k in newValues && (oldSeries[k] ?? null) != (newValues[k] ?? null))
  if (!changed) return
  const yesterday = dayBefore(new Date())
  const current = typeof oldSeries.generated_until === 'string' ? oldSeries.generated_until : null
  if (current && current <= yesterday) return
  const { error } = await supabase
    .from('recurring_tasks')
    .update({ generated_until: yesterday })
    .eq('id', recurringTaskId)
  if (error) logger.warn('Could not rewind recurring series after pattern change', error)
}
