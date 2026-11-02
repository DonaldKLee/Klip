import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { areaFor, clampTo, type Area } from './area'

const SIZE = 72
// The layout that showed the bug: external main display, MacBook screen to its right, lower down.
const MAIN: Area = { x: 0, y: 0, width: 1920, height: 1080 }
const LAPTOP: Area = { x: 1920, y: 532, width: 1512, height: 982 }
const DISPLAYS = [MAIN, LAPTOP]

const pos = fc.record({ x: fc.double({ min: -5000, max: 8000, noNaN: true }), y: fc.double({ min: -5000, max: 8000, noNaN: true }) })
const areaArb = fc.record({ x: fc.integer({ min: -3000, max: 3000 }), y: fc.integer({ min: -2000, max: 2000 }), width: fc.integer({ min: 400, max: 3000 }), height: fc.integer({ min: 300, max: 2000 }) })

describe('overlay display properties', () => {
  it('a clamped ghost is always fully inside one display', () => {
    fc.assert(
      fc.property(pos, fc.array(areaArb, { minLength: 1, maxLength: 4 }), (p, raw) => {
        // macOS displays never overlap: lay them out side by side, each at its own height.
        let x = 0
        const areas = raw.map((a) => {
          const placed = { ...a, x }
          x += a.width
          return placed
        })
        const c = clampTo(p, SIZE, areas, 8, 32)
        const a = areaFor(c, SIZE, areas)
        expect(c.x).toBeGreaterThanOrEqual(a.x)
        expect(c.y).toBeGreaterThanOrEqual(a.y)
        expect(c.x + SIZE).toBeLessThanOrEqual(a.x + a.width)
        expect(c.y + SIZE).toBeLessThanOrEqual(a.y + a.height)
      }),
    )
  })

  it('a ghost already well inside a display stays exactly where it is', () => {
    fc.assert(
      fc.property(fc.constantFrom(...DISPLAYS), fc.double({ min: 0.1, max: 0.8, noNaN: true }), fc.double({ min: 0.1, max: 0.8, noNaN: true }), (a, fx, fy) => {
        const p = { x: a.x + fx * (a.width - SIZE), y: a.y + 40 + fy * (a.height - SIZE - 60) }
        expect(clampTo(p, SIZE, DISPLAYS, 8, 32)).toEqual(p)
      }),
    )
  })
})

describe('overlay display examples', () => {
  it('a target on the MacBook screen keeps the ghost there instead of pinning it to the main display', () => {
    const target = { x: 2600, y: 1000 }
    expect(areaFor(target, SIZE, DISPLAYS)).toBe(LAPTOP)
    expect(clampTo(target, SIZE, DISPLAYS, 8, 32)).toEqual(target)
  })

  it('a point in the gap below the main display goes to the nearest display', () => {
    // Below the main display and left of the MacBook screen: nearer the main display's bottom edge.
    expect(areaFor({ x: 900, y: 1150 }, SIZE, DISPLAYS)).toBe(MAIN)
  })
})
