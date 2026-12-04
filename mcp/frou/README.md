# Frou MCP (local)

Local MCP server that lets Claude manage Frou Manager projects and kanban tasks as you.
All requests go through Supabase with your own session, so RLS limits it to your data.

## 1. Sign in (once)

```powershell
npm run mcp:login
```

Email + password. For Google/Apple accounts use `npm run mcp:login -- --google` (or `--apple`);
this needs `http://localhost:54390/callback` added in Supabase Dashboard → Authentication →
URL Configuration → Redirect URLs.

The session is stored in `%USERPROFILE%\.frou-mcp\session.json` (outside the repo) and refreshes itself.
Sign out: `npm run mcp:login -- --logout`.

## 2. Connect

**Claude Code** — `.mcp.json` in the repo root registers the `frou` server. Open a new session in this
folder and approve the server when asked.

**Claude Desktop** — add to `%APPDATA%\Claude\claude_desktop_config.json` and restart:

```json
{
  "mcpServers": {
    "frou": {
      "command": "node",
      "args": ["C:\\Users\\frovs\\Desktop\\PROJECTS-2026\\frou-manager-app\\mcp\\frou\\server.mjs"]
    }
  }
}
```

## Tools

| Tool | What it does |
|---|---|
| `whoami` | which account the server acts as |
| `list_projects` | projects with task counts per column |
| `get_project` | project board: tasks grouped by `backlog / todo / in_progress / done` |
| `create_project` | new project |
| `create_tasks` | batch-create tasks (column, priority, tag, date, checklist) |
| `update_task` | edit / move between columns or projects (`done` also completes the task) |

Tool code is shared with the remote server: `supabase/functions/_shared/frou-mcp/tools.mjs`.

---

# Remote MCP (ChatGPT, claude.ai)

```
ChatGPT / Claude ──HTTPS──► Edge Function `mcp` ──(user token, RLS)──► Supabase
        │                         ▲
        └── OAuth 2.1 (Supabase Auth) ── consent page /oauth/consent in the app
```

- Endpoint: `https://anugfsevzdpsehfzflji.supabase.co/functions/v1/mcp`
- Code: `supabase/functions/mcp/index.ts` → `supabase/functions/_shared/frou-mcp/http.mjs`
- Consent page: `src/pages/OAuthConsent.tsx` (route `/oauth/consent`)
- Stateless Streamable HTTP; each request is validated with `auth.getClaims` and runs as that user.

## One-time setup (Supabase Dashboard)

1. **Authentication → OAuth Server**: enable; *Authorization Path* = `/oauth/consent`;
   turn on *Dynamic client registration* (ChatGPT and Claude register themselves).
2. **Authentication → URL Configuration → Site URL**: the production app URL (the consent page lives there).
3. **Settings → JWT Keys**: migrate to asymmetric keys (ECC/RSA). Recommended: tokens are verified locally
   and OIDC `openid` scope works only with asymmetric keys.
4. Deploy the frontend (so `/oauth/consent` exists in production).
5. Deploy the function:

   ```powershell
   npx supabase functions deploy mcp --no-verify-jwt
   ```

   Optional secrets for a custom domain: `MCP_PUBLIC_SUPABASE_URL`, `MCP_RESOURCE_URL`, `MCP_AUTH_ISSUER`.

## Connect

- **claude.ai / Claude Desktop**: Settings → Connectors → *Add custom connector* → the endpoint URL.
- **ChatGPT**: Settings → Apps & Connectors → Advanced → *Developer mode* on → *Create* connector →
  the endpoint URL, authentication *OAuth*.
- **Claude Code** (remote instead of local): `claude mcp add --transport http frou <endpoint URL>`.

Each client opens the Frou sign-in + consent page once. Access can be revoked by removing the connector.
