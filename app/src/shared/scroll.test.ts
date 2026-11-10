import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { shouldStick, STICK_THRESHOLD_PX } from './scroll'

const dims = fc.record({ client: fc.integer({ min: 100, max: 2000 }), extra: fc.integer({ min: 0, max: 50_000 }) })

describe('shouldStick', () => {
  it('is true exactly when the distance from the bottom is within the threshold', () => {
    fc.assert(
      fc.property(dims, fc.integer({ min: 0, max: 50_000 }), ({ client, extra }, offset) => {
        const scrollHeight = client + extra
        const scrollTop = Math.max(0, extra - offset)
        const distance = scrollHeight - scrollTop - client
        expect(shouldStick(scrollTop, client, scrollHeight)).toBe(distance <= STICK_THRESHOLD_PX)
      }),
    )
  })

  it('is true at the bottom and for a list that does not scroll', () => {
    expect(shouldStick(500, 400, 900)).toBe(true)
    expect(shouldStick(0, 400, 300)).toBe(true)
  })

  it('is false once the user has scrolled up past the threshold', () => {
    expect(shouldStick(500, 400, 900 + STICK_THRESHOLD_PX + 1)).toBe(false)
    expect(shouldStick(500, 400, 900 + STICK_THRESHOLD_PX)).toBe(true)
  })

  it('moving toward the bottom never turns true into false', () => {
    fc.assert(
      fc.property(dims, fc.integer({ min: 0, max: 50_000 }), fc.integer({ min: 0, max: 5000 }), ({ client, extra }, top, down) => {
        const h = client + extra
        const a = Math.min(top, extra)
        const b = Math.min(a + down, extra)
        if (shouldStick(a, client, h)) expect(shouldStick(b, client, h)).toBe(true)
      }),
    )
  })
})
