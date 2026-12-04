#!/usr/bin/env node
// Sign in once so the local MCP server can act as you.
//   npm run mcp:login                 → email + password
//   npm run mcp:login -- --google     → Google in the browser (also --apple)
//   npm run mcp:login -- --logout     → forget the saved session
// For --google/--apple, add http://localhost:54390/callback to
// Supabase Dashboard → Authentication → URL Configuration → Redirect URLs
// (port can be changed with FROU_MCP_LOGIN_PORT).
import http from 'node:http'
import readline from 'node:readline'
import { spawn } from 'node:child_process'
import { createFrouClient, SESSION_FILE } from './session.mjs'

const args = process.argv.slice(2)
const provider = args.includes('--google') ? 'google' : args.includes('--apple') ? 'apple' : null

function ask(question, { hidden = false } = {}) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true })
    let muted = false
    // Echo nothing while the password is typed (the prompt itself is written before muting).
    rl._writeToOutput = (s) => {
      if (!muted) rl.output.write(s)
    }
    rl.question(question, (answer) => {
      rl.close()
      if (hidden) process.stdout.write('\n')
      resolve(answer.trim())
    })
    muted = hidden
  })
}

function openBrowser(url) {
  const cmd = process.platform === 'win32' ? 'cmd' : process.platform === 'darwin' ? 'open' : 'xdg-open'
  const cmdArgs = process.platform === 'win32' ? ['/c', 'start', '""', url.replace(/&/g, '^&')] : [url]
  spawn(cmd, cmdArgs, { stdio: 'ignore', detached: true }).unref()
}

async function loginWithPassword() {
  const supabase = createFrouClient()
  const email = await ask('Email: ')
  const password = await ask('Password: ', { hidden: true })
  const { data, error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) throw error
  return data.user
}

async function loginWithProvider(name) {
  const supabase = createFrouClient({ flowType: 'pkce' })
  const port = Number(process.env.FROU_MCP_LOGIN_PORT || 54390)
  const redirectTo = `http://localhost:${port}/callback`

  const codePromise = new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url, redirectTo)
      if (url.pathname !== '/callback') {
        res.writeHead(404).end()
        return
      }
      const code = url.searchParams.get('code')
      const err = url.searchParams.get('error_description') || url.searchParams.get('error')
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(code ? '<h3>Frou MCP: вход выполнен. Окно можно закрыть.</h3>' : `<h3>Ошибка входа: ${err ?? 'нет кода'}</h3>`)
      server.close()
      if (code) resolve(code)
      else reject(new Error(err || 'No auth code in callback'))
    })
    server.listen(port, '127.0.0.1')
    setTimeout(() => {
      server.close()
      reject(new Error('Timed out waiting for browser sign-in (5 min).'))
    }, 5 * 60_000).unref()
  })

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: name,
    options: { redirectTo, skipBrowserRedirect: true },
  })
  if (error) throw error
  console.log(`Opening browser for ${name} sign-in…\nIf it doesn't open, visit:\n${data.url}\n`)
  openBrowser(data.url)

  const code = await codePromise
  const { data: exchanged, error: exchangeError } = await supabase.auth.exchangeCodeForSession(code)
  if (exchangeError) throw exchangeError
  return exchanged.user
}

async function main() {
  if (args.includes('--logout')) {
    await createFrouClient().auth.signOut({ scope: 'local' })
    console.log('Signed out; local MCP session removed.')
    return
  }
  const user = provider ? await loginWithProvider(provider) : await loginWithPassword()
  console.log(`\nSigned in as ${user.email}. Session saved to ${SESSION_FILE}`)
  console.log('Restart Claude Code / Claude Desktop so the frou MCP server picks it up.')
  process.exit(0)
}

main().catch((e) => {
  console.error(`Login failed: ${e.message || e}`)
  process.exit(1)
})
