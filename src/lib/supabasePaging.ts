/**
 * PostgREST caps every response at `max_rows` (1000 on Supabase by default) and returns the
 * first page without any error, so a plain `select()` silently truncates big result sets.
 * Read everything a page at a time with `.range()` instead.
 */

/** Matches Supabase's default `max_rows`; a page shorter than this is the last one. */
export const SUPABASE_PAGE_SIZE = 1000

type PageResult<T> = { data: T[] | null; error: unknown }

/**
 * Calls `fetchPage(from, to)` (inclusive bounds, as `.range()` takes them) until a page comes
 * back short. The query must have a stable total order (e.g. `.order('id')`), or rows can be
 * skipped or repeated between pages. Throws the first error a page returns.
 */
export async function fetchAllPages<T>(
  fetchPage: (from: number, to: number) => PromiseLike<PageResult<T>>,
  pageSize: number = SUPABASE_PAGE_SIZE
): Promise<T[]> {
  if (!(pageSize > 0)) throw new Error('pageSize must be positive')
  const all: T[] = []
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await fetchPage(from, from + pageSize - 1)
    if (error) throw error
    const rows = data ?? []
    for (const row of rows) all.push(row)
    if (rows.length < pageSize) return all
  }
}
