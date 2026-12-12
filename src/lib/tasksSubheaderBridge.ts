/**
 * Single callback slot for Tasks page subheader actions (no window events — avoids duplicate listeners / stacked handlers).
 */
export type TasksSubheaderHandler = (action: string) => void

let handler: TasksSubheaderHandler | null = null

export function registerTasksSubheaderHandler(next: TasksSubheaderHandler | null): void {
  handler = next
}

export function dispatchTasksSubheaderAction(action: string): void {
  handler?.(action)
}

/* ── Current board view (week calendar vs kanban), read by the subheader toggle ── */

export type TasksViewMode = 'week' | 'kanban'

let viewMode: TasksViewMode = 'week'
const viewModeListeners = new Set<() => void>()

export function setTasksViewModeSnapshot(next: TasksViewMode): void {
  if (viewMode === next) return
  viewMode = next
  viewModeListeners.forEach((l) => l())
}

export function getTasksViewModeSnapshot(): TasksViewMode {
  return viewMode
}

export function subscribeTasksViewMode(listener: () => void): () => void {
  viewModeListeners.add(listener)
  return () => {
    viewModeListeners.delete(listener)
  }
}

/* ── Access to the active project, so the subheader only offers allowed actions ── */

/** 'all' = no single project; 'owner' = own project; otherwise the role in a shared one. */
export type TasksProjectAccess = 'all' | 'owner' | 'editor' | 'viewer'

let projectAccess: TasksProjectAccess = 'all'
const accessListeners = new Set<() => void>()

export function setTasksAccessSnapshot(next: TasksProjectAccess): void {
  if (projectAccess === next) return
  projectAccess = next
  accessListeners.forEach((l) => l())
}

export function getTasksAccessSnapshot(): TasksProjectAccess {
  return projectAccess
}

export function subscribeTasksAccess(listener: () => void): () => void {
  accessListeners.add(listener)
  return () => {
    accessListeners.delete(listener)
  }
}
