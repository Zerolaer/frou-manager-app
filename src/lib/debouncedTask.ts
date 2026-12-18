/**
 * A debounced save that can be flushed. Unlike clearing a timer on close or unmount (which
 * silently drops the last edit), `flush()` runs a waiting save right away and returns its
 * promise, so the caller can wait for it and see whether it failed.
 *
 * `capture` is called synchronously when the save fires: it reads the current values and
 * returns the job that writes them (or nothing when there is nothing to save). Jobs run one at
 * a time, in order, so an older save can never land after a newer one.
 */
export type SaveJob = () => Promise<void>

export type DebouncedTask = {
  /** (Re)start the countdown. */
  schedule(): void
  /**
   * Fire now if a save is waiting; resolves when it and any earlier save are done, rejects if
   * the last of them failed. With nothing waiting, waits for a save already running.
   */
  flush(): Promise<void>
  /** Drop a waiting save without running it. */
  cancel(): void
  /** True while a save waits for its countdown. */
  isPending(): boolean
  /** True while a save is running. */
  isRunning(): boolean
}

export function createDebouncedTask(
  capture: () => SaveJob | null | undefined | void,
  delayMs: number
): DebouncedTask {
  let timer: ReturnType<typeof setTimeout> | null = null
  let running: Promise<void> | null = null

  const fire = (): Promise<void> => {
    const job = capture()
    if (!job) return running ?? Promise.resolve()
    const prev = running
    const p = (async () => {
      if (prev) await prev.catch(() => {})
      await job()
    })()
    const tracked: Promise<void> = p.finally(() => {
      if (running === tracked) running = null
    })
    running = tracked
    return tracked
  }

  return {
    schedule() {
      if (timer !== null) clearTimeout(timer)
      timer = setTimeout(() => {
        timer = null
        // `job` reports its own errors; don't leave an unhandled rejection behind
        fire().catch(() => {})
      }, delayMs)
    },
    flush() {
      if (timer !== null) {
        clearTimeout(timer)
        timer = null
      }
      return fire()
    },
    cancel() {
      if (timer !== null) clearTimeout(timer)
      timer = null
    },
    isPending: () => timer !== null,
    isRunning: () => running !== null,
  }
}
