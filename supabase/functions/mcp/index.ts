// Remote MCP server for Frou Manager (ChatGPT / claude.ai custom connectors).
// Endpoint: https://<project-ref>.supabase.co/functions/v1/mcp
// Needs verify_jwt = false (config.toml): OAuth discovery and the 401 challenge must reach this code;
// the handler validates the user's token itself.
import { McpServer } from 'npm:@modelcontextprotocol/sdk@1.32.2/server/mcp.js'
import { WebStandardStreamableHTTPServerTransport } from 'npm:@modelcontextprotocol/sdk@1.32.2/server/webStandardStreamableHttp.js'
import { z } from 'npm:zod@4.6.7'
import { createClient } from 'npm:@supabase/supabase-js@2.89.0'
import { createFrouMcpHandler } from '../_shared/frou-mcp/http.mjs'

const supabaseUrl = Deno.env.get('SUPABASE_URL')!
const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
// Public URLs as clients see them. Defaults fit the hosted project; override for custom domains or tunnels.
const publicBase = (Deno.env.get('MCP_PUBLIC_SUPABASE_URL') || supabaseUrl).replace(/\/$/, '')
const resourceUrl = Deno.env.get('MCP_RESOURCE_URL') || `${publicBase}/functions/v1/mcp`
const issuer = Deno.env.get('MCP_AUTH_ISSUER') || `${publicBase}/auth/v1`

// Durable per-user rate limit (public.mcp_consume_rate, migration 20261218120000_mcp_rate_limit.sql).
// Secrets (optional): MCP_RATE_PER_MINUTE (default 120), MCP_RATE_PER_DAY (default 5000).
function envInt(name: string, fallback: number): number {
  const raw = Deno.env.get(name)
  const n = raw ? Number.parseInt(raw, 10) : NaN
  return Number.isFinite(n) && n >= 0 ? n : fallback
}
const perMinute = envInt('MCP_RATE_PER_MINUTE', 120)
const perDay = envInt('MCP_RATE_PER_DAY', 5000)
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
const rateClient = serviceRoleKey
  ? createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    })
  : null

async function checkRateLimit(userId: string) {
  if (!rateClient) {
    console.error('mcp: SUPABASE_SERVICE_ROLE_KEY is not available, rate limit disabled')
    return null
  }
  const { data, error } = await rateClient.rpc('mcp_consume_rate', {
    p_user_id: userId,
    p_per_minute: perMinute,
    p_per_day: perDay,
  })
  if (error) {
    // Fail open: every tool call still runs under the user's own RLS, so a missing counter table
    // should not take the connector down. The error is logged for the operator.
    console.error('mcp_consume_rate failed:', error.message ?? error)
    return null
  }
  if (data === 'minute_limit') {
    return { retryAfterSeconds: 60, message: 'Too many requests. Wait a minute and try again.' }
  }
  if (data === 'day_limit') {
    return { retryAfterSeconds: 3600, message: 'Daily request limit reached. Try again tomorrow.' }
  }
  return null
}

const handle = createFrouMcpHandler({
  McpServer,
  Transport: WebStandardStreamableHTTPServerTransport,
  z,
  createClient,
  supabaseUrl,
  anonKey,
  resourceUrl,
  issuer,
  log: (msg: string) => console.log(msg),
  checkRateLimit,
})

Deno.serve(async (req) => {
  try {
    return await handle(req)
  } catch (e) {
    console.error('mcp handler error', e)
    return new Response(JSON.stringify({ error: 'internal_error' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    })
  }
})
