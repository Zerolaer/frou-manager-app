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
