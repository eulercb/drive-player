/**
 * Trailing-edge debounce with a `flush()` to force the pending call (e.g. on
 * pagehide, where we must persist before the tab dies).
 */
export function debounce<A extends unknown[]>(
  fn: (...args: A) => void,
  waitMs: number,
): { (...args: A): void; flush: () => void; cancel: () => void } {
  let timer: ReturnType<typeof setTimeout> | null = null
  let lastArgs: A | null = null

  const run = (...args: A) => {
    lastArgs = args
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      const a = lastArgs!
      lastArgs = null
      fn(...a)
    }, waitMs)
  }

  run.flush = () => {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
    if (lastArgs) {
      const a = lastArgs
      lastArgs = null
      fn(...a)
    }
  }

  run.cancel = () => {
    if (timer) clearTimeout(timer)
    timer = null
    lastArgs = null
  }

  return run
}
