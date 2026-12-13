/**
 * In-memory stand-in for the parts of Supabase (Auth + PostgREST + sharing RPCs)
 * that the app calls. Dev server only, never part of a production build.
 *
 * It approximates row-level security closely enough to exercise owner / editor /
 * viewer flows in the UI. It is NOT a substitute for the SQL tests of the real
 * policies (supabase/tests/tasks_project_sharing_rls.sql).
 */
import type { Plugin } from 'vite'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { MOCK_PASSWORD, USERS, seed, type Db, type Row } from './seed'

export const MOCK_PREFIX = '/__mock'

let db: Db = seed()
let counter = 0

const invitesByToken = new Map<string, string>()

function newId() {
  counter += 1
  return `99999999-0000-4000-8000-${String(counter).padStart(12, '0')}`
}

function send(res: ServerResponse, status: number, body?: unknown, headers: Record<string, string> = {}) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  for (const [key, value] of Object.entries(headers)) res.setHeader(key, value)
  res.end(body === undefined ? '' : JSON.stringify(body))
}

function fail(res: ServerResponse, status: number, message: string, code = 'mock') {
  send(res, status, { message, code, details: null, hint: null })
}

async function readBody(req: IncomingMessage): Promise<any> {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk as Buffer)
  const text = Buffer.concat(chunks).toString('utf8')
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')

function userObject(user: { id: string; email: string }) {
  const at = '2026-01-01T00:00:00.000Z'
  return {
    id: user.id,
    aud: 'authenticated',
    role: 'authenticated',
    email: user.email,
    email_confirmed_at: at,
    confirmed_at: at,
    created_at: at,
    updated_at: at,
    app_metadata: { provider: 'email' },
    user_metadata: {},
    identities: [],
  }
}

export function sessionFor(user: { id: string; email: string }) {
  const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 24
  const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({
    sub: user.id,
    email: user.email,
    role: 'authenticated',
    aud: 'authenticated',
    exp,
  })}.bW9jaw`
  return {
    access_token: token,
    token_type: 'bearer',
    expires_in: 60 * 60 * 24,
    expires_at: exp,
    refresh_token: `refresh-${user.id}`,
    user: userObject(user),
  }
}

function currentUser(req: IncomingMessage) {
  const bearer = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '')
  const payload = bearer.split('.')[1]
  if (!payload) return null
  try {
    const { sub } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
    return Object.values(USERS).find((u) => u.id === sub) ?? null
  } catch {
    return null
  }
}

function roleIn(projectId: string | null | undefined, uid: string): 'owner' | 'editor' | 'viewer' | null {
  const project = db.tasks_projects.find((p) => p.id === projectId)
  if (!project) return null
  if (project.user_id === uid) return 'owner'
  return db.tasks_project_members.find((m) => m.project_id === projectId && m.user_id === uid)?.role ?? null
}

function canRead(table: string, row: Row, uid: string) {
  if (table === 'tasks_projects') return roleIn(row.id, uid) !== null
  if (table === 'tasks_items') return row.user_id === uid || roleIn(row.project_id, uid) !== null
  if (table === 'tasks_project_members') return row.user_id === uid || roleIn(row.project_id, uid) === 'owner'
  if (table === 'tasks_project_invites') return roleIn(row.project_id, uid) === 'owner'
  if (table === 'habit_entries') return db.habits.some((h) => h.id === row.habit_id && h.user_id === uid)
  return row.user_id === uid
}

function canWrite(table: string, row: Row, uid: string, op: 'insert' | 'update' | 'delete') {
  if (table === 'tasks_project_members' || table === 'tasks_project_invites') return false
  if (table === 'tasks_items' && row.user_id !== uid) {
    if (roleIn(row.project_id, uid) !== 'editor') return false
    return op !== 'delete' || row.created_by === uid
  }
  if (table === 'habit_entries') return db.habits.some((h) => h.id === row.habit_id && h.user_id === uid)
  return row.user_id === uid
}

// ── PostgREST query parsing ──────────────────────────────────────────────────

const RESERVED = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'])

function literal(value: string): string {
  return value.replace(/^"(.*)"$/, '$1')
}

function compare(a: unknown, b: string): number {
  if (typeof a === 'number') return a - Number(b)
  return String(a ?? '').localeCompare(b)
}

function matches(row: Row, column: string, expression: string): boolean {
  let negate = false
  let rest = expression
  if (rest.startsWith('not.')) {
    negate = true
    rest = rest.slice(4)
  }
  const dot = rest.indexOf('.')
  const op = rest.slice(0, dot)
  const raw = rest.slice(dot + 1)
  const value = row[column]
  let result = true
  if (op === 'eq') result = value !== null && value !== undefined && String(value) === literal(raw)
  else if (op === 'neq') result = value !== null && value !== undefined && String(value) !== literal(raw)
  else if (op === 'gt') result = value != null && compare(value, raw) > 0
  else if (op === 'gte') result = value != null && compare(value, raw) >= 0
  else if (op === 'lt') result = value != null && compare(value, raw) < 0
  else if (op === 'lte') result = value != null && compare(value, raw) <= 0
  else if (op === 'is') result = raw === 'null' ? value === null || value === undefined : String(value) === raw
  else if (op === 'in') {
    const list = raw.replace(/^\(|\)$/g, '').split(',').map(literal)
    result = list.includes(String(value))
  } else if (op === 'like' || op === 'ilike') {
    const pattern = literal(raw).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/[%*]/g, '.*')
    result = new RegExp(`^${pattern}$`, op === 'ilike' ? 'i' : '').test(String(value ?? ''))
  } else if (op === 'cs') result = JSON.stringify(value ?? []).includes(raw)
  return negate ? !result : result
}

/** Splits `a.eq.1,and(b.eq.2,c.eq.3)` on top-level commas only. */
function splitTop(input: string): string[] {
  const parts: string[] = []
  let depth = 0
  let current = ''
  for (const char of input) {
    if (char === '(') depth += 1
    if (char === ')') depth -= 1
    if (char === ',' && depth === 0) {
      parts.push(current)
      current = ''
    } else current += char
  }
  if (current) parts.push(current)
  return parts
}

function matchesLogic(row: Row, group: string, mode: 'or' | 'and'): boolean {
  const parts = splitTop(group.replace(/^\(|\)$/g, ''))
  const test = (part: string) => {
    if (part.startsWith('and(')) return matchesLogic(row, part.slice(3), 'and')
    if (part.startsWith('or(')) return matchesLogic(row, part.slice(2), 'or')
    const dot = part.indexOf('.')
    return matches(row, part.slice(0, dot), part.slice(dot + 1))
  }
  return mode === 'or' ? parts.some(test) : parts.every(test)
}

function filterRows(rows: Row[], params: URLSearchParams) {
  return rows.filter((row) => {
    for (const [key, expression] of params.entries()) {
      if (RESERVED.has(key)) continue
      if (key === 'or' || key === 'and') {
        if (!matchesLogic(row, expression, key)) return false
      } else if (!matches(row, key, expression)) return false
    }
    return true
  })
}

function orderRows(rows: Row[], order: string | null) {
  if (!order) return rows
  const keys = order.split(',').map((part) => {
    const [column, ...flags] = part.split('.')
    const desc = flags.includes('desc')
    const nullsFirst = flags.includes('nullsfirst') || (desc && !flags.includes('nullslast'))
    return { column, desc, nullsFirst }
  })
  return [...rows].sort((a, b) => {
    for (const { column, desc, nullsFirst } of keys) {
      const x = a[column]
      const y = b[column]
      if (x === y) continue
      if (x == null) return nullsFirst ? -1 : 1
      if (y == null) return nullsFirst ? 1 : -1
      const diff = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))
      if (diff !== 0) return desc ? -diff : diff
    }
    return 0
  })
}

function embed(table: string, row: Row, select: string | null) {
  if (!select) return row
  const match = select.match(/tasks_projects\(([^)]*)\)/)
  if (!match || table === 'tasks_projects') return row
  const project = db.tasks_projects.find((p) => p.id === row.project_id)
  const columns = match[1].split(',').map((c) => c.trim())
  return {
    ...row,
    tasks_projects: project ? Object.fromEntries(columns.map((c) => [c, project[c]])) : null,
  }
}

const DEFAULTS: Record<string, () => Row> = {
  tasks_items: () => ({
    description: null,
    date: null,
    position: 0,
    priority: 'normal',
    tag: null,
    scheduled_time: null,
    todos: [],
    status: 'open',
    board_status: null,
    board_position: null,
    parent_task_id: null,
    recurring_task_id: null,
    project_id: null,
  }),
  notes: () => ({ title: '', content: '', pinned: false, folder_id: null }),
  worklinks: () => ({ title: '', pinned: false, open_count: 0, last_opened_at: null, group_id: null, position: null }),
  finance_categories: () => ({ parent_id: null }),
  finance_entries: () => ({ amount: 0, currency: 'EUR', included: true, position: 0, note: null, description: null }),
  canvas_projects: () => ({ name: 'Untitled', board_state: { nodes: [], edges: [], viewport: { tx: 80, ty: 72, scale: 1 } } }),
  recurring_tasks: () => ({ is_active: true, todos: [] }),
  habits: () => ({ current_value: 0, initial_value: 0 }),
}

function handleRest(req: IncomingMessage, res: ServerResponse, table: string, params: URLSearchParams, body: any) {
  const user = currentUser(req)
  const rows = db[table]
  if (!rows) return fail(res, 404, `relation "${table}" does not exist`, '42P01')
  const uid = user?.id ?? ''
  const prefer = String(req.headers.prefer || '')
  const wantsObject = String(req.headers.accept || '').includes('vnd.pgrst.object')
  const select = params.get('select')
  const method = req.method || 'GET'

  const reply = (result: Row[], status: number, total = result.length) => {
    const shaped = result.map((row) => embed(table, row, select))
    const headers: Record<string, string> = {}
    if (prefer.includes('count=')) headers['Content-Range'] = `0-${Math.max(0, shaped.length - 1)}/${total}`
    if (method === 'HEAD') return send(res, status, undefined, headers)
    if (wantsObject) {
      if (shaped.length !== 1) {
        return send(res, 406, {
          code: 'PGRST116',
          message: 'JSON object requested, multiple (or no) rows returned',
          details: `The result contains ${shaped.length} rows`,
          hint: null,
        })
      }
      return send(res, status, shaped[0], headers)
    }
    return send(res, status, shaped, headers)
  }

  if (method === 'GET' || method === 'HEAD') {
    const found = orderRows(
      filterRows(rows.filter((row) => canRead(table, row, uid)), params),
      params.get('order')
    )
    const offset = Number(params.get('offset') || 0)
    const limit = params.get('limit') ? Number(params.get('limit')) : found.length
    return reply(found.slice(offset, offset + limit), 200, found.length)
  }

  const representation = prefer.includes('return=representation')
  const done = (result: Row[], status: number) =>
    representation ? reply(result, status) : send(res, status === 201 ? 201 : 204)

  if (method === 'POST') {
    const incoming: Row[] = Array.isArray(body) ? body : [body || {}]
    const upsert = prefer.includes('resolution=merge-duplicates')
    const conflictKeys = (params.get('on_conflict') || 'id').split(',')
    const written: Row[] = []
    for (const item of incoming) {
      const now = new Date().toISOString()
      const existing = upsert
        ? rows.find((row) => conflictKeys.every((k) => item[k] !== undefined && row[k] === item[k]))
        : undefined
      if (existing) {
        if (!canWrite(table, existing, uid, 'update')) return fail(res, 403, 'new row violates row-level security policy', '42501')
        Object.assign(existing, item, { updated_at: now })
        written.push(existing)
        continue
      }
      const row: Row = {
        id: newId(),
        created_at: now,
        updated_at: now,
        ...(DEFAULTS[table]?.() ?? {}),
        ...item,
      }
      if (table !== 'habit_entries' && !row.user_id) row.user_id = uid
      if (table === 'tasks_items') {
        row.created_by = uid
        const owner = db.tasks_projects.find((p) => p.id === row.project_id)?.user_id
        if (owner) row.user_id = owner
      }
      if (!canWrite(table, row, uid, 'insert')) return fail(res, 403, 'new row violates row-level security policy', '42501')
      rows.push(row)
      written.push(row)
    }
    return done(written, 201)
  }

  const targets = filterRows(rows.filter((row) => canRead(table, row, uid)), params)

  if (method === 'PATCH') {
    const allowed = targets.filter((row) => canWrite(table, row, uid, 'update'))
    for (const row of allowed) Object.assign(row, body, { updated_at: new Date().toISOString() })
    return done(allowed, 200)
  }

  if (method === 'DELETE') {
    const allowed = targets.filter((row) => canWrite(table, row, uid, 'delete'))
    const gone = new Set(allowed)
    db[table] = rows.filter((row) => !gone.has(row))
    return done(allowed, 200)
  }

  return fail(res, 405, 'method not allowed')
}

// ── Sharing RPCs ─────────────────────────────────────────────────────────────

function handleRpc(req: IncomingMessage, res: ServerResponse, name: string, args: any) {
  const user = currentUser(req)
  const forbidden = () => fail(res, 403, 'tasks_share:forbidden', '42501')

  if (name === 'tasks_share_invite') {
    if (!user) return send(res, 200, { status: 'signin' })
    const inviteId = invitesByToken.get(String(args?.p_token ?? ''))
    const invite = db.tasks_project_invites.find((i) => i.id === inviteId)
    if (!invite) return send(res, 200, { status: 'invalid' })
    if (invite.email !== user.email) return send(res, 200, { status: 'wrong_account' })
    if (invite.revoked_at) return send(res, 200, { status: 'revoked' })
    if (invite.accepted_at) {
      return send(res, 200, roleIn(invite.project_id, user.id) ? { status: 'already_member', project_id: invite.project_id } : { status: 'used' })
    }
    const project = db.tasks_projects.find((p) => p.id === invite.project_id)
    if (project?.user_id === user.id) return send(res, 200, { status: 'owner', project_id: invite.project_id })
    if (args?.p_accept) {
      db.tasks_project_members.push({
        project_id: invite.project_id,
        user_id: user.id,
        role: invite.role,
        email: user.email,
        created_at: new Date().toISOString(),
      })
      invite.accepted_at = new Date().toISOString()
      return send(res, 200, { status: 'accepted', project_id: invite.project_id })
    }
    return send(res, 200, { status: 'ok', project_name: project?.name, role: invite.role })
  }

  if (!user) return forbidden()

  if (name === 'tasks_share_create_invite') {
    if (roleIn(args.p_project_id, user.id) !== 'owner') return forbidden()
    const email = String(args.p_email || '').trim().toLowerCase()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail(res, 400, 'tasks_share:invalid_email', '22023')
    if (email === user.email) return fail(res, 400, 'tasks_share:own_email', '22023')
    if (db.tasks_project_members.some((m) => m.project_id === args.p_project_id && m.email === email)) {
      return fail(res, 400, 'tasks_share:already_member', '22023')
    }
    const id = newId()
    const token = `mocktoken${id.replace(/-/g, '')}`
    const expires_at = new Date(Date.now() + 7 * 86400_000).toISOString()
    db.tasks_project_invites.push({
      id,
      project_id: args.p_project_id,
      email,
      role: args.p_role,
      expires_at,
      created_at: new Date().toISOString(),
      accepted_at: null,
      revoked_at: null,
    })
    invitesByToken.set(token, id)
    return send(res, 200, { token, expires_at })
  }

  if (name === 'tasks_share_set_role' || name === 'tasks_share_revoke_member') {
    if (roleIn(args.p_project_id, user.id) !== 'owner') return forbidden()
    const same = (m: Row) => m.project_id === args.p_project_id && m.user_id === args.p_user_id
    if (name === 'tasks_share_set_role') {
      for (const m of db.tasks_project_members.filter(same)) m.role = args.p_role
    } else {
      db.tasks_project_members = db.tasks_project_members.filter((m) => !same(m))
    }
    return send(res, 204)
  }

  if (name === 'tasks_share_revoke_invite') {
    const invite = db.tasks_project_invites.find((i) => i.id === args.p_invite_id)
    if (!invite || roleIn(invite.project_id, user.id) !== 'owner') return forbidden()
    invite.revoked_at = new Date().toISOString()
    return send(res, 204)
  }

  return fail(res, 404, `function ${name} does not exist`, 'PGRST202')
}

// ── HTTP ─────────────────────────────────────────────────────────────────────

async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url || '/', 'http://mock')
  const path = url.pathname
  const body = req.method === 'GET' || req.method === 'HEAD' ? null : await readBody(req)

  if (path === '/reset') {
    db = seed()
    invitesByToken.clear()
    return send(res, 200, { ok: true })
  }

  // Signs the browser into a synthetic account without typing anything.
  if (path === '/login') {
    const who = (url.searchParams.get('as') || 'owner') as keyof typeof USERS
    const user = USERS[who] ?? USERS.owner
    const next = url.searchParams.get('next') || '/'
    res.setHeader('Content-Type', 'text/html; charset=utf-8')
    const session = JSON.stringify(sessionFor(user))
    return res.end(
      `<!doctype html><meta charset="utf-8"><title>mock login</title><script>localStorage.setItem('sb-localhost-auth-token', ${JSON.stringify(
        session
      )});location.replace(${JSON.stringify(next.startsWith('/') ? next : '/')})</script>`
    )
  }

  if (path === '/auth/v1/token') {
    const grant = url.searchParams.get('grant_type')
    const user =
      grant === 'refresh_token'
        ? Object.values(USERS).find((u) => `refresh-${u.id}` === body?.refresh_token)
        : Object.values(USERS).find((u) => u.email === body?.email && body?.password === MOCK_PASSWORD)
    if (!user) return send(res, 400, { error: 'invalid_grant', error_description: 'Invalid login credentials', msg: 'Invalid login credentials' })
    return send(res, 200, sessionFor(user))
  }
  if (path === '/auth/v1/user') {
    const user = currentUser(req)
    return user ? send(res, 200, userObject(user)) : fail(res, 401, 'not authenticated')
  }
  if (path === '/auth/v1/logout') return send(res, 204)
  if (path === '/auth/v1/recover') return send(res, 200, {})

  if (path.startsWith('/rest/v1/rpc/')) return handleRpc(req, res, path.slice('/rest/v1/rpc/'.length), body)
  if (path.startsWith('/rest/v1/')) return handleRest(req, res, path.slice('/rest/v1/'.length), url.searchParams, body)

  return fail(res, 501, 'not available on the mock stand')
}

export function mockSupabase(): Plugin {
  return {
    name: 'mock-supabase',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(MOCK_PREFIX, (req, res) => {
        handle(req, res).catch((error) => fail(res, 500, String(error)))
      })
    },
  }
}
