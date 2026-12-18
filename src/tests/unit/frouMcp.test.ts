// Frou MCP tools against an in-memory stand-in for Supabase, driven through a real MCP client.
import { beforeEach, describe, expect, it } from 'vitest'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { registerFrouTools } from '../../../supabase/functions/_shared/frou-mcp/tools.mjs'
import { htmlToMarkdown, markdownToHtml } from '../../../supabase/functions/_shared/frou-mcp/markdown.mjs'

type Row = Record<string, any>

function fakeSupabase() {
  const tables: Record<string, Row[]> = {}
  const queries: Record<string, string[]> = {} // selected columns per table, in call order
  const from = (name: string) => {
    const rows = (tables[name] ||= [])
    const filters: Array<(r: Row) => boolean> = []
    const sorts: Array<[string, boolean]> = []
    let mode: 'select' | 'insert' | 'update' | 'delete' = 'select'
    let payload: any
    let window: [number, number] | null = null
    let one: 'single' | 'maybe' | null = null
    let wantCount = false
    const queried: string[] = (queries[name] ||= [])

    const run = () => {
      let out: Row[]
      if (mode === 'insert') {
        out = ([] as Row[]).concat(payload).map((r) => ({
          id: crypto.randomUUID(),
          created_at: new Date().toISOString(),
          ...structuredClone(r),
        }))
        rows.push(...out)
      } else {
        out = rows.filter((r) => filters.every((f) => f(r)))
        if (mode === 'update') out.forEach((r) => Object.assign(r, structuredClone(payload)))
        if (mode === 'delete') out.forEach((r) => rows.splice(rows.indexOf(r), 1))
      }
      for (const [column, ascending] of [...sorts].reverse()) {
        out.sort((a, b) => (a[column] > b[column] ? 1 : a[column] < b[column] ? -1 : 0) * (ascending ? 1 : -1))
      }
      const count = out.length
      if (window) out = out.slice(window[0], window[1] + 1)
      out = structuredClone(out)
      // Generated column in public.notes
      if (name === 'notes') for (const r of out) r.content_preview = String(r.content ?? '').slice(0, 600)
      if (one === 'single' && out.length !== 1) return { data: null, error: new Error('not exactly one row') }
      return { data: one ? (out[0] ?? null) : out, error: null, ...(wantCount ? { count } : {}) }
    }

    const builder: any = {
      select: (columns?: string, opts?: { count?: string }) => (queried.push(columns ?? '*'), (wantCount = !!opts?.count), builder),
      insert: (value: any) => ((mode = 'insert'), (payload = value), builder),
      update: (value: any) => ((mode = 'update'), (payload = value), builder),
      delete: () => ((mode = 'delete'), builder),
      eq: (c: string, v: any) => (filters.push((r) => r[c] === v), builder),
      is: (c: string, v: any) => (filters.push((r) => (r[c] ?? null) === v), builder),
      not: (c: string) => (filters.push((r) => r[c] != null), builder),
      in: (c: string, v: any[]) => (filters.push((r) => v.includes(r[c])), builder),
      gte: (c: string, v: any) => (filters.push((r) => r[c] >= v), builder),
      lte: (c: string, v: any) => (filters.push((r) => r[c] <= v), builder),
      or: () => builder,
      order: (c: string, o?: { ascending?: boolean }) => (sorts.push([c, o?.ascending ?? true]), builder),
      limit: (n: number) => ((window = [0, n - 1]), builder),
      range: (a: number, b: number) => ((window = [a, b]), builder),
      single: () => ((one = 'single'), builder),
      maybeSingle: () => ((one = 'maybe'), builder),
      then: (resolve: any, reject: any) => Promise.resolve().then(run).then(resolve, reject),
    }
    return builder
  }
  // Stand-in for public.finance_replace_cell_entries: all-or-nothing replace of one cell.
  let failNextRpc = false
  const rpc = async (fn: string, args: Row) => {
    if (fn !== 'finance_replace_cell_entries') return { data: null, error: new Error(`unknown rpc ${fn}`) }
    if (failNextRpc) {
      failNextRpc = false
      return { data: null, error: new Error('rpc failed') }
    }
    const rows = (tables.finance_entries ||= [])
    const inCell = (r: Row) =>
      r.category_id === args.p_category_id && r.year === args.p_year && r.month === args.p_month
    tables.finance_entries = rows.filter((r) => !inCell(r))
    for (const [i, e] of (args.p_entries as Row[]).entries()) {
      tables.finance_entries.push({
        id: crypto.randomUUID(),
        user_id: 'user-1',
        category_id: args.p_category_id,
        year: args.p_year,
        month: args.p_month,
        ...e,
        position: i,
      })
    }
    return { data: args.p_entries.length, error: null }
  }
  return { from, rpc, tables, queries, failRpcOnce: () => (failNextRpc = true) }
}

let db: ReturnType<typeof fakeSupabase>
let client: Client

beforeEach(async () => {
  db = fakeSupabase()
  const server = new McpServer({ name: 'test', version: '0' })
  registerFrouTools(server, {
    supabase: db,
    getUser: async () => ({ id: 'user-1', email: 'test@example.test' }),
    z,
    fetch: async () => ({ json: async () => ({ rates: { USD: 1.25, GEL: 4 } }) }),
  })
  client = new Client({ name: 'test-client', version: '0' })
  const [a, b] = InMemoryTransport.createLinkedPair()
  await Promise.all([server.connect(a), client.connect(b)])
})

async function raw(name: string, args: Row = {}) {
  const res: any = await client.callTool({ name, arguments: args })
  return { isError: !!res.isError, text: res.content[0].text as string }
}

async function call(name: string, args: Row = {}) {
  const { isError, text } = await raw(name, args)
  if (isError) throw new Error(text)
  return name === 'canvas_guide' ? text : JSON.parse(text)
}

describe('tool list', () => {
  it('marks every delete tool as destructive and every read tool as read-only', async () => {
    const { tools } = await client.listTools()
    expect(tools.length).toBeGreaterThanOrEqual(45)
    for (const t of tools) {
      if (t.name.startsWith('delete_')) expect(t.annotations?.destructiveHint, t.name).toBe(true)
      if (/^(list|get)_/.test(t.name)) expect(t.annotations?.readOnlyHint, t.name).toBe(true)
    }
  })
})

describe('work links', () => {
  it('creates a group with links, skips duplicates and rejects unsafe URLs', async () => {
    const made = await call('create_link_group', { name: 'Site', links: [{ url: 'figma.com/file/1', title: 'Design' }] })
    expect(made.added[0].url).toBe('https://figma.com/file/1')
    const again = await call('add_links', { group_id: made.group.id, links: [{ url: 'https://figma.com/file/1' }, { url: 'github.com' }] })
    expect(again.added).toHaveLength(1)
    expect(again.skipped_duplicates).toEqual(['https://figma.com/file/1'])
    expect((await raw('create_link_group', { name: 'Bad', links: [{ url: 'javascript:alert(1)' }] })).isError).toBe(true)
    expect((await call('list_worklinks')).groups).toHaveLength(1)
  })

  it('lists one group without reading the others', async () => {
    const a = await call('create_link_group', { name: 'A', links: [{ url: 'a.com' }] })
    await call('create_link_group', { name: 'B', links: [{ url: 'b.com' }] })
    await call('add_links', { links: [{ url: 'loose.com' }] })
    const one = await call('list_worklinks', { group_id: a.group.id })
    expect(one.links.map((l: Row) => l.url)).toEqual(['https://a.com/'])
    const all = await call('list_worklinks')
    expect(all.groups.map((g: Row) => g.links.length)).toEqual([1, 1])
    expect(all.ungrouped.map((l: Row) => l.url)).toEqual(['https://loose.com/'])
    // a duplicate check in the ungrouped list only looks at ungrouped links
    expect((await call('add_links', { links: [{ url: 'a.com' }, { url: 'loose.com' }] })).skipped_duplicates).toEqual(['https://loose.com/'])
  })
})

describe('notes', () => {
  it('converts markdown to editor HTML and back, escaping raw HTML', () => {
    const md = '# План\n\n- **раз**\n- два <img src=x onerror=alert(1)>\n1. три'
    const html = markdownToHtml(md)
    expect(html).not.toContain('<img')
    expect(htmlToMarkdown(html)).toBe(md)
    // what the app's own editor produces
    expect(htmlToMarkdown('a<div><br></div><div>b<br></div><ul><li>c</li></ul>')).toBe('a\n\nb\n- c')
  })

  it('appends without rewriting existing formatting', async () => {
    const note = await call('create_note', { title: 'A', content: 'first' })
    db.tables.notes[0].content = '<div class="keep">first</div>'
    await call('update_note', { note_id: note.id, append: 'second' })
    expect(db.tables.notes[0].content).toBe('<div class="keep">first</div><div>second</div>')
  })

  it('lists a page of previews without reading full texts, and searches the Markdown', async () => {
    const folder = await call('create_note_folder', { name: 'Work' })
    for (let i = 0; i < 5; i++) await call('create_note', { title: `n${i}`, content: `**bold ${i}** text`, folder_id: folder.id })
    await call('create_note', { title: 'loose', content: 'other' })
    db.queries.notes = []
    const page = await call('list_notes', { folder_id: folder.id, limit: 2 })
    expect(page.total).toBe(5)
    expect(page.notes).toHaveLength(2)
    expect(page.notes[0].preview).toMatch(/^\*\*bold \d\*\* text$/)
    expect(page.notes[0]).not.toHaveProperty('content_preview')
    expect(db.queries.notes.some((c) => /(^|,)content(,|$)/.test(c))).toBe(false)
    expect((await call('list_notes', { folder_id: null })).notes.map((n: Row) => n.title)).toEqual(['loose'])
    // `strong` is in the stored HTML but not in what the user reads
    expect((await call('list_notes', { search: 'strong' })).total).toBe(0)
    expect((await call('list_notes', { search: 'BOLD 3' })).notes.map((n: Row) => n.title)).toEqual(['n3'])
    const folders = await call('list_note_folders')
    expect(folders).toMatchObject({ folders: [{ notes: 5 }], notes_without_folder: 1 })
  })

  it('drops a tag cut off at the end of the stored preview', async () => {
    const note = await call('create_note', { title: 'long', content: 'x' })
    db.tables.notes.find((n) => n.id === note.id)!.content = `<div>${'a'.repeat(590)}<a href="https://exa`
    const [listed] = (await call('list_notes', {})).notes
    expect(listed.preview).toBe('a'.repeat(200))
  })
})

describe('finance', () => {
  let parent: Row
  let leaf: Row
  const at = () => ({ category_id: leaf.id, year: 2026, month: 3 })

  beforeEach(async () => {
    parent = await call('create_finance_category', { name: 'Дом', type: 'expense' })
    leaf = await call('create_finance_category', { name: 'Аренда', parent_id: parent.id })
  })

  it('totals only included entries in EUR and rolls them up to the parent', async () => {
    await call('add_finance_entries', {
      entries: [
        { ...at(), amount: 100 },
        { ...at(), amount: 50, currency: 'USD' },
        { ...at(), amount: 999, included: false },
      ],
    })
    const overview = await call('get_finance_overview', { year: 2026 })
    expect(overview.expense[0].months[2]).toBe(140)
    expect(overview.totals.balance).toBe(-140)
    expect((await call('get_finance_cell', at())).entries.map((e: Row) => e.position)).toEqual([0, 1, 2])
  })

  it('edits, sets a total, copies and replaces a cell', async () => {
    const { entry_ids } = await call('add_finance_entries', { entries: [{ ...at(), amount: 100 }] })
    expect((await call('update_finance_entry', { entry_id: entry_ids[0], amount: 80, note: 'март' })).total_eur).toBe(80)
    expect((await call('set_finance_cell_total', { ...at(), new_total: 200 })).total_eur).toBe(200)
    const april = { ...at(), month: 4 }
    await call('add_finance_entries', { entries: [{ ...april, amount: 1 }] })
    const copied = await call('copy_finance_cell', { from: at(), to: [april], mode: 'replace' })
    expect(copied.cells[0]).toMatchObject({ total_eur: 200, replaced: 1 })
  })

  it('leaves the target cell untouched when a replace fails on the server', async () => {
    const april = { ...at(), month: 4 }
    await call('add_finance_entries', { entries: [{ ...at(), amount: 100 }, { ...april, amount: 7 }] })
    db.failRpcOnce()
    expect((await raw('copy_finance_cell', { from: at(), to: [april], mode: 'replace' })).isError).toBe(true)
    expect((await call('get_finance_cell', april)).entries.map((e: Row) => e.amount)).toEqual([7])
  })

  it('refuses parent cells and unconfirmed category deletion', async () => {
    expect((await raw('add_finance_entries', { entries: [{ ...at(), category_id: parent.id, amount: 1 }] })).isError).toBe(true)
    await call('add_finance_entries', { entries: [{ ...at(), amount: 1 }] })
    expect((await raw('delete_finance_category', { category_id: leaf.id })).text).toContain('confirm_records=1')
    expect(db.tables.finance_categories).toHaveLength(2)
  })
})

describe('canvas', () => {
  const cards = ['start', 'check', 'yes', 'no', 'done'].map((id) => ({ id, title: id, text: 'строка текста '.repeat(id === 'check' ? 20 : 1) }))
  const connections = [
    { from: 'start', to: 'check' },
    { from: 'check', to: 'yes' },
    { from: 'check', to: 'no' },
    { from: 'yes', to: 'done' },
    { from: 'no', to: 'start' }, // loop back
  ]
  const groups = [
    { title: 'Вход', cards: ['start', 'check'] },
    { title: 'Итог', cards: ['yes', 'done'] },
  ]
  const overlaps = (a: Row, b: Row) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
  const frame = (nodes: Row[]) => {
    const x = Math.min(...nodes.map((n) => n.x))
    const y = Math.min(...nodes.map((n) => n.y))
    return { x, y, w: Math.max(...nodes.map((n) => n.x + n.w)) - x, h: Math.max(...nodes.map((n) => n.y + n.h)) - y }
  }

  it.each(['right', 'down', 'columns'])('lays out "%s" without overlapping cards or group frames', async (layout) => {
    const made = await call('create_canvas', { name: 'Flow', layout, cards, connections, groups })
    expect(made.warnings).toEqual([])
    const board = db.tables.canvas_projects[0].board_state
    board.nodes.forEach((a: Row, i: number) => board.nodes.slice(i + 1).forEach((b: Row) => expect(overlaps(a, b)).toBe(false)))
    const frames = board.sections.map((s: Row) => frame(board.nodes.filter((n: Row) => s.nodeIds.includes(n.id))))
    expect(overlaps(frames[0], frames[1])).toBe(false)
    expect(board.edges).toHaveLength(5)
    expect(board.edges.every((e: Row) => e.fromSide && e.toSide)).toBe(true)
  })

  it('edits a board without moving the cards already there', async () => {
    const { canvas_id } = await call('create_canvas', { name: 'Flow', cards, connections })
    const before = structuredClone(db.tables.canvas_projects[0].board_state.nodes)
    const ids = Object.fromEntries(before.map((n: Row) => [n.title, n.id]))
    await call('edit_canvas', {
      canvas_id,
      add_cards: [{ id: 'mail', title: 'mail' }],
      connect: [{ from: ids.done, to: 'mail' }],
      remove_cards: [ids.no],
    })
    const { nodes, edges } = db.tables.canvas_projects[0].board_state
    expect(nodes).toHaveLength(5)
    expect(edges).toHaveLength(4)
    for (const n of nodes.filter((n: Row) => n.title !== 'mail')) {
      expect(n).toEqual(before.find((b: Row) => b.id === n.id))
    }
  })

  it('rejects connections to unknown cards', async () => {
    expect((await raw('create_canvas', { name: 'x', cards, connections: [{ from: 'start', to: 'nope' }] })).isError).toBe(true)
    expect(db.tables.canvas_projects ?? []).toHaveLength(0)
  })
})

describe('tasks', () => {
  it('creates, finds, ticks and deletes tasks without a project', async () => {
    await call('create_tasks', { tasks: [{ title: 'Позвонить', date: '2026-12-14', time: '10:00', checklist: ['номер'] }] })
    const [task] = (await call('list_tasks', { date_from: '2026-12-14', date_to: '2026-12-20', project_id: null })).tasks
    expect(task.scheduled_time).toBe('10:00')
    const updated = await call('update_task', { task_id: task.id, checklist: [{ ...task.todos[0], done: true }], column: 'done' })
    expect(updated).toMatchObject({ status: 'closed', todos: [{ done: true }] })
    expect((await call('delete_tasks', { task_ids: [task.id] })).deleted).toBe(1)
  })

  it('returns one page with the full count, and searches title, description and tag', async () => {
    const tasks = Array.from({ length: 7 }, (_, i) => ({ title: `Task ${i}`, date: `2026-12-1${i}` }))
    tasks[4].title = 'Купить хлеб'
    await call('create_tasks', { tasks })
    db.tables.tasks_items[5].tag = 'ХЛЕБ'
    const page = await call('list_tasks', { limit: 3 })
    expect(page).toMatchObject({ total: 7, truncated: true })
    expect(page.tasks.map((t: Row) => t.title)).toEqual(['Task 0', 'Task 1', 'Task 2'])
    const found = await call('list_tasks', { search: 'хлеб', limit: 1 })
    expect(found).toMatchObject({ total: 2, truncated: true })
    expect(found.tasks.map((t: Row) => t.title)).toEqual(['Купить хлеб'])
    expect(found.tasks[0]).toHaveProperty('todos')
    expect((await call('list_tasks', { search: 'nothing' })).tasks).toEqual([])
  })
})
