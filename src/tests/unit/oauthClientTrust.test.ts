import { describe, expect, it } from 'vitest'
import { classifyOAuthRedirect } from '@/lib/oauthClientTrust'

describe('classifyOAuthRedirect', () => {
  it('recognises ChatGPT and Claude by the redirect host, not the registered name', () => {
    expect(classifyOAuthRedirect('https://chatgpt.com/connector_platform_oauth_redirect')).toMatchObject({
      kind: 'verified',
      name: 'ChatGPT',
    })
    expect(classifyOAuthRedirect('https://claude.ai/api/mcp/auth_callback')).toMatchObject({
      kind: 'verified',
      name: 'Claude',
    })
  })

  it('flags look-alike and non-https hosts as unverified', () => {
    expect(classifyOAuthRedirect('https://chatgpt.com.evil.example/cb')).toEqual({
      kind: 'unverified',
      host: 'chatgpt.com.evil.example',
    })
    expect(classifyOAuthRedirect('https://evilchatgpt.com/cb').kind).toBe('unverified')
    expect(classifyOAuthRedirect('http://claude.ai/cb').kind).toBe('unverified')
    expect(classifyOAuthRedirect('myapp://callback').kind).toBe('unverified')
    expect(classifyOAuthRedirect(undefined)).toEqual({ kind: 'unverified', host: null })
    expect(classifyOAuthRedirect('not a url')).toEqual({ kind: 'unverified', host: null })
  })

  it('labels localhost redirects as a program on this computer', () => {
    expect(classifyOAuthRedirect('http://localhost:6274/oauth/callback')).toEqual({ kind: 'local', host: 'localhost:6274' })
    expect(classifyOAuthRedirect('http://127.0.0.1:33418/callback').kind).toBe('local')
  })
})
