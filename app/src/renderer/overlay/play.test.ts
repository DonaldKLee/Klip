import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { nextBeat, REST, type PlayState, type Player } from './play'

const players = fc.uniqueArray(
  fc.record({ id: fc.constantFrom('a', 'b', 'c', 'd', 'e'), home: fc.record({ x: fc.integer({ min: 100, max: 1400 }), y: fc.integer({ min: 100, max: 900 }) }) }),
  { selector: (p) => p.id, maxLength: 5 },
)

describe('idle play properties', () => {
  it('only ever moves ghosts that are playing (idle)', () => {
    fc.assert(
      fc.property(players, fc.array(fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }), { minLength: 8, maxLength: 8 }), (ps: Player[], rolls) => {
        let i = 0
        const out = nextBeat(ps, {}, () => rolls[i++ % rolls.length]!)
        const ids = new Set(ps.map((p) => p.id))
        for (const id of Object.keys(out)) expect(ids.has(id)).toBe(true)
      }),
    )
  })

  it('a visit is always mutual, and the next beat brings both home', () => {
    fc.assert(
      fc.property(players, fc.array(fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true }), { minLength: 8, maxLength: 8 }), (ps: Player[], rolls) => {
        let i = 0
        const beat = nextBeat(ps, {}, () => rolls[i++ % rolls.length]!)
        for (const [id, s] of Object.entries(beat)) {
          if (s.partner) {
            expect(beat[s.partner]?.partner).toBe(id)
          }
        }
        const after = nextBeat(ps, beat as Record<string, PlayState>, () => 0.5)
        for (const [id, s] of Object.entries(beat)) if (s.partner || s.emote) expect(after[id]).toEqual(REST)
      }),
    )
  })
})
