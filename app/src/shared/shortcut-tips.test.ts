import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { EVENT_OF, LONG_BEFORE_TIP, NO_USE, SHORT_TO_RETIRE, TEACHES, recordUse, shouldTeach, type How, type ShortcutUse } from './shortcut-tips'

const uses: fc.Arbitrary<{ teach: (typeof TEACHES)[number]; how: How }[]> = fc.array(fc.record({ teach: fc.constantFrom(...TEACHES), how: fc.constantFrom<How>('long', 'short') }), { maxLength: 60 })
const replay = (list: { teach: (typeof TEACHES)[number]; how: How }[]): ShortcutUse => list.reduce((u, x) => recordUse(u, x.teach, x.how), NO_USE)

describe('shortcut tips', () => {
  it('teach only someone who keeps doing it the long way and has not picked up the shortcut', () => {
    fc.assert(
      fc.property(uses, fc.constantFrom(...TEACHES), (list, teach) => {
        const u = replay(list)
        if (shouldTeach(u, teach)) {
          expect(u[teach].long).toBeGreaterThanOrEqual(LONG_BEFORE_TIP)
          expect(u[teach].short).toBeLessThan(SHORT_TO_RETIRE)
        }
      }),
    )
  })

  it('using the shortcut can only retire a tip, never bring one back', () => {
    fc.assert(
      fc.property(uses, fc.constantFrom(...TEACHES), (list, teach) => {
        const before = replay(list)
        const after = recordUse(before, teach, 'short')
        if (!shouldTeach(before, teach)) expect(shouldTeach(after, teach)).toBe(false)
      }),
    )
  })

  it('counts each thing separately and never goes down', () => {
    fc.assert(
      fc.property(uses, (list) => {
        let u = NO_USE
        for (const x of list) {
          const next = recordUse(u, x.teach, x.how)
          expect(next[x.teach][x.how]).toBe(u[x.teach][x.how] + 1)
          for (const t of TEACHES) if (t !== x.teach) expect(next[t]).toEqual(u[t])
          u = next
        }
      }),
    )
  })

  it('every shortcut has its own event', () => {
    expect(new Set(TEACHES.map((t) => EVENT_OF[t])).size).toBe(TEACHES.length)
  })
})
