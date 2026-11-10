import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  BORED_AFTER_MS,
  ENERGETIC_BELOW,
  EXHAUSTED_FROM,
  SLEEP_AFTER_MS,
  SPEND_MIN,
  capitalizeLabel,
  energyFor,
  lowBatteryText,
  mergeWindows,
  moodFor,
  parseClaudeRateLimit,
  parseClaudeUsageText,
  parseCodexRateLimits,
  parseKiroUsage,
  parseResetText,
  shownWindow,
  spendPerTask,
  tasksLeft,
  usedNow,
  type UsageWindow,
  type Energy,
  type Mood,
  type UsageReport,
} from './usage'

const ENERGY_RANK: Record<Energy, number> = { energetic: 0, ok: 1, exhausted: 2 }
/** How far from awake: more idle time may only move a helper right. */
const SLEEPY_RANK: Record<Mood, number> = { energetic: 0, ok: 0, exhausted: 0, bored: 1, sleeping: 2 }
const energyArb = fc.constantFrom<Energy | null>('energetic', 'ok', 'exhausted', null)
const WORKING = ['thinking', 'observing', 'moving', 'acting', 'asking', 'done', 'error', 'aborted', 'offline']

describe('energy from usage', () => {
  it('more usage never makes a helper more energetic', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 100, noNaN: true }), fc.double({ min: 0, max: 100, noNaN: true }), (a, b) => {
        const [lo, hi] = a <= b ? [a, b] : [b, a]
        expect(ENERGY_RANK[energyFor(lo)!]).toBeLessThanOrEqual(ENERGY_RANK[energyFor(hi)!])
      }),
    )
  })

  it('under half used is energetic, about to run out is exhausted, in between is OK', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 100, noNaN: true }), (used) => {
        const e = energyFor(used)
        if (used < ENERGETIC_BELOW) expect(e).toBe('energetic')
        else if (used >= EXHAUSTED_FROM) expect(e).toBe('exhausted')
        else expect(e).toBe('ok')
      }),
    )
    expect(energyFor(null)).toBeNull()
  })
})

describe('mood', () => {
  it('a helper that is working is never bored or asleep', () => {
    fc.assert(
      fc.property(fc.constantFrom(...WORKING), fc.nat({ max: 10 ** 9 }), energyArb, (status, idle, energy) => {
        const m = moodFor(status, 0, idle, energy)
        expect(m).not.toBe('bored')
        expect(m).not.toBe('sleeping')
        expect(m).toBe(energy ?? 'ok')
      }),
    )
  })

  it('idling longer never wakes a helper up', () => {
    fc.assert(
      fc.property(fc.nat({ max: 10 ** 8 }), fc.nat({ max: 10 ** 8 }), energyArb, (a, b, energy) => {
        const [lo, hi] = a <= b ? [a, b] : [b, a]
        expect(SLEEPY_RANK[moodFor('idle', 0, lo, energy)]).toBeLessThanOrEqual(SLEEPY_RANK[moodFor('idle', 0, hi, energy)])
      }),
    )
  })

  it('a helper just back to idle shows its energy, and every helper idle long enough sleeps', () => {
    fc.assert(
      fc.property(fc.nat({ max: BORED_AFTER_MS - 1 }), energyArb, (idle, energy) => {
        expect(moodFor('idle', 0, idle, energy)).toBe(energy ?? 'ok')
        expect(moodFor('idle', 0, SLEEP_AFTER_MS + idle, energy)).toBe('sleeping')
      }),
    )
    expect(moodFor('idle', 0, BORED_AFTER_MS, 'energetic')).toBe('bored')
    expect(moodFor('idle', 0, BORED_AFTER_MS, 'exhausted')).toBe('bored')
  })
})

describe('which limit the battery shows', () => {
  const windowArb = fc.record<UsageWindow>({
    id: fc.constantFrom('five_hour', 'seven_day', 'primary', 'secondary', 'credits'),
    label: fc.constant('Limit'),
    minutes: fc.option(fc.constantFrom(300, 1440, 10080, 43200), { nil: null }),
    usedPercent: fc.double({ min: 0, max: 100, noNaN: true }),
    resetsAt: fc.constant(null),
    resetsText: fc.constant(null),
  })
  const reportArb = fc.array(windowArb, { minLength: 1, maxLength: 4 }).map((windows): UsageReport => ({ agent: 'claude', windows, limited: false, plan: null, fetchedAt: 0, error: null }))

  it('is the shortest limit, unless a longer one is about to run out', () => {
    fc.assert(
      fc.property(reportArb, (r) => {
        const w = shownWindow(r, 0)!
        const max = Math.max(...r.windows.map((x) => x.usedPercent))
        if (max >= EXHAUSTED_FROM) {
          // About to run out somewhere: the battery shows that one, so it never looks fuller than it is.
          expect(w.usedPercent).toBe(max)
          expect(energyFor(usedNow(r, 0))).toBe('exhausted')
        } else {
          const shortest = Math.min(...r.windows.map((x) => x.minutes ?? Number.POSITIVE_INFINITY))
          expect(w.minutes ?? Number.POSITIVE_INFINITY).toBe(shortest)
        }
      }),
    )
  })
})

describe('reset times as Claude Code writes them', () => {
  const NOW = new Date(2026, 9, 30, 17).getTime()
  it('read the month, day, time and zone, always after now', () => {
    // Zones without daylight saving, so the offsets are fixed.
    expect(parseResetText('Nov 2 at 11pm (Asia/Tokyo)', NOW)).toBe(Date.UTC(2026, 10, 2, 14))
    expect(parseResetText('Jan 3 at 9:05am (UTC)', NOW)).toBe(Date.UTC(2027, 0, 3, 9, 5))
    expect(parseResetText('7:39pm (UTC)', Date.UTC(2026, 9, 30, 20))).toBe(Date.UTC(2026, 9, 31, 19, 39))
  })

  it('return null instead of guessing', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 60 }), (raw) => {
        const t = parseResetText(raw, NOW)
        if (t !== null) {
          expect(Number.isFinite(t)).toBe(true)
          expect(t).toBeGreaterThan(NOW - 86_400_000)
        }
      }),
    )
    expect(parseResetText('soon', NOW)).toBeNull()
    expect(parseResetText('Foo 3 at 9pm', NOW)).toBeNull()
    expect(parseResetText(null, NOW)).toBeNull()
  })
})

describe('usage parsers', () => {
  const junk = fc.oneof(
    fc.string({ maxLength: 400 }),
    fc.jsonValue().map((v) => JSON.stringify(v)),
    fc.constantFrom('Credits (5 of 0 covered in plan), x%', 'Current session: 999% used', '{"result":"Current week: -4% used"}', 'Credits (1,200.5 of 1,000 covered in plan), 120.05%'),
  )

  it('never throw, and only report shares between 0 and 100', () => {
    fc.assert(
      fc.property(junk, fc.anything(), (raw, value) => {
        for (const r of [parseKiroUsage(raw, 0), parseClaudeUsageText(raw), parseClaudeRateLimit(value), parseCodexRateLimits(value), parseClaudeRateLimit(safeJson(raw)), parseCodexRateLimits(safeJson(raw))]) {
          for (const w of r?.windows ?? []) {
            expect(w.usedPercent).toBeGreaterThanOrEqual(0)
            expect(w.usedPercent).toBeLessThanOrEqual(100)
            expect(w.label.length).toBeGreaterThan(0)
          }
        }
      }),
    )
  })

  it('a window past its reset counts as fresh, and a reached limit as all used', () => {
    const r: UsageReport = { agent: 'claude', windows: [{ id: 'five_hour', label: '5-hour limit', minutes: 300, usedPercent: 97, resetsAt: 1000, resetsText: null }], limited: false, plan: null, fetchedAt: 0, error: null }
    expect(usedNow(r, 999)).toBe(97)
    expect(usedNow(r, 1000)).toBe(0)
    expect(usedNow({ ...r, limited: true }, 5000)).toBe(100)
    expect(usedNow({ ...r, windows: [] }, 0)).toBeNull()
    expect(usedNow(null, 0)).toBeNull()
  })

  it('newer numbers from a turn replace the same windows and keep the others', () => {
    const base: UsageReport = {
      agent: 'claude',
      windows: [
        { id: 'five_hour', label: '5-hour limit', minutes: 300, usedPercent: 10, resetsAt: null, resetsText: 'Nov 1' },
        { id: 'seven_day_opus', label: 'Weekly Opus limit', minutes: 10080, usedPercent: 30, resetsAt: null, resetsText: null },
      ],
      limited: false,
      plan: 'max',
      fetchedAt: 0,
      error: 'old',
    }
    const merged = mergeWindows(base, 'claude', { windows: [{ id: 'five_hour', label: '5-hour limit', minutes: 300, usedPercent: 40, resetsAt: 5, resetsText: null }], limited: false, plan: null }, 9)
    expect(merged.windows.map((w) => [w.id, w.usedPercent])).toEqual([
      ['five_hour', 40],
      ['seven_day_opus', 30],
    ])
    expect(merged).toMatchObject({ plan: 'max', fetchedAt: 9, error: null })
  })
})

function safeJson(raw: string): unknown {
  try {
    return JSON.parse(raw)
  } catch {
    return raw
  }
}

describe('low battery text', () => {
  const window = (usedPercent: number, resetsAt: number | null): UsageWindow => ({ id: 'five_hour', label: '5-hour limit', usedPercent, resetsAt, resetsText: null, minutes: 300 })
  const now = Date.UTC(2026, 10, 9, 12, 0, 0)

  it('spend per task is the change shared between the tasks, and unknown when nothing moved', () => {
    expect(spendPerTask(10, 16, 3)).toBe(2)
    expect(spendPerTask(10, 10, 2)).toBeNull()
    expect(spendPerTask(50, 5, 2)).toBeNull() // the limit reset
    expect(spendPerTask(null, 5, 2)).toBeNull()
    expect(spendPerTask(1, 5, 0)).toBeNull()
  })

  it('tasks left is never negative, never guessed from one task, and falls as less is left', () => {
    fc.assert(
      fc.property(fc.array(fc.double({ min: 0.5, max: 30, noNaN: true }), { maxLength: 8 }), fc.integer({ min: 0, max: 100 }), fc.integer({ min: 0, max: 100 }), (history, a, b) => {
        const lo = Math.min(a, b)
        const hi = Math.max(a, b)
        const x = tasksLeft(history, lo)
        const y = tasksLeft(history, hi)
        if (history.length < SPEND_MIN) {
          expect(x).toBeNull()
          return
        }
        expect(x).toBeGreaterThanOrEqual(0)
        expect(y!).toBeGreaterThanOrEqual(x!)
      }),
    )
  })

  it('says nothing until the limit is low, then says what happens next', () => {
    const reset = now + 6 * 3_600_000
    expect(lowBatteryText(window(60, reset), now, [5, 5])).toBeNull()
    expect(lowBatteryText(window(76, reset), now, [5, 5, 5])).toMatch(/^About 4 tasks left, full again /)
    expect(lowBatteryText(window(90, reset), now, [10, 10])).toMatch(/^About 1 task left, full again /)
    expect(lowBatteryText(window(97, reset), now, [10, 10])).toMatch(/^Less than a task left, full again /)
  })

  it('leaves out what it does not know', () => {
    expect(lowBatteryText(window(90, null), now, [5, 5])).toBe('About 2 tasks left')
    expect(lowBatteryText(window(90, now + 3_600_000), now, [5])).toMatch(/^Running low, full again /)
    expect(lowBatteryText(window(90, null), now, [])).toBe('Running low')
  })

  it('never throws, whatever it is given', () => {
    fc.assert(
      fc.property(fc.double({ min: -50, max: 200, noNaN: true }), fc.option(fc.integer({ min: 0, max: 2 ** 41 }), { nil: null }), fc.array(fc.double({ noNaN: false })), (used, resetsAt, history) => {
        const text = lowBatteryText(window(used, resetsAt), now, history)
        expect(text === null || typeof text === 'string').toBe(true)
      }),
    )
  })
})

describe('capitalizeLabel', () => {
  it('capitalizes the first letter and leaves the rest', () => {
    expect(capitalizeLabel('week (Fable) limit')).toBe('Week (Fable) limit')
    expect(capitalizeLabel('5-hour limit')).toBe('5-hour limit')
    expect(capitalizeLabel('')).toBe('')
  })
})
