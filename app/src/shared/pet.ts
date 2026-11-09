/**
 * Klip's idle play on the desktop: small things a pet does while it waits. Tenet 1 lets
 * idle ghosts play and makes them stop the moment they get work, so these run only while
 * the ghost is idle and awake (Ghost.tsx). Pure: the caller passes the random numbers.
 */

/** Look left and right, hop, wiggle, flick the tail, stretch, or blink twice. */
export const FIDGETS = ['look', 'hop', 'wiggle', 'flick', 'stretch', 'blink'] as const
export type Fidget = (typeof FIDGETS)[number]

/** How long each one takes, matching its keyframes in ghost.css. */
export const FIDGET_MS: Record<Fidget, number> = { look: 2200, hop: 700, wiggle: 900, flick: 800, stretch: 1300, blink: 600 }

/** Seconds between fidgets: often enough to feel alive, rare enough not to pull the eye. */
export const FIDGET_GAP_S = [9, 22] as const

/** The next fidget and how long to wait for it. Never the same one twice in a row. `r1`, `r2` in [0, 1). */
export function nextFidget(last: Fidget | null, r1: number, r2: number): { kind: Fidget; inMs: number } {
  const pool = FIDGETS.filter((f) => f !== last)
  const kind = pool[Math.min(pool.length - 1, Math.floor(clamp01(r1) * pool.length))]!
  const [lo, hi] = FIDGET_GAP_S
  return { kind, inMs: Math.round((lo + (hi - lo) * clamp01(r2)) * 1000) }
}

function clamp01(n: number): number {
  return Number.isFinite(n) ? Math.min(0.999999, Math.max(0, n)) : 0
}
