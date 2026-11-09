/**
 * Notices a CLI that is running but silent. It never ends a turn: it only says so, once per
 * quiet stretch, and the user decides (Stop is already on screen). Time spent waiting for the
 * user's approval, or for a desktop action to finish, is not silence.
 */
export interface IdleTimers {
  setTimer(fn: () => void, ms: number): unknown
  clearTimer(handle: unknown): void
}

const real: IdleTimers = { setTimer: (fn, ms) => setTimeout(fn, ms), clearTimer: (h) => clearTimeout(h as NodeJS.Timeout) }

export class IdleWatch {
  private handle: unknown = null
  private paused = 0
  private stopped = false
  private told = false

  constructor(
    private readonly ms: number,
    private readonly onQuiet: () => void,
    private readonly timers: IdleTimers = real,
  ) {}

  /** The turn started, or anything at all was heard from the CLI: the quiet stretch starts over. */
  touch(): void {
    if (this.stopped) return
    this.told = false
    this.arm()
  }

  /** Waiting on the user (an approval card) or on a desktop action: not the CLI's silence. */
  pause(): void {
    this.paused += 1
    this.disarm()
  }

  resume(): void {
    this.paused = Math.max(0, this.paused - 1)
    // Waiting ended but nothing was heard: the count restarts, and a notice already given stays given.
    if (this.paused === 0 && !this.stopped) this.arm()
  }

  stop(): void {
    this.stopped = true
    this.disarm()
  }

  private arm(): void {
    this.disarm()
    if (this.stopped || this.paused > 0) return
    this.handle = this.timers.setTimer(() => {
      this.handle = null
      if (this.stopped || this.paused > 0 || this.told) return
      // Once per quiet stretch: it speaks again only after something is heard and then 120 s pass.
      this.told = true
      this.onQuiet()
    }, this.ms)
  }

  private disarm(): void {
    if (this.handle !== null) this.timers.clearTimer(this.handle)
    this.handle = null
  }
}
