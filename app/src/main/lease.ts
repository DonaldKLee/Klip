/**
 * The desktop lease: only one ghost uses the mouse and keyboard at a time, and while it does,
 * Esc is the user's kill switch. No Electron import: the Esc key is passed in, so tests can
 * make it refuse (another app owns Esc) or succeed.
 */
export interface EscapeKey {
  /** Register Esc globally. False if another app owns it. */
  register(onEscape: () => void): boolean
  unregister(): void
}

export type Take = { ok: true; escapeOk: boolean; changed: boolean } | { ok: false; heldBy: string }

/** An Esc within this long of the agent's own Esc press is the agent's, not the user's. */
export const OWN_ESCAPE_MS = 1500

/**
 * The longest an Esc press the agent asked for is assumed to be on its way. The key is not
 * sent at the moment Klip says yes: ghost-hands first brings the app forward, waits for the
 * user's hand to leave the mouse and shows the ghost, which can take longer than OWN_ESCAPE_MS.
 * The action's result ends this early. Capped so a lost result cannot switch Esc off for long.
 */
export const OWN_ESCAPE_INFLIGHT_MS = 5000

/** Whether an action is a key press that includes Esc. */
export function pressesEscape(keys: string): boolean {
  return keys.toLowerCase().split('+').some((k) => k === 'escape' || k === 'esc')
}

/** Whether an Esc at `now` is the ghost's own, sent a moment ago (`until` was set when it pressed Esc). */
export function isOwnEscape(now: number, until: number): boolean {
  return now < until
}

export class DesktopLease {
  private holderId: string | null = null
  private escapeOn = false

  /**
   * `keepEscape` says whether Esc is wanted for another reason (agents are paused, or marks Klip
   * drew are on screen). Then letting go of the lease leaves Esc registered.
   */
  constructor(
    private readonly esc: EscapeKey,
    private readonly keepEscape: () => boolean = () => false,
  ) {}

  get holder(): string | null {
    return this.holderId
  }

  /** Esc is registered right now. */
  get escapeRegistered(): boolean {
    return this.escapeOn
  }

  /** Register Esc if it is not yet, and say whether it is. A refusal is tried again on the next call. */
  register(onEscape: () => void): boolean {
    if (!this.escapeOn) {
      try {
        this.escapeOn = this.esc.register(onEscape)
      } catch {
        this.escapeOn = false
      }
    }
    return this.escapeOn
  }

  /** Drop Esc when nothing wants it: no holder, and no other reason to keep it. */
  settle(): void {
    if (this.holderId === null && this.escapeOn && !this.keepEscape()) {
      this.esc.unregister()
      this.escapeOn = false
    }
  }

  /**
   * Take the lease for `id`, or keep it. Another holder means a refusal. Esc is registered
   * if it isn't yet; a refused registration is tried again on every call, so the kill switch
   * comes back if the other app lets go. `escapeOk` says whether Esc works right now.
   */
  take(id: string, onEscape: () => void): Take {
    if (this.holderId !== null && this.holderId !== id) return { ok: false, heldBy: this.holderId }
    const changed = this.holderId !== id
    this.holderId = id
    this.register(onEscape)
    return { ok: true, escapeOk: this.escapeOn, changed }
  }

  /** Let go. Only the holder can; anyone else's release does nothing. Returns whether the lease changed hands. */
  release(id: string): boolean {
    if (this.holderId !== id) return false
    this.holderId = null
    this.settle()
    return true
  }
}
