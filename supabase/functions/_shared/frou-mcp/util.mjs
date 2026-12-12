// Helpers shared by the tool modules. No imports: this folder runs on both Node and Deno.

export const READ = { readOnlyHint: true }
export const WRITE = { readOnlyHint: false, destructiveHint: false }
export const DESTRUCTIVE = { readOnlyHint: false, destructiveHint: true }

/** Drop undefined keys so a partial update only touches the given fields. */
export function defined(obj) {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined))
}

export function unwrap({ data, error }) {
  if (error) throw error
  return data
}

/** Supabase returns at most 1000 rows per request; read every page. `makeQuery` must apply a stable order. */
export async function fetchAll(makeQuery, pageSize = 1000) {
  const rows = []
  for (let from = 0; ; from += pageSize) {
    const page = unwrap(await makeQuery().range(from, from + pageSize - 1)) ?? []
    rows.push(...page)
    if (page.length < pageSize) return rows
  }
}

/** Fetch one row by id (RLS limits it to the user's own) or explain that it does not exist. */
export async function getOrThrow(supabase, table, id, columns, label) {
  const data = unwrap(await supabase.from(table).select(columns).eq('id', id).maybeSingle())
  if (!data) throw new Error(`${label} ${id} not found (or not yours).`)
  return data
}

export async function nextPosition(supabase, table) {
  const last = unwrap(await supabase.from(table).select('position').order('position', { ascending: false, nullsFirst: false }).limit(1))
  return (last?.[0]?.position ?? -1) + 1
}

/** Delete rows and report how many actually went away. */
export async function deleteByIds(supabase, table, ids) {
  const data = unwrap(await supabase.from(table).delete().in('id', ids).select('id'))
  return data?.length ?? 0
}

export const contains = (haystack, needle) => String(haystack ?? '').toLowerCase().includes(needle.toLowerCase())
