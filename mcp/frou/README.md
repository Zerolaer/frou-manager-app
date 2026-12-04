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

ChatGPT and claude.ai need a remote (HTTPS + OAuth) version of this server — next stage.
