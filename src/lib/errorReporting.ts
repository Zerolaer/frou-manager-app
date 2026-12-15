/**
 * Production error reporting (Sentry). Off unless VITE_SENTRY_DSN is set at build time.
 *
 * - The SDK is loaded lazily after startup so it does not weigh on the first paint;
 *   errors raised before it loads are buffered and sent once it is ready.
 * - Privacy: no default PII, no IP, no request bodies; the user is identified by id only.
 *   Task / note / finance content is never attached on purpose — keep `context` small.
 */
type SentryClient = typeof import('./sentryClient')

const DSN = (import.meta.env.VITE_SENTRY_DSN as string | undefined)?.trim()
const MAX_BUFFER = 50

type Pending =
  | { kind: 'exception'; error: unknown; context?: Record<string, unknown> }
  | { kind: 'message'; message: string; context?: Record<string, unknown> }

let sentry: SentryClient | null = null
let loading = false
const buffer: Pending[] = []
let pendingUserId: string | null | undefined

export function isErrorReportingEnabled(): boolean {
  return !!DSN && import.meta.env.PROD
}

function scrubEmails(text: string): string {
  return text.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
}

function send(item: Pending) {
  if (!sentry) return
  const extra = item.context ? { extra: item.context } : undefined
  if (item.kind === 'exception') sentry.captureException(item.error, extra)
  else sentry.captureMessage(item.message, { level: 'error', ...extra })
}

export async function initErrorReporting(): Promise<void> {
  if (!isErrorReportingEnabled() || sentry || loading) return
  loading = true
  try {
    const Sentry = await import('./sentryClient')
    Sentry.init({
      dsn: DSN,
      environment: import.meta.env.MODE,
      release: (import.meta.env.VITE_APP_VERSION as string | undefined) || undefined,
      sendDefaultPii: false,
      // Errors only; no tracing / replay (cost + privacy).
      tracesSampleRate: 0,
      normalizeDepth: 3,
      maxBreadcrumbs: 30,
      // window.onerror / unhandledrejection already flow through logger (monitoring.ts),
      // which also buffers the ones raised before this SDK loads — avoid double reports.
      integrations: (defaults) => defaults.filter((i) => i.name !== 'GlobalHandlers'),
      ignoreErrors: [
        'ResizeObserver loop limit exceeded',
        'ResizeObserver loop completed with undelivered notifications',
        'Non-Error promise rejection captured',
      ],
      beforeSend(event) {
        if (event.user) event.user = { id: event.user.id }
        if (event.request) {
          delete event.request.cookies
          delete event.request.headers
          delete event.request.data
          if (event.request.url) event.request.url = event.request.url.split('#')[0].split('?')[0]
        }
        if (event.message) event.message = scrubEmails(event.message)
        for (const ex of event.exception?.values ?? []) {
          if (ex.value) ex.value = scrubEmails(ex.value)
        }
        return event
      },
      beforeBreadcrumb(crumb) {
        // URLs of Supabase calls carry query filters with ids/emails; keep only the path.
        if (crumb.data && typeof crumb.data.url === 'string') {
          crumb.data.url = crumb.data.url.split('?')[0]
        }
        if (crumb.message) crumb.message = scrubEmails(crumb.message)
        return crumb
      },
    })
    sentry = Sentry
    if (pendingUserId !== undefined) Sentry.setUser(pendingUserId ? { id: pendingUserId } : null)
    for (const item of buffer.splice(0)) send(item)
  } catch {
    // Reporting must never break the app.
  } finally {
    loading = false
  }
}

/** Associate subsequent reports with a user id (or clear it on sign-out). */
export function setErrorReportingUser(userId: string | null): void {
  if (!isErrorReportingEnabled()) return
  pendingUserId = userId
  sentry?.setUser(userId ? { id: userId } : null)
}

/** Report an error. `context` must not contain user content. */
export function reportError(errorOrMessage: unknown, context?: Record<string, unknown>): void {
  if (!isErrorReportingEnabled()) return
  const item: Pending =
    errorOrMessage instanceof Error
      ? { kind: 'exception', error: errorOrMessage, context }
      : { kind: 'message', message: String(errorOrMessage), context }
  if (sentry) send(item)
  else if (buffer.length < MAX_BUFFER) buffer.push(item)
}
