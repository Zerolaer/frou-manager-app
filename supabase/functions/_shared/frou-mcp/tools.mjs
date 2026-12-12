// Frou Manager MCP tools, shared by the local stdio server (mcp/frou/server.mjs, Node)
// and the remote server (supabase/functions/mcp, Deno). Plain JS with relative imports only so both runtimes
// load it; dependencies are injected. `supabase` must carry the user's session so RLS scopes every query.
import { READ } from './util.mjs'
import { registerTaskTools } from './tasks.mjs'
import { registerWorklinkTools } from './worklinks.mjs'
import { registerNoteTools } from './notes.mjs'
import { registerFinanceTools } from './finance.mjs'
import { registerCanvasTools } from './canvas.mjs'

export const SERVER_INFO = { name: 'frou-manager', version: '0.3.0' }

export const SERVER_INSTRUCTIONS = [
  'Frou Manager: personal planner with Tasks, Finance, Notes, Canvas and Work Links tabs.',
  'Always look up existing items (list_*/get_*) before creating, to reuse them and avoid duplicates; never guess ids.',
  'Delete tools are permanent: call them only when the user explicitly asked to delete, and say what will be removed first if it is more than what they named.',
  'Tasks belong to projects and sit on a kanban board: backlog | todo | in_progress | done.',
  'Finance is a yearly grid: categories (rows, at most parent + child) by month. A cell holds entries (amount, currency, note, included). Only leaf categories hold entries; only included entries count; totals are in EUR. Use get_finance_overview for summaries and get_finance_entries for details.',
  'Work Links: groups (usually one per project) holding links.',
  'Canvas: before building or changing a diagram call canvas_guide. You describe cards, connections and groups; the server computes the layout.',
].join(' ')

/**
 * @param server  McpServer instance
 * @param deps.supabase  supabase-js client acting as the user
 * @param deps.getUser   async () => user ({ id, email }); throws if not authenticated
 * @param deps.z         zod
 * @param deps.fetch     optional, used for exchange rates
 */
export function registerFrouTools(server, { supabase, getUser, z, fetch: fetchImpl = globalThis.fetch }) {
  const ok = (data) => ({ content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] })
  const fail = (message) => ({ content: [{ type: 'text', text: `Error: ${message}` }], isError: true })

  /** Register a tool: ensure a session, turn thrown errors into MCP tool errors. */
  const tool = (name, { title, description, input = {}, annotations }, handler) => {
    server.registerTool(name, { title, description, inputSchema: input, annotations }, async (args) => {
      try {
        const user = await getUser()
        return ok(await handler(args, user))
      } catch (e) {
        return fail(e?.message || String(e))
      }
    })
  }

  const ctx = { tool, supabase, z, fetch: fetchImpl }

  tool('whoami', { title: 'Current user', description: 'Show which Frou account this server acts as.', annotations: READ }, async (_args, user) => ({
    id: user.id,
    email: user.email,
  }))

  registerTaskTools(ctx)
  registerWorklinkTools(ctx)
  registerNoteTools(ctx)
  registerFinanceTools(ctx)
  registerCanvasTools(ctx)
}
