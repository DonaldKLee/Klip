import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { ACTIVITY_STATES } from './activity'
import { AMBIENT_MIN_IDLE_S, STROLL_REACH, STROLL_RISE, STROLL_SPEED, ambientAllowed, nextStrollDelayMs, pickStroll, strollMs, type AmbientFacts } from './ambient'
import { WANDER_LEVELS } from './nudge'

const calm: AmbientFacts = { level: 'occasionally', sensing: true, state: 'active', fullScreen: false, inCall: false, idleS: 60, working: false, asking: false, tipping: false, unread: false }

const facts: fc.Arbitrary<AmbientFacts> = fc.record({
  level: fc.constantFrom(...WANDER_LEVELS),
  sensing: fc.boolean(),
  state: fc.constantFrom(...ACTIVITY_STATES),
  fullScreen: fc.boolean(),
  inCall: fc.boolean(),
  idleS: fc.integer({ min: 0, max: 3600 }),
  working: fc.boolean(),
  asking: fc.boolean(),
  tipping: fc.boolean(),
  unread: fc.boolean(),
})

describe('ambientAllowed', () => {
  it('is true when everything is calm', () => {
    expect(ambientAllowed(calm)).toBe(true)
  })

  it('is never true while anything could be in the way', () => {
    fc.assert(
      fc.property(facts, (f) => {
        if (!ambientAllowed(f)) return
        expect(f.level).not.toBe('off')
        expect(f.sensing).toBe(true)
        expect([f.working, f.asking, f.tipping, f.unread, f.fullScreen, f.inCall]).toEqual([false, false, false, false, false, false])
        expect(['focused', 'meeting', 'away', 'unknown', 'waiting_on_agent']).not.toContain(f.state)
        expect(f.idleS).toBeGreaterThanOrEqual(AMBIENT_MIN_IDLE_S)
      }),
    )
  })

  it('turns false the moment any one thing changes', () => {
    const breakers: Partial<AmbientFacts>[] = [{ level: 'off' }, { sensing: false }, { working: true }, { asking: true }, { tipping: true }, { unread: true }, { fullScreen: true }, { inCall: true }, { state: 'focused' }, { state: 'meeting' }, { state: 'away' }, { state: 'unknown' }, { idleS: AMBIENT_MIN_IDLE_S - 1 }]
    for (const b of breakers) expect(ambientAllowed({ ...calm, ...b }), JSON.stringify(b)).toBe(false)
  })
})

describe('strolls', () => {
  const area = { x: 0, y: 0, width: 1440, height: 900 }
  const size = 84

  it('stay in the bottom strip, off the edges, and never past 40% of the display from where they began', () => {
    fc.assert(
      fc.property(fc.constantFrom('left', 'right'), fc.double({ min: 0, max: 0.999 }), fc.double({ min: 0, max: 0.999 }), (side, r1, r2) => {
        const home = { x: side === 'left' ? 20 : area.width - size - 20, y: area.height - size - 20 }
        const to = pickStroll(home, area, size, r1, r2)
        expect(to.x).toBeGreaterThanOrEqual(0)
        expect(to.x + size).toBeLessThanOrEqual(area.width)
        expect(to.y).toBeGreaterThanOrEqual(home.y - STROLL_RISE)
        expect(to.y).toBeLessThanOrEqual(home.y)
        expect(Math.abs(to.x - home.x)).toBeLessThanOrEqual(area.width * STROLL_REACH)
        // Never across the middle of the display.
        if (side === 'left') expect(to.x + size / 2).toBeLessThan(area.width / 2)
        else expect(to.x + size / 2).toBeGreaterThan(area.width / 2)
      }),
    )
  })

  it('go at a calm pace', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1500 }), fc.integer({ min: 0, max: 900 }), (dx, dy) => {
        const ms = strollMs({ x: 0, y: 0 }, { x: dx, y: dy })
        expect(ms).toBeGreaterThanOrEqual(2000)
        expect(ms).toBeLessThanOrEqual(20_000)
        // Never faster than the pace, unless the walk is the shortest allowed.
        if (ms > 2000 && ms < 20_000) expect(Math.hypot(dx, dy) / ms).toBeLessThanOrEqual(STROLL_SPEED * 1.001)
      }),
    )
  })

  it('come rarely: minutes apart, further apart when occasional', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 0.999 }), (r) => {
        const occasional = nextStrollDelayMs('occasionally', r)
        const playful = nextStrollDelayMs('playful', r)
        expect(occasional).toBeGreaterThanOrEqual(4 * 60_000)
        expect(occasional).toBeLessThanOrEqual(8 * 60_000)
        expect(playful).toBeGreaterThanOrEqual(60_000)
        expect(playful).toBeLessThanOrEqual(3 * 60_000)
      }),
    )
  })

  it('tolerate a bad random number', () => {
    expect(Number.isFinite(pickStroll({ x: 0, y: 0 }, area, size, Number.NaN, Infinity).x)).toBe(true)
    expect(nextStrollDelayMs('occasionally', Number.NaN)).toBe(4 * 60_000)
  })
})
