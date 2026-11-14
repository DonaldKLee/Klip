/**
 * When the overlay may go still to save battery (docs/23-energy.md). Pure.
 *
 * Idle agents play (tenet 1 allows it), but every looping animation on a full-screen transparent
 * window makes macOS recomposite it at the display's refresh rate, all day. So once nothing has
 * happened for a while, the agents hold still and only blink now and then. Anything real ends it
 * at once: work, a question, a tip, a drag, a hover, the microphone, a bubble still on screen.
 */

/** Quiet for this long before the overlay goes still. */
export const CALM_AFTER_MS = 20_000
/** On battery, sooner. */
export const CALM_AFTER_BATTERY_MS = 5_000
/** A still agent blinks about this often (a random gap between the two). */
export const BLINK_GAP_MS = { min: 4_000, max: 9_000 } as const
export const BLINK_MS = 220

export interface CalmInput {
  /** Any agent on the desktop is working, asking, has a task, a tip, an approval or a bubble up. */
  busy: boolean
  /** The pointer is over an agent, or one is being dragged. */
  touching: boolean
  /** The microphone is open, or Klip is speaking. */
  voice: boolean
  /** When any of the above was last true, or anything on the overlay last changed (ms). */
  lastActiveAt: number
  now: number
  onBattery: boolean
}

/** How long until the overlay goes still from now, or 0 when it already is. Never calm while anything is happening. */
export function calmIn(i: CalmInput): number | null {
  if (i.busy || i.touching || i.voice) return null
  const after = i.onBattery ? CALM_AFTER_BATTERY_MS : CALM_AFTER_MS
  return Math.max(0, i.lastActiveAt + after - i.now)
}

export function isCalm(i: CalmInput): boolean {
  return calmIn(i) === 0
}

/** The next gap between blinks, from a random number in [0, 1). */
export function blinkGap(r: number): number {
  const x = Math.min(Math.max(r, 0), 0.999999)
  return Math.round(BLINK_GAP_MS.min + x * (BLINK_GAP_MS.max - BLINK_GAP_MS.min))
}
