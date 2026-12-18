// Finance tab: a yearly grid of categories × months; each cell holds entries.
// Totals follow the app: only included entries count, converted to EUR.
import { DESTRUCTIVE, READ, WRITE, contains, defined, deleteByIds, fetchAll, getOrThrow, unwrap } from './util.mjs'

const CURRENCIES = ['EUR', 'USD', 'GEL']
// Same source and fallback values as the app (src/utils/currency.ts).
const FALLBACK_RATES = { EUR: 1, USD: 0.85, GEL: 0.35 }
const RATES_URL = 'https://api.exchangerate-api.com/v4/latest/EUR'
const CATEGORY_FIELDS = 'id,name,type,parent_id,created_at'
const ENTRY_FIELDS = '*' // older schemas also have `description`, newer databases may not
const zeros = () => Array(12).fill(0)
const round = (n) => Math.round((n + Number.EPSILON) * 100) / 100
const sum = (values) => round(values.reduce((s, v) => s + v, 0))

let rateCache = null

export function registerFinanceTools({ tool, supabase, z, fetch: fetchImpl }) {
  /** EUR value of one unit of each currency. */
  async function rates() {
    const day = new Date().toISOString().slice(0, 10)
    if (rateCache?.day === day) return rateCache.rates
    try {
      const res = await fetchImpl(RATES_URL, { signal: AbortSignal.timeout(5000) })
      const body = await res.json()
      const live = { EUR: 1, USD: 1 / body.rates.USD, GEL: 1 / body.rates.GEL }
      if (!Number.isFinite(live.USD) || !Number.isFinite(live.GEL)) throw new Error('bad rates')
      rateCache = { day, rates: live }
      return live
    } catch {
      return FALLBACK_RATES
    }
  }

  const year = z.number().int().min(2000).max(2100)
  const month = z.number().int().min(1).max(12)
  const currency = z.enum(CURRENCIES)
  const cell = { category_id: z.string().uuid(), year, month }

  const categories = () =>
    fetchAll(() => supabase.from('finance_categories').select(CATEGORY_FIELDS).order('created_at', { ascending: true }).order('id', { ascending: true }))

  const entries = (filters) =>
    fetchAll(() => {
      let q = supabase.from('finance_entries').select(ENTRY_FIELDS)
      for (const [column, value] of Object.entries(defined(filters))) q = q.eq(column, value)
      return q.order('position', { ascending: true }).order('created_at', { ascending: true }).order('id', { ascending: true })
    })

  const presentEntry = (e, fx) => {
    const cur = e.currency || 'EUR'
    const amount = Number(e.amount) || 0
    return {
      id: e.id,
      category_id: e.category_id,
      year: e.year,
      month: e.month,
      amount,
      currency: cur,
      amount_eur: round(amount * (fx[cur] ?? 1)),
      note: e.note ?? e.description ?? null, // the column the app writes is `note`; old rows may use `description`
      included: !!e.included,
      position: e.position ?? 0,
    }
  }

  const cellTotal = (list) => sum(list.filter((e) => e.included).map((e) => e.amount_eur))

  const getCategory = (id) => getOrThrow(supabase, 'finance_categories', id, CATEGORY_FIELDS, 'Category')

  /** Cells of a parent row are read-only sums in the app, so entries may only go into leaf categories. */
  async function getLeaf(id) {
    const category = await getCategory(id)
    const children = unwrap(await supabase.from('finance_categories').select('id,name').eq('parent_id', id))
    if (children?.length) {
      throw new Error(`«${category.name}» is a parent category; use one of its subcategories: ${children.map((c) => `${c.name} (${c.id})`).join(', ')}`)
    }
    return category
  }

  async function cellEntries({ category_id, year: y, month: m }) {
    const fx = await rates()
    return (await entries({ category_id, year: y, month: m })).map((e) => presentEntry(e, fx))
  }

  async function cellView(at) {
    const category = await getCategory(at.category_id)
    const list = await cellEntries(at)
    return { category: { id: category.id, name: category.name, type: category.type }, year: at.year, month: at.month, total_eur: cellTotal(list), entries: list }
  }

  const nextInCell = (list) => list.reduce((max, e) => Math.max(max, e.position + 1), 0)

  tool(
    'get_finance_overview',
    {
      title: 'Finance grid',
      description:
        'The yearly grid: every category (rows) with its 12 monthly totals in EUR (parents = sum of children), plus income, expense and balance per month and for the year. Start here for summaries and to find category ids.',
      input: { year: year.optional().describe('Default: current year') },
      annotations: READ,
    },
    async ({ year: y = new Date().getFullYear() }) => {
      const fx = await rates()
      const [cats, rows] = await Promise.all([categories(), entries({ year: y })])
      const direct = Object.fromEntries(cats.map((c) => [c.id, zeros()]))
      for (const row of rows) {
        const e = presentEntry(row, fx)
        if (e.included && direct[e.category_id]) direct[e.category_id][e.month - 1] += e.amount_eur
      }
      const childrenOf = (id) => cats.filter((c) => c.parent_id === id)
      const node = (c) => {
        const children = childrenOf(c.id).map(node)
        const months = direct[c.id].map((v, i) => round(v + children.reduce((s, k) => s + k.months[i], 0)))
        return { id: c.id, name: c.name, months, year_total: sum(months), ...(children.length ? { subcategories: children } : {}) }
      }
      const known = new Set(cats.map((c) => c.id))
      const section = (type) => cats.filter((c) => c.type === type && (!c.parent_id || !known.has(c.parent_id))).map(node)
      const income = section('income')
      const expense = section('expense')
      const byMonth = (list) => zeros().map((_, i) => sum(list.map((c) => c.months[i])))
      const incomeByMonth = byMonth(income)
      const expenseByMonth = byMonth(expense)
      return {
        year: y,
        currency: 'EUR',
        rates_to_eur: fx,
        months_order: 'index 0 = January',
        totals: {
          income_by_month: incomeByMonth,
          expense_by_month: expenseByMonth,
          balance_by_month: incomeByMonth.map((v, i) => round(v - expenseByMonth[i])),
          income: sum(incomeByMonth),
          expense: sum(expenseByMonth),
          balance: round(sum(incomeByMonth) - sum(expenseByMonth)),
        },
        income,
        expense,
      }
    }
  )

  tool(
    'get_finance_entries',
    {
      title: 'Finance entries',
      description: 'The records inside cells, for analysis: filter by year, months, category (a parent includes its subcategories), type or note text.',
      input: {
        year: year.optional().describe('Default: current year'),
        months: z.array(month).max(12).optional(),
        category_id: z.string().uuid().optional(),
        type: z.enum(['income', 'expense']).optional(),
        search: z.string().max(200).optional().describe('Text in the note'),
        only_included: z.boolean().default(false),
        limit: z.number().int().min(1).max(2000).default(500),
      },
      annotations: READ,
    },
    async ({ year: y = new Date().getFullYear(), months, category_id, type, search, only_included, limit }) => {
      const fx = await rates()
      const [cats, rows] = await Promise.all([categories(), entries({ year: y })])
      const byId = new Map(cats.map((c) => [c.id, c]))
      let list = rows.map((r) => presentEntry(r, fx))
      if (months?.length) list = list.filter((e) => months.includes(e.month))
      if (category_id) list = list.filter((e) => e.category_id === category_id || byId.get(e.category_id)?.parent_id === category_id)
      if (type) list = list.filter((e) => byId.get(e.category_id)?.type === type)
      if (only_included) list = list.filter((e) => e.included)
      if (search?.trim()) list = list.filter((e) => contains(e.note, search.trim()))
      list.sort((a, b) => a.month - b.month)
      return {
        year: y,
        count: list.length,
        truncated: list.length > limit,
        included_total_eur: {
          income: cellTotal(list.filter((e) => byId.get(e.category_id)?.type === 'income')),
          expense: cellTotal(list.filter((e) => byId.get(e.category_id)?.type === 'expense')),
        },
        entries: list.slice(0, limit).map((e) => ({ ...e, category: byId.get(e.category_id)?.name, type: byId.get(e.category_id)?.type })),
      }
    }
  )

  tool('get_finance_cell', { title: 'Read cell', description: 'All entries of one cell (category × month) and its total.', input: cell, annotations: READ }, cellView)

  tool(
    'add_finance_entries',
    {
      title: 'Add entries',
      description: 'Add records into cells. Amounts may be negative (a deduction). Only leaf categories.',
      input: {
        entries: z
          .array(z.object({ ...cell, amount: z.number(), currency: currency.default('EUR'), note: z.string().max(1000).optional(), included: z.boolean().default(true) }))
          .min(1)
          .max(200),
      },
      annotations: WRITE,
    },
    async ({ entries: input }, user) => {
      for (const id of new Set(input.map((e) => e.category_id))) await getLeaf(id)
      const next = new Map()
      const rows = []
      for (const e of input) {
        const key = `${e.category_id}:${e.year}:${e.month}`
        if (!next.has(key)) next.set(key, nextInCell(await cellEntries(e)))
        const position = next.get(key)
        next.set(key, position + 1)
        rows.push({ user_id: user.id, ...e, note: e.note ?? null, position })
      }
      const data = unwrap(await supabase.from('finance_entries').insert(rows).select(ENTRY_FIELDS))
      const cells = []
      for (const key of next.keys()) {
        const [category_id, y, m] = key.split(':')
        const view = await cellView({ category_id, year: Number(y), month: Number(m) })
        cells.push({ category: view.category.name, year: view.year, month: view.month, total_eur: view.total_eur })
      }
      return { added: data.length, entry_ids: data.map((d) => d.id), cells }
    }
  )

  tool(
    'update_finance_entry',
    {
      title: 'Edit entry',
      description: 'Change one record inside a cell: amount, currency, note, checkbox (included), order, or move it to another cell. Only the given fields change.',
      input: {
        entry_id: z.string().uuid(),
        amount: z.number().optional(),
        currency: currency.optional(),
        note: z.string().max(1000).nullable().optional(),
        included: z.boolean().optional().describe('false = unchecked: stays in the cell but is not counted'),
        position: z.number().int().min(0).optional(),
        category_id: z.string().uuid().optional(),
        year: year.optional(),
        month: month.optional(),
      },
      annotations: WRITE,
    },
    async ({ entry_id, ...fields }) => {
      const current = await getOrThrow(supabase, 'finance_entries', entry_id, ENTRY_FIELDS, 'Entry')
      const patch = defined(fields)
      if (Object.keys(patch).length === 0) throw new Error('Nothing to update.')
      if (patch.note !== undefined && current.description != null) patch.description = null
      const target = {
        category_id: patch.category_id ?? current.category_id,
        year: patch.year ?? current.year,
        month: patch.month ?? current.month,
      }
      const moved = target.category_id !== current.category_id || target.year !== current.year || target.month !== current.month
      if (moved) {
        await getLeaf(target.category_id)
        if (patch.position === undefined) patch.position = nextInCell(await cellEntries(target))
      }
      unwrap(await supabase.from('finance_entries').update(patch).eq('id', entry_id).select('id').single())
      return cellView(target)
    }
  )

  tool(
    'delete_finance_entries',
    {
      title: 'Delete entries',
      description: 'Permanently delete records from cells. To stop counting a record without losing it, set included=false instead.',
      input: { entry_ids: z.array(z.string().uuid()).min(1).max(200) },
      annotations: DESTRUCTIVE,
    },
    async ({ entry_ids }) => ({ deleted: await deleteByIds(supabase, 'finance_entries', entry_ids) })
  )

  tool(
    'set_finance_cell_total',
    {
      title: 'Set cell total',
      description: 'Make a cell add up to new_total by adding one correcting record for the difference (existing records stay).',
      input: { ...cell, new_total: z.number(), currency: currency.default('EUR'), note: z.string().max(1000).optional() },
      annotations: WRITE,
    },
    async ({ new_total, currency: cur, note, ...at }, user) => {
      await getLeaf(at.category_id)
      const list = await cellEntries(at)
      const fx = await rates()
      const delta = round(new_total - cellTotal(list) / (fx[cur] ?? 1))
      if (Math.abs(delta) >= 0.005) {
        unwrap(
          await supabase
            .from('finance_entries')
            .insert({ user_id: user.id, ...at, amount: delta, currency: cur, note: note ?? 'корректировка баланса', included: true, position: nextInCell(list) })
            .select('id')
        )
      }
      return cellView(at)
    }
  )

  tool(
    'copy_finance_cell',
    {
      title: 'Copy cell',
      description:
        'Copy all records of one cell into other cells. append keeps what is already there; replace deletes the target cell’s records first (like Paste in the app).',
      input: {
        from: z.object(cell),
        to: z.array(z.object(cell)).min(1).max(24),
        mode: z.enum(['append', 'replace']).default('append'),
      },
      annotations: DESTRUCTIVE,
    },
    async ({ from, to, mode }, user) => {
      const source = await cellEntries(from)
      if (!source.length) throw new Error('The source cell is empty.')
      for (const id of new Set(to.map((t) => t.category_id))) await getLeaf(id)
      const results = []
      for (const target of to) {
        if (target.category_id === from.category_id && target.year === from.year && target.month === from.month) continue
        const old = await cellEntries(target)
        if (mode === 'replace') {
          // One transaction on the server (same RPC as Paste in the app): the cell is either fully
          // replaced or left as it was, never emptied or doubled by a failure halfway.
          unwrap(
            await supabase.rpc('finance_replace_cell_entries', {
              p_category_id: target.category_id,
              p_year: target.year,
              p_month: target.month,
              p_entries: source.map((e) => ({ amount: e.amount, currency: e.currency, note: e.note, included: e.included })),
            })
          )
        } else {
          const start = nextInCell(old)
          const rows = source.map((e, i) => ({
            user_id: user.id,
            ...target,
            amount: e.amount,
            currency: e.currency,
            note: e.note,
            included: e.included,
            position: start + i,
          }))
          unwrap(await supabase.from('finance_entries').insert(rows).select('id'))
        }
        const view = await cellView(target)
        results.push({ category: view.category.name, year: view.year, month: view.month, total_eur: view.total_eur, replaced: mode === 'replace' ? old.length : 0 })
      }
      return { copied_records: source.length, cells: results }
    }
  )

  tool(
    'create_finance_category',
    {
      title: 'Create category',
      description:
        'Add a row to the grid. With parent_id it becomes a subcategory (type follows the parent). A parent must be top-level and have no records of its own.',
      input: { name: z.string().min(1).max(120), type: z.enum(['income', 'expense']).optional(), parent_id: z.string().uuid().optional() },
      annotations: WRITE,
    },
    async ({ name, type, parent_id }, user) => {
      let kind = type
      if (parent_id) {
        const parent = await getCategory(parent_id)
        if (parent.parent_id) throw new Error('Only two levels: a subcategory cannot have subcategories.')
        if ((await entries({ category_id: parent_id })).length) {
          throw new Error(`«${parent.name}» already has records, so it cannot get subcategories (they would be hidden behind the sum).`)
        }
        kind = parent.type
      }
      if (!kind) throw new Error('Give type (income or expense) or parent_id.')
      return unwrap(
        await supabase
          .from('finance_categories')
          .insert({ user_id: user.id, name: name.trim(), type: kind, ...(parent_id ? { parent_id } : {}) })
          .select(CATEGORY_FIELDS)
          .single()
      )
    }
  )

  tool(
    'rename_finance_category',
    { title: 'Rename category', description: 'Rename a row.', input: { category_id: z.string().uuid(), name: z.string().min(1).max(120) }, annotations: WRITE },
    async ({ category_id, name }) => {
      await getCategory(category_id)
      return unwrap(await supabase.from('finance_categories').update({ name: name.trim() }).eq('id', category_id).select(CATEGORY_FIELDS).single())
    }
  )

  tool(
    'delete_finance_category',
    {
      title: 'Delete category',
      description:
        'Permanently delete a row and ALL its records for every year. Call with confirm_records=0 first to see how many records would be lost, tell the user, then repeat with that number. A parent must have no subcategories.',
      input: { category_id: z.string().uuid(), confirm_records: z.number().int().min(0).default(0) },
      annotations: DESTRUCTIVE,
    },
    async ({ category_id, confirm_records }) => {
      const category = await getCategory(category_id)
      const children = unwrap(await supabase.from('finance_categories').select('id,name').eq('parent_id', category_id))
      if (children?.length) throw new Error(`Delete its subcategories first: ${children.map((c) => c.name).join(', ')}`)
      const records = (await entries({ category_id })).length
      if (records !== confirm_records) {
        throw new Error(`«${category.name}» has ${records} records that would be deleted. Confirm with the user, then call again with confirm_records=${records}.`)
      }
      await deleteByIds(supabase, 'finance_categories', [category_id])
      return { deleted: category.name, deleted_records: records }
    }
  )
}
