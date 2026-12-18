/**
 * Anyone can register an OAuth client with Supabase under any name and logo, so the consent screen
 * must not trust them. What matters is where the authorization code is sent: the redirect URI.
 * Known AI connectors are recognised by that host; everything else is shown as unverified.
 */
const KNOWN_CLIENTS: Array<{ hosts: string[]; name: string }> = [
  { hosts: ['chatgpt.com', 'chat.openai.com'], name: 'ChatGPT' },
  { hosts: ['claude.ai', 'claude.com'], name: 'Claude' },
]

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1'])

export type OAuthClientTrust =
  /** Redirect goes to a known AI connector's own domain. */
  | { kind: 'verified'; name: string; host: string }
  /** Redirect goes to this computer (e.g. a local MCP client). */
  | { kind: 'local'; host: string }
  /** Any other host, or no usable redirect URI. */
  | { kind: 'unverified'; host: string | null }

export function classifyOAuthRedirect(redirectUri: string | null | undefined): OAuthClientTrust {
  if (!redirectUri) return { kind: 'unverified', host: null }
  let url: URL
  try {
    url = new URL(redirectUri)
  } catch {
    return { kind: 'unverified', host: null }
  }
  const host = url.hostname.toLowerCase()
  if (LOCAL_HOSTS.has(host) && (url.protocol === 'http:' || url.protocol === 'https:')) {
    return { kind: 'local', host: url.host }
  }
  if (url.protocol !== 'https:') return { kind: 'unverified', host: url.host || url.protocol }
  for (const client of KNOWN_CLIENTS) {
    if (client.hosts.some((known) => host === known || host.endsWith(`.${known}`))) {
      return { kind: 'verified', name: client.name, host }
    }
  }
  return { kind: 'unverified', host }
}
