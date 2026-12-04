// Shared Supabase client for the local Frou MCP server and its login script.
// The user's session lives outside the repo (~/.frou-mcp/session.json) so tokens never get committed.
// All requests run as the signed-in user, so Supabase RLS limits the server to that user's rows.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createClient } from '@supabase/supabase-js'

const here = path.dirname(fileURLToPath(import.meta.url))
const projectRoot = path.resolve(here, '..', '..')

export const SESSION_DIR = process.env.FROU_MCP_HOME || path.join(os.homedir(), '.frou-mcp')
export const SESSION_FILE = path.join(SESSION_DIR, 'session.json')

function readDotEnv(file) {
  const out = {}
  if (!fs.existsSync(file)) return out
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq < 1) continue
    let value = line.slice(eq + 1).trim()
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1)
    }
    out[line.slice(0, eq).trim()] = value
  }
  return out
}

export function loadConfig() {
  const env = { ...readDotEnv(path.join(projectRoot, '.env')), ...readDotEnv(path.join(projectRoot, '.env.local')) }
  const url = process.env.FROU_SUPABASE_URL || process.env.VITE_SUPABASE_URL || env.VITE_SUPABASE_URL
  const anonKey =
    process.env.FROU_SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY
  if (!url || !anonKey) {
    throw new Error('VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY not found (project .env or FROU_SUPABASE_* env vars).')
  }
  return { url, anonKey }
}

/** File-backed storage so supabase-js can persist and rotate the refresh token between runs. */
function fileStorage() {
  const read = () => {
    try {
      return JSON.parse(fs.readFileSync(SESSION_FILE, 'utf8'))
    } catch {
      return {}
    }
  }
  const write = (data) => {
    fs.mkdirSync(SESSION_DIR, { recursive: true, mode: 0o700 })
    fs.writeFileSync(SESSION_FILE, JSON.stringify(data, null, 2), { mode: 0o600 })
  }
  return {
    getItem: (key) => read()[key] ?? null,
    setItem: (key, value) => write({ ...read(), [key]: value }),
    removeItem: (key) => {
      const data = read()
      delete data[key]
      write(data)
    },
  }
}

export function createFrouClient({ flowType = 'implicit' } = {}) {
  const { url, anonKey } = loadConfig()
  return createClient(url, anonKey, {
    auth: {
      storage: fileStorage(),
      storageKey: 'frou-mcp-auth',
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      flowType,
    },
  })
}

/** Returns the signed-in user or throws a message that tells the user how to log in. */
export async function requireUser(supabase) {
  const { data: sessionData } = await supabase.auth.getSession()
  if (!sessionData.session) {
    throw new Error('Not signed in. Run `npm run mcp:login` in the frou-manager-app folder, then retry.')
  }
  const { data, error } = await supabase.auth.getUser()
  if (error || !data.user) {
    throw new Error(`Session expired or invalid (${error?.message ?? 'no user'}). Run \`npm run mcp:login\` again.`)
  }
  return data.user
}
