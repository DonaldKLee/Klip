/**
 * Frame-by-frame motion for the overlay ghost. Pure math here; the hook in Overlay.tsx
 * writes the results straight to the DOM, so 60 fps motion never re-renders React.
 */

export type Pos = { x: number; y: number }

export interface Tween {
  from: Pos
  to: Pos
  start: number
  duration: number
  /** Sideways bow of the path in points, perpendicular to the direction of travel. */
  bow: number
}

export function easeInOutCubic(t: number): number {
  const c = Math.min(Math.max(t, 0), 1)
  return c < 0.5 ? 4 * c ** 3 : 1 - (-2 * c + 2) ** 3 / 2
}

/** A calm trip: 500 ms for short hops, up to 1.2 s across the screen. */
export function travelMs(from: Pos, to: Pos): number {
  return Math.min(1200, Math.max(500, Math.hypot(to.x - from.x, to.y - from.y) / 0.9))
}

export function makeTween(from: Pos, to: Pos, now: number, duration: number): Tween {
  const dist = Math.hypot(to.x - from.x, to.y - from.y)
  return { from, to, start: now, duration: Math.max(1, duration), bow: Math.min(40, dist * 0.08) }
}

export function sample(tw: Tween, now: number): { pos: Pos; done: boolean } {
  const t = Math.min(1, (now - tw.start) / tw.duration)
  const k = easeInOutCubic(t)
  const dx = tw.to.x - tw.from.x
  const dy = tw.to.y - tw.from.y
  const dist = Math.hypot(dx, dy) || 1
  const b = Math.sin(Math.PI * t) * tw.bow
  return {
    pos: { x: tw.from.x + dx * k + (-dy / dist) * b, y: tw.from.y + dy * k + (dx / dist) * b },
    done: t >= 1,
  }
}

/** Lean into horizontal travel (vx in points per frame), at most 9 degrees, eased so it never snaps. */
export function nextLean(current: number, vx: number): number {
  const target = Math.max(-9, Math.min(9, vx * 0.6))
  return current + (target - current) * 0.12
}
