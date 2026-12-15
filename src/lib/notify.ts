/**
 * Minimal app-wide notices for failures the user must know about (a save that didn't happen).
 * `notifyError(text)` from anywhere; <Toaster /> in App renders them.
 */
export type Notice = { id: number; kind: 'error' | 'info'; message: string }

const NOTICE_TTL_MS = 6000
const MAX_NOTICES = 3

let notices: Notice[] = []
let nextId = 1
const listeners = new Set<() => void>()

function emit() {
  for (const l of listeners) l()
}

export function subscribeNotices(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getNotices(): Notice[] {
  return notices
}

export function dismissNotice(id: number): void {
  const next = notices.filter((n) => n.id !== id)
  if (next.length === notices.length) return
  notices = next
  emit()
}

function push(kind: Notice['kind'], message: string): number {
  // The same message twice in a row (a retry that failed again) shows once
  const existing = notices.find((n) => n.message === message && n.kind === kind)
  if (existing) return existing.id
  const id = nextId++
  notices = [...notices, { id, kind, message }].slice(-MAX_NOTICES)
  emit()
  setTimeout(() => dismissNotice(id), NOTICE_TTL_MS)
  return id
}

export function notifyError(message: string): number {
  return push('error', message)
}

export function notifyInfo(message: string): number {
  return push('info', message)
}
