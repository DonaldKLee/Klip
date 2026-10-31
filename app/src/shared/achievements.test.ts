import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { COSTUMES, newlyUnlocked, type TaskStats } from './achievements'

const statsArb: fc.Arbitrary<TaskStats> = fc.record({
  outcome: fc.constantFrom('ok' as const, 'error' as const, 'cancelled' as const),
  clicks: fc.nat(50),
  apps: fc.array(fc.constantFrom('com.apple.Safari', 'com.apple.finder', 'com.apple.Preview', 'com.apple.Notes'), { maxLength: 6 }),
  declined: fc.nat(3),
  completedTotal: fc.nat(20),
})

describe('achievement properties', () => {
  it('evaluating the same task twice unlocks nothing new', () => {
    fc.assert(
      fc.property(statsArb, fc.subarray(COSTUMES.map((c) => c.id)), (stats, start) => {
        const unlocked = new Set<string>(start)
        for (const id of newlyUnlocked(stats, unlocked)) unlocked.add(id)
        expect(newlyUnlocked(stats, unlocked)).toEqual([])
      }),
    )
  })

  it('never returns a costume that is already unlocked, or one that does not exist', () => {
    const known = new Set(COSTUMES.map((c) => c.id))
    fc.assert(
      fc.property(statsArb, fc.subarray(COSTUMES.map((c) => c.id)), (stats, start) => {
        for (const id of newlyUnlocked(stats, new Set(start))) {
          expect(start).not.toContain(id)
          expect(known.has(id)).toBe(true)
        }
      }),
    )
  })
})

describe('achievement examples', () => {
  it('a failed task earns no task costumes', () => {
    expect(newlyUnlocked({ outcome: 'error', clicks: 5, apps: ['a', 'b', 'c'], declined: 0, completedTotal: 0 }, new Set())).toEqual([])
  })
})
