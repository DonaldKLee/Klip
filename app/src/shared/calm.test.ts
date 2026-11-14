import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { BLINK_GAP_MS, CALM_AFTER_BATTERY_MS, CALM_AFTER_MS, blinkGap, calmIn, isCalm, type CalmInput } from './calm'

const input = fc.record<CalmInput>({
  busy: fc.boolean(),
  touching: fc.boolean(),
  voice: fc.boolean(),
  lastActiveAt: fc.integer({ min: 0, max: 1e12 }),
  now: fc.integer({ min: 0, max: 1e12 }),
  onBattery: fc.boolean(),
})

describe('calm overlay', () => {
  it('is never calm while anything is happening', () => {
    fc.assert(
      fc.property(input, (i) => {
        if (i.busy || i.touching || i.voice) {
          expect(isCalm(i)).toBe(false)
          expect(calmIn(i)).toBeNull()
        }
      }),
    )
  })

  it('goes calm only after the quiet time, and stays calm after it', () => {
    fc.assert(
      fc.property(input, fc.integer({ min: 0, max: 1e7 }), (i, extra) => {
        const quiet = { ...i, busy: false, touching: false, voice: false }
        const after = quiet.onBattery ? CALM_AFTER_BATTERY_MS : CALM_AFTER_MS
        expect(isCalm({ ...quiet, now: quiet.lastActiveAt + after - 1 })).toBe(false)
        expect(isCalm({ ...quiet, now: quiet.lastActiveAt + after + extra })).toBe(true)
      }),
    )
  })

  it('goes calm sooner on battery, never later', () => {
    fc.assert(
      fc.property(input, (i) => {
        const quiet = { ...i, busy: false, touching: false, voice: false }
        expect(calmIn({ ...quiet, onBattery: true })!).toBeLessThanOrEqual(calmIn({ ...quiet, onBattery: false })!)
      }),
    )
  })

  it('blinks within the gap for any random number', () => {
    fc.assert(
      fc.property(fc.double({ noNaN: true }), (r) => {
        const g = blinkGap(r)
        expect(g).toBeGreaterThanOrEqual(BLINK_GAP_MS.min)
        expect(g).toBeLessThanOrEqual(BLINK_GAP_MS.max)
      }),
    )
  })
})
