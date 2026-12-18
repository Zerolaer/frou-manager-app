// Fails CI when the JavaScript a first visit downloads grows past the budget.
// Counts the entry script and every chunk index.html preloads, gzipped, as the browser gets them.
// Usage: node scripts/check-bundle-size.mjs  (after `npm run build`)
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

const BUDGET = {
  initialGzipKB: 340, // entry + preloaded chunks
  largestLazyChunkGzipKB: 60, // any chunk loaded later (a page, an editor)
}

const dist = path.resolve('dist')
const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8')
const initial = new Set(
  [...html.matchAll(/<(?:script|link)[^>]+(?:src|href)="\/?(assets\/[^"]+\.js)"/g)].map((m) => m[1])
)
const gz = (file) => zlib.gzipSync(fs.readFileSync(path.join(dist, file)), { level: 9 }).length / 1024

let initialKB = 0
for (const file of initial) initialKB += gz(file)
const lazy = fs
  .readdirSync(path.join(dist, 'assets'))
  .filter((f) => f.endsWith('.js') && !initial.has(`assets/${f}`))
  .map((f) => ({ file: f, kb: gz(`assets/${f}`) }))
  .sort((a, b) => b.kb - a.kb)

console.log(`Initial JS: ${initialKB.toFixed(1)} KB gzip in ${initial.size} files (budget ${BUDGET.initialGzipKB})`)
console.log(`Largest lazy chunks: ${lazy.slice(0, 5).map((c) => `${c.file} ${c.kb.toFixed(1)}`).join(', ')}`)

const errors = []
if (initial.size === 0) errors.push('index.html references no scripts: did the build run?')
if (initialKB > BUDGET.initialGzipKB) errors.push(`initial JS ${initialKB.toFixed(1)} KB > ${BUDGET.initialGzipKB} KB`)
for (const c of lazy) {
  if (c.kb > BUDGET.largestLazyChunkGzipKB) errors.push(`${c.file} ${c.kb.toFixed(1)} KB > ${BUDGET.largestLazyChunkGzipKB} KB`)
}
if (errors.length) {
  console.error(`Bundle over budget:\n  ${errors.join('\n  ')}`)
  process.exit(1)
}
console.log('Bundle within budget.')
