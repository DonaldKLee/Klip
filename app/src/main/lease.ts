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

/** Whether an Esc at `now` is the ghost's own, sent a moment ago (`until` was set when it pressed Esc). */
export function isOwnEscape(now: number, until: number): boolean {
  return now < until
}

export class DesktopLease {
  private holderId: string | null = null
  private escapeOn = false

  constructor(private readonly esc: EscapeKey) {}

  get holder(): string | null {
    return this.holderId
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
    if (!this.escapeOn) {
      try {
        this.escapeOn = this.esc.register(onEscape)
      } catch {
        this.escapeOn = false
      }
    }
    return { ok: true, escapeOk: this.escapeOn, changed }
  }

  /** Let go. Only the holder can; anyone else's release does nothing. Returns whether the lease changed hands. */
  release(id: string): boolean {
    if (this.holderId !== id) return false
    this.holderId = null
    if (this.escapeOn) {
      this.esc.unregister()
      this.escapeOn = false
    }
    return true
  }
}
