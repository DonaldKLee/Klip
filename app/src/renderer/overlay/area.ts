/**
 * Which display a ghost is on, and keeping it there. There is one overlay window per
 * display; positions are global points (the primary display's top-left is 0, 0), the same
 * space as ghost-hands' coordinates.
 */

import type { Pos } from './motion'

export type Area = { x: number; y: number; width: number; height: number }

/** The display holding the ghost's center, or else the nearest one. `size` is the ghost's box. */
export function areaFor(p: Pos, size: number, areas: readonly Area[]): Area {
  const cx = p.x + size / 2
  const cy = p.y + size / 2
  const gap = (a: Area) => Math.hypot(Math.max(a.x - cx, 0, cx - (a.x + a.width)), Math.max(a.y - cy, 0, cy - (a.y + a.height)))
  return areas.reduce((best, a) => (gap(a) < gap(best) ? a : best))
}

/** Keep a ghost of `size` fully on the display it is over, with margins (more on top, for its name). */
export function clampTo(p: Pos, size: number, areas: readonly Area[], margin: number, top: number): Pos {
  const a = areaFor(p, size, areas)
  return {
    x: Math.min(Math.max(p.x, a.x + margin), a.x + a.width - size - margin),
    y: Math.min(Math.max(p.y, a.y + top), a.y + a.height - size - margin),
  }
}
