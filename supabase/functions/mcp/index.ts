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
