import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { dayHeading, groupByDay, HISTORY_MAX_PAGE, parseHistoryFilter } from './history'

const noon = (y: number, m: number, d: number) => new Date(y, m, d, 12).getTime()

describe('dayHeading', () => {
  it('says Today and Yesterday, then the date', () => {
    const now = noon(2026, 10, 15)
    expect(dayHeading(noon(2026, 10, 15) - 3_600_000 * 5, now)).toBe('Today')
    expect(dayHeading(noon(2026, 10, 14), now)).toBe('Yesterday')
    expect(dayHeading(noon(2026, 10, 9), now)).toBe('Mon, Nov 9')
  })
})

describe('groupByDay', () => {
  it('keeps order and puts neighbours of one day together', () => {
    const now = noon(2026, 10, 15)
    const ts = [now, now - 1000, noon(2026, 10, 14), noon(2026, 10, 14) - 1000].map((startedAt) => ({ startedAt }))
    const g = groupByDay(ts, now)
    expect(g.map((x) => [x.heading, x.tasks.length])).toEqual([['Today', 2], ['Yesterday', 2]])
  })
  it('property: no task is lost or reordered', () => {
    fc.assert(fc.property(fc.array(fc.integer({ min: 1e12, max: 2e12 }), { maxLength: 40 }), (xs) => {
      const sorted = [...xs].sort((a, b) => b - a).map((startedAt) => ({ startedAt }))
      expect(groupByDay(sorted, 1.5e12).flatMap((g) => g.tasks)).toEqual(sorted)
    }))
  })
})

describe('parseHistoryFilter', () => {
  it('defaults to 30 and accepts good fields', () => {
    expect(parseHistoryFilter({})).toEqual({ limit: 30 })
    expect(parseHistoryFilter({ limit: 10, before: 5, sessionId: 'g-1', skippedOnly: true })).toEqual({ limit: 10, before: 5, sessionId: 'g-1', skippedOnly: true })
  })
  it('refuses the whole filter when any field is off', () => {
    for (const bad of [null, [], 'x', { limit: 0 }, { limit: HISTORY_MAX_PAGE + 1 }, { limit: 1.5 }, { before: -1 }, { before: 'x' }, { sessionId: 'a b' }, { sessionId: 'x'.repeat(65) }, { skippedOnly: 'yes' }]) {
      expect(parseHistoryFilter(bad)).toBeNull()
    }
  })
  it('property: an accepted filter always has a limit within bounds', () => {
    fc.assert(fc.property(fc.anything(), (v) => {
      const f = parseHistoryFilter(v)
      if (f) {
        expect(f.limit).toBeGreaterThanOrEqual(1)
        expect(f.limit).toBeLessThanOrEqual(HISTORY_MAX_PAGE)
      }
    }))
  })
})
