import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { bubbleShift } from './Overlay'

describe('the approval bubble stays on its display', () => {
  it('moves only as far as needed to sit 8 px inside', () => {
    expect(bubbleShift(100, 400, 1000)).toBe(0)
    expect(bubbleShift(-50, 250, 1000)).toBe(58)
    expect(bubbleShift(800, 1100, 1000)).toBe(-108)
  })
  it('property: a box that fits ends up inside the 8 px margin', () => {
    fc.assert(fc.property(fc.integer({ min: -2000, max: 3000 }), fc.integer({ min: 10, max: 900 }), fc.integer({ min: 960, max: 3000 }), (start, len, size) => {
      const d = bubbleShift(start, start + len, size)
      expect(start + d).toBeGreaterThanOrEqual(8)
      expect(start + len + d).toBeLessThanOrEqual(size - 8)
    }))
  })
})
