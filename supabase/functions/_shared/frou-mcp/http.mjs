// Remote MCP endpoint (Streamable HTTP, stateless) for Frou Manager, as a fetch-style handler.
// Runtime-agnostic: the Edge Function (Deno) and the local Node test harness inject the libraries.
//
// Auth: Supabase Auth is the OAuth 2.1 authorization server. Clients (ChatGPT, Claude) discover it via
// Protected Resource Metadata served here, sign the user in through /oauth/consent in the app, and then
// call this endpoint with the user's access token. Every DB query runs with that token, so RLS applies.
import { registerFrouTools, SERVER_INFO, SERVER_INSTRUCTIONS } from './tools.mjs'

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers':
    'authorization, content-type, accept, mcp-protocol-version, mcp-session-id, last-event-id',
  'Access-Control-Expose-Headers': 'mcp-session-id, www-authenticate',
}

function withCors(res) {
  const headers = new Headers(res.headers)
  for (const [k, v] of Object.entries(CORS_HEADERS)) headers.set(k, v)
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers })
}

function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS, ...extraHeaders },
  })
}

/**
 * @param deps.McpServer, deps.Transport  MCP SDK classes (McpServer, WebStandardStreamableHTTPServerTransport)
 * @param deps.z             zod
 * @param deps.createClient  supabase-js createClient
 * @param deps.supabaseUrl   Supabase API URL used for DB/auth calls from this function
 * @param deps.anonKey       Supabase anon (publishable) key
 * @param deps.resourceUrl   public URL of this MCP endpoint, e.g. https://<ref>.supabase.co/functions/v1/mcp
 * @param deps.issuer        public Auth issuer, e.g. https://<ref>.supabase.co/auth/v1
 * @param deps.log           optional (msg) => void
 * @param deps.checkRateLimit optional async (userId) => null when allowed, or
 *                           { retryAfterSeconds, message } when the user is over the limit
 */
export function createFrouMcpHandler(deps) {
  const { McpServer, Transport, z, createClient, supabaseUrl, anonKey, resourceUrl, issuer } = deps
  const log = deps.log ?? (() => {})
  const resourceMetadataUrl = `${resourceUrl}/.well-known/oauth-protected-resource`

  const unauthorized = (description) =>
    json({ error: 'invalid_token', error_description: description }, 401, {
      'WWW-Authenticate': `Bearer resource_metadata="${resourceMetadataUrl}"${
        description ? `, error="invalid_token", error_description="${description.replace(/"/g, "'")}"` : ''
      }`,
    })

  return async function handle(req) {
    const { pathname } = new URL(req.url)

    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS })

    // RFC 9728 Protected Resource Metadata: tells the client which authorization server to use.
    if (pathname.endsWith('/oauth-protected-resource')) {
      return json({
        resource: resourceUrl,
        authorization_servers: [issuer],
        bearer_methods_supported: ['header'],
        scopes_supported: ['email', 'profile'],
        resource_name: 'Frou Manager',
      })
    }

    const auth = req.headers.get('authorization') || ''
    const token = auth.match(/^Bearer\s+(.+)$/i)?.[1]
    if (!token) return unauthorized('')

    const supabase = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    })

    // Verifies signature (JWKS for asymmetric keys, Auth server otherwise) and expiry.
    const { data: claimsData, error: claimsError } = await supabase.auth.getClaims(token)
    const claims = claimsData?.claims
    if (claimsError || !claims?.sub || claims.role !== 'authenticated') {
      return unauthorized(claimsError?.message || 'Token is not a signed-in user token')
    }
    const user = { id: claims.sub, email: claims.email }
    log(`mcp ${req.method} user=${user.id} client=${claims.client_id ?? '-'}`)

    if (deps.checkRateLimit) {
      const limited = await deps.checkRateLimit(user.id)
      if (limited) {
        log(`mcp rate limited user=${user.id}`)
        return json(
          {
            jsonrpc: '2.0',
            error: { code: -32000, message: limited.message },
            id: null,
          },
          429,
          { 'Retry-After': String(limited.retryAfterSeconds) },
        )
      }
    }

    const server = new McpServer(SERVER_INFO, { instructions: SERVER_INSTRUCTIONS })
    registerFrouTools(server, { supabase, getUser: async () => user, z })

    // Stateless: a fresh server + transport per request, JSON responses (no long-lived SSE on Edge).
    const transport = new Transport({ sessionIdGenerator: undefined, enableJsonResponse: true })
    await server.connect(transport)
    try {
      return withCors(await transport.handleRequest(req))
    } finally {
      // Response body is fully buffered in JSON mode, so closing here is safe.
      server.close().catch(() => {})
    }
  }
}
