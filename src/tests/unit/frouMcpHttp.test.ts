// Remote MCP endpoint: the per-user rate limit runs after the token is verified.
import { describe, expect, it, vi } from 'vitest'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { z } from 'zod'
import { createFrouMcpHandler } from '../../../supabase/functions/_shared/frou-mcp/http.mjs'

function handler(checkRateLimit: (userId: string) => Promise<unknown>, validToken = true) {
  return createFrouMcpHandler({
    McpServer,
    Transport: WebStandardStreamableHTTPServerTransport,
    z,
    createClient: () => ({
      auth: {
        getClaims: async () =>
          validToken
            ? { data: { claims: { sub: 'user-1', role: 'authenticated' } }, error: null }
            : { data: null, error: new Error('bad token') },
      },
    }),
    supabaseUrl: 'https://example.test',
    anonKey: 'anon',
    resourceUrl: 'https://example.test/functions/v1/mcp',
    issuer: 'https://example.test/auth/v1',
    checkRateLimit,
  })
}

const initialize = () =>
  new Request('https://example.test/functions/v1/mcp', {
    method: 'POST',
    headers: {
      authorization: 'Bearer token',
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '0' } },
    }),
  })

describe('remote MCP rate limit', () => {
  it('answers 429 with Retry-After when the user is over the limit', async () => {
    const check = vi.fn(async () => ({ retryAfterSeconds: 60, message: 'Too many requests.' }))
    const res = await handler(check)(initialize())
    expect(check).toHaveBeenCalledWith('user-1')
    expect(res.status).toBe(429)
    expect(res.headers.get('Retry-After')).toBe('60')
    expect((await res.json()).error.message).toBe('Too many requests.')
  })

  it('serves the request when the user is within the limit', async () => {
    const res = await handler(async () => null)(initialize())
    expect(res.status).toBe(200)
  })

  it('does not count requests with an invalid token', async () => {
    const check = vi.fn(async () => null)
    const res = await handler(check, false)(initialize())
    expect(res.status).toBe(401)
    expect(check).not.toHaveBeenCalled()
  })
})
