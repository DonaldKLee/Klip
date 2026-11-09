/**
 * Leading-and-trailing throttle for snapshot sends (docs: .kiro/specs/snapshot-performance).
 * The first call in a quiet moment runs at once; calls that follow within `ms` collapse
 * into one run when the window ends, carrying the latest state. An urgent call (an approval
 * card, an abort) runs now whatever is pending. Pure: the clock and timers are passed in.
 */
export interface Throttle {
  /** Ask for a run. `urgent` runs it now. */
  call(urgent?: boolean): void
  /** Drop a pending run (the owner is shutting down). */
  cancel(): void
}

export function makeThrottle(ms: number, run: () => void, now: () => number, setTimer: (fn: () => void, ms: number) => unknown, clearTimer: (h: unknown) => void): Throttle {
  let last = -Infinity
  let handle: unknown = null
  const go = () => {
    if (handle !== null) clearTimer(handle)
    handle = null
    last = now()
    run()
  }
  return {
    call(urgent = false) {
      if (urgent) return go()
      const wait = last + ms - now()
      if (wait <= 0) return go()
      if (handle === null) {
        handle = setTimer(() => {
          handle = null
          go()
        }, wait)
      }
    },
    cancel() {
      if (handle !== null) clearTimer(handle)
      handle = null
    },
  }
}
