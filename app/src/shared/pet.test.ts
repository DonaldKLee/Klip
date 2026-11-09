import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { FIDGETS, FIDGET_GAP_S, nextFidget, type Fidget } from './pet'

describe('nextFidget', () => {
  it('waits between the bounds, never repeats the last one, and handles any number', () => {
    fc.assert(
      fc.property(fc.constantFrom<Fidget | null>(null, ...FIDGETS), fc.double(), fc.double(), (last, r1, r2) => {
        const n = nextFidget(last, r1, r2)
        expect(FIDGETS).toContain(n.kind)
        expect(n.kind).not.toBe(last)
        expect(n.inMs).toBeGreaterThanOrEqual(FIDGET_GAP_S[0] * 1000)
        expect(n.inMs).toBeLessThanOrEqual(FIDGET_GAP_S[1] * 1000)
      }),
    )
  })

  it('can pick every fidget', () => {
    const seen = new Set(Array.from({ length: 50 }, (_, i) => nextFidget(null, i / 50, 0).kind))
    expect([...seen].sort()).toEqual([...FIDGETS].sort())
  })
})
