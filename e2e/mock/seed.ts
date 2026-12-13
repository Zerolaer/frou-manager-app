/**
 * Synthetic data for the local mock stand. Nothing here is real: the accounts,
 * names and amounts exist only in the dev server's memory.
 */

export type Row = Record<string, any>
export type Db = Record<string, Row[]>

export const MOCK_PASSWORD = 'mock-password-123'

export const USERS = {
  owner: { id: '11111111-1111-4111-8111-111111111111', email: 'owner@example.test' },
  editor: { id: '22222222-2222-4222-8222-222222222222', email: 'editor@example.test' },
  viewer: { id: '33333333-3333-4333-8333-333333333333', email: 'viewer@example.test' },
} as const

const OWNER = USERS.owner.id

export const IDS = {
  projectWork: 'a0000000-0000-4000-8000-000000000001',
  projectLong: 'a0000000-0000-4000-8000-000000000002',
  projectShared: 'a0000000-0000-4000-8000-000000000003',
  projectReadOnly: 'a0000000-0000-4000-8000-000000000004',
  canvas: 'c0000000-0000-4000-8000-000000000001',
}

function pad(n: number) {
  return String(n).padStart(2, '0')
}

export function dayOffset(offset: number): string {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function seed(): Db {
  const now = new Date().toISOString()
  const year = new Date().getFullYear()
  const month = new Date().getMonth() + 1

  const project = (id: string, user_id: string, name: string, color: string, position: number) => ({
    id,
    user_id,
    name,
    color,
    position,
    created_at: now,
  })

  let n = 0
  const task = (patch: Row): Row => {
    n += 1
    return {
      id: `b0000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
      user_id: OWNER,
      created_by: OWNER,
      project_id: IDS.projectWork,
      parent_task_id: null,
      recurring_task_id: null,
      title: 'Task',
      description: '',
      date: dayOffset(0),
      start_date: null,
      due_date: null,
      position: n,
      priority: 'normal',
      tag: '',
      scheduled_time: null,
      todos: [],
      status: 'open',
      board_status: null,
      board_position: null,
      created_at: now,
      updated_at: now,
      ...patch,
    }
  }

  const category = (suffix: number, name: string, type: 'income' | 'expense', parent_id: string | null) => ({
    id: `d0000000-0000-4000-8000-${String(suffix).padStart(12, '0')}`,
    user_id: OWNER,
    parent_id,
    name,
    type,
    created_at: new Date(2026, 0, suffix).toISOString(),
  })

  const categories = [
    category(1, 'Salary', 'income', null),
    category(2, 'Freelance', 'income', null),
    category(3, 'Home', 'expense', null),
    category(4, 'Rent', 'expense', 'd0000000-0000-4000-8000-000000000003'),
    category(5, 'Utilities and very long subscription bundle name', 'expense', 'd0000000-0000-4000-8000-000000000003'),
    category(6, 'Food', 'expense', null),
  ]

  let e = 0
  const entry = (cat: number, m: number, amount: number, note: string, included = true) => {
    e += 1
    return {
      id: `e0000000-0000-4000-8000-${String(e).padStart(12, '0')}`,
      user_id: OWNER,
      category_id: categories[cat - 1].id,
      year,
      month: m,
      amount,
      currency: 'EUR',
      included,
      position: e,
      note,
      description: note,
      created_at: now,
    }
  }

  const entries: Row[] = []
  for (let m = 1; m <= 12; m += 1) {
    entries.push(entry(1, m, 4200, 'Monthly salary'))
    entries.push(entry(4, m, 1150, 'Flat'))
    if (m <= month) entries.push(entry(6, m, 420.5, 'Groceries'))
  }
  entries.push(entry(2, month, 900, 'Landing page'))
  entries.push(entry(5, month, 89.9, 'Internet'))
  entries.push(entry(5, month, 45, 'Cancelled plan', false))

  return {
    tasks_projects: [
      project(IDS.projectWork, OWNER, 'Studio', '#2563eb', 0),
      project(IDS.projectLong, OWNER, 'Extremely long project name that must not push the layout sideways', '#f59e0b', 1),
      project(IDS.projectShared, USERS.editor.id, 'Team launch (shared by editor account)', '#10b981', 0),
      project(IDS.projectReadOnly, USERS.viewer.id, 'Read-only roadmap (shared by viewer account)', '#8b5cf6', 0),
    ],
    tasks_project_members: [
      { project_id: IDS.projectShared, user_id: OWNER, role: 'editor', email: USERS.owner.email, created_at: now },
      { project_id: IDS.projectReadOnly, user_id: OWNER, role: 'viewer', email: USERS.owner.email, created_at: now },
      { project_id: IDS.projectWork, user_id: USERS.editor.id, role: 'editor', email: USERS.editor.email, created_at: now },
      { project_id: IDS.projectWork, user_id: USERS.viewer.id, role: 'viewer', email: USERS.viewer.email, created_at: now },
    ],
    tasks_project_invites: [],
    tasks_items: [
      task({ title: 'Prepare client proposal', priority: 'high', description: 'Scope, budget, timeline.', scheduled_time: '10:00' }),
      task({
        title: 'Review a task with a very long title that should wrap onto several lines instead of overflowing the narrow phone screen',
        priority: 'critical',
        todos: [
          { id: 'todo-1', text: 'Read the draft', done: true },
          { id: 'todo-2', text: 'Leave comments', done: false },
        ],
      }),
      task({ title: 'Send weekly report', priority: 'low', status: 'closed', board_status: 'done' }),
      task({ title: 'Book flights', date: dayOffset(1), board_status: 'backlog' }),
      task({ title: 'Design review', date: dayOffset(-1), board_status: 'in_progress' }),
      task({ title: 'Plan sprint', date: dayOffset(3), project_id: IDS.projectLong }),
      task({ title: 'Shared: write release notes', project_id: IDS.projectShared, user_id: USERS.editor.id, created_by: USERS.editor.id }),
      task({ title: 'Read-only: quarterly goals', project_id: IDS.projectReadOnly, user_id: USERS.viewer.id, created_by: USERS.viewer.id }),
    ],
    recurring_tasks: [],
    finance_categories: categories,
    finance_entries: entries,
    notes_folders: [
      { id: 'f0000000-0000-4000-8000-000000000001', user_id: OWNER, name: 'Ideas', color: '#2563eb', position: 0, created_at: now },
    ],
    notes: [
      {
        id: 'f1000000-0000-4000-8000-000000000001',
        user_id: OWNER,
        folder_id: 'f0000000-0000-4000-8000-000000000001',
        title: 'Meeting notes',
        content: 'Agenda and follow-ups.',
        pinned: true,
        created_at: now,
        updated_at: now,
      },
      {
        id: 'f1000000-0000-4000-8000-000000000002',
        user_id: OWNER,
        folder_id: null,
        title: 'Loose note without a folder and with a long heading to check wrapping',
        content: 'Body text.',
        pinned: false,
        created_at: now,
        updated_at: now,
      },
    ],
    canvas_projects: [
      {
        id: IDS.canvas,
        user_id: OWNER,
        name: 'Release plan',
        board_state: {
          nodes: [
            { id: 'n1', title: 'Research', text: 'Interview five users', x: 40, y: 40, w: 240, h: 160, kind: 'card' },
            { id: 'n2', title: 'Prototype', text: 'Clickable mobile flow', x: 340, y: 120, w: 240, h: 160, kind: 'card' },
          ],
          edges: [{ id: 'e1', from: 'n1', to: 'n2', fromSide: 'e', toSide: 'w' }],
          sections: [],
          viewport: { tx: 24, ty: 24, scale: 1 },
        },
        created_at: now,
        updated_at: now,
      },
    ],
    worklinks_groups: [
      { id: 'f2000000-0000-4000-8000-000000000001', user_id: OWNER, name: 'Studio tools', color: '#2563eb', position: 0, created_at: now },
    ],
    worklinks: [
      {
        id: 'f3000000-0000-4000-8000-000000000001',
        user_id: OWNER,
        group_id: 'f2000000-0000-4000-8000-000000000001',
        title: 'Example docs',
        url: 'https://example.com/docs',
        pinned: true,
        position: 0,
        open_count: 3,
        last_opened_at: null,
        created_at: now,
        updated_at: now,
      },
      {
        id: 'f3000000-0000-4000-8000-000000000002',
        user_id: OWNER,
        group_id: 'f2000000-0000-4000-8000-000000000001',
        title: 'Example tracker',
        url: 'https://example.org/tracker',
        pinned: false,
        position: 1,
        open_count: 0,
        last_opened_at: null,
        created_at: now,
        updated_at: now,
      },
    ],
    habits: [],
    habit_entries: [],
  }
}
