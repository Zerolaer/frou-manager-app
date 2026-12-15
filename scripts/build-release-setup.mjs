#!/usr/bin/env node
// Builds scripts/00-release-setup.sql from supabase/migrations — the one-shot, idempotent schema
// setup for the Supabase SQL Editor. supabase/migrations is the only source of truth: never edit
// 00-release-setup.sql by hand, run `npm run db:bundle` after adding a migration.
//
//   node scripts/build-release-setup.mjs          # write the bundle
//   node scripts/build-release-setup.mjs --check  # exit 1 if the bundle is stale (CI)
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const migrationsDir = join(root, 'supabase', 'migrations')
const outFile = join(root, 'scripts', '00-release-setup.sql')

// Superseded by 20261004180000_canonical_schema.sql, which recreates the same objects idempotently.
// (This one uses bare CREATE POLICY, so it cannot run twice.)
const SKIP = new Set(['20260430120000_canvas_projects.sql'])

const files = readdirSync(migrationsDir)
  .filter((f) => f.endsWith('.sql') && !SKIP.has(f))
  .sort()

const header = `-- ─────────────────────────────────────────────────────────────────────────────
-- FROVO Manager — release setup (GENERATED — do not edit by hand)
-- ─────────────────────────────────────────────────────────────────────────────
-- Built by scripts/build-release-setup.mjs from supabase/migrations (the source of truth).
-- Idempotent: safe to run again on a database that already has some or all of it.
--
-- Preferred: \`supabase db push\` (tracks applied migrations).
-- Alternative: Supabase Dashboard → SQL Editor → paste this whole file → Run.
--
-- Included migrations, in order:
${files.map((f) => `--   • ${f}`).join('\n')}
-- ─────────────────────────────────────────────────────────────────────────────
`

const body = files
  .map((f) => {
    const sql = readFileSync(join(migrationsDir, f), 'utf8').replace(/\r\n/g, '\n').trimEnd()
    return `\n-- ═════════════════════════════════════════════════════════════════════════════\n-- ${f}\n-- ═════════════════════════════════════════════════════════════════════════════\n\n${sql}\n`
  })
  .join('')

const bundle = header + body

if (process.argv.includes('--check')) {
  const current = existsSync(outFile) ? readFileSync(outFile, 'utf8').replace(/\r\n/g, '\n') : ''
  if (current !== bundle) {
    console.error('scripts/00-release-setup.sql is out of date. Run: npm run db:bundle')
    process.exit(1)
  }
  console.log('scripts/00-release-setup.sql is up to date')
} else {
  writeFileSync(outFile, bundle)
  console.log(`Wrote scripts/00-release-setup.sql from ${files.length} migrations`)
}
