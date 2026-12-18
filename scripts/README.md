# scripts/

| File | Purpose |
|------|---------|
| `00-release-setup.sql` | Full database schema, generated from `supabase/migrations` by `npm run db:bundle`. Never edit by hand; CI checks it is up to date. |
| `build-release-setup.mjs` | The generator behind `npm run db:bundle` / `db:bundle:check`. |
| `seed-demo-data.mjs` | `npm run seed:demo`: creates a demo account with sample projects, tasks, notes and finance. |
| `_requireDemoPassword.mjs` | Reads the demo credentials from the environment. |

## Demo data

For a local or staging project only, never production:

```bash
VITE_SUPABASE_URL=... VITE_SUPABASE_ANON_KEY=... \
DEMO_EMAIL=demo@example.test DEMO_PASSWORD='<at least 12 characters>' \
npm run seed:demo
```

There is no default password: the script refuses to run without `DEMO_PASSWORD`.
Do not commit or publish the password you choose.

The old one-off SQL fixes and demo scripts were removed: some of them created a demo user with a
published password or turned off row-level security. The schema now lives only in
`supabase/migrations`.
