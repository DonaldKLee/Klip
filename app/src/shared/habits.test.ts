import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  ANSWERS,
  HABIT_CONSTANTS,
  HABIT_ID_RE,
  OUTCOMES,
  RECORD_FIELDS,
  RUN_WHYS,
  confidence,
  dayNumber,
  daysBetween,
  formatRecord,
  habitDay,
  habitId,
  isWhere,
  localStamp,
  parseLog,
  parseRecord,
  partOfDay,
  prune,
  summarize,
  weekdayOfDate,
  whereFor,
  type HabitContext,
  type HabitRecord,
  type LocalTime,
  type RunHabit,
  type RunWhy,
  type Where,
} from './habits'

/** `2026-11-16` plus n days, at a time of day. */
const day = (n: number, hm = '09:00', from = '2026-09-07'): LocalTime => `${new Date((dayNumber(from) + n) * 86_400_000).toISOString().slice(0, 10)}T${hm}`
const GMAIL: Where = 'site:Gmail'
const run = (at: LocalTime, routine = 'weekly-report', where: Where | undefined = GMAIL, why: RunWhy = 'manual'): HabitRecord =>
  where ? { at, kind: 'routine_run', routine, why, outcome: 'done', where, secs: 60 } : { at, kind: 'routine_run', routine, why, outcome: 'done' }
const answer = (at: LocalTime, a: (typeof ANSWERS)[number], routine = 'weekly-report', where: Where = GMAIL): HabitRecord => ({ at, kind: 'offer_answer', routine, answer: a, where })

// 2026-09-07 is a Monday.
const mondays = (weeks: number, hm = '09:04') => Array.from({ length: weeks }, (_, w) => run(day(w * 7, hm)))

const stampArb = fc
  .tuple(fc.integer({ min: 0, max: 200 }), fc.integer({ min: 0, max: 23 }), fc.integer({ min: 0, max: 59 }))
  .map(([d, h, m]) => day(d, `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`))
const bundleArb = fc.constantFrom('com.apple.Safari', 'com.apple.Preview', 'com.google.Chrome', 'us.zoom.xos', 'dev.kirogo.app', 'org.mozilla.firefox')
const whereArb: fc.Arbitrary<Where> = fc.oneof(bundleArb.map((b) => `app:${b}` as Where), fc.constantFrom('Gmail', 'Expenses', 'Jira board').map((l) => `site:${l}` as Where))
const routineArb = fc.constantFrom('weekly-report', 'email-check', 'file_receipts', 'h-12ab')
const recordArb: fc.Arbitrary<HabitRecord> = fc.oneof(
  fc.record({ at: stampArb, routine: routineArb, why: fc.constantFrom(...RUN_WHYS), outcome: fc.constantFrom(...OUTCOMES), where: fc.option(whereArb, { nil: undefined }), secs: fc.option(fc.integer({ min: 0, max: 86_400 }), { nil: undefined }) }).map((r) => {
    const out: HabitRecord = { at: r.at, kind: 'routine_run', routine: r.routine, why: r.why, outcome: r.outcome }
    if (r.where) out.where = r.where
    if (r.secs !== undefined) out.secs = r.secs
    return out
  }),
  fc.record({ at: stampArb, routine: routineArb, where: fc.option(whereArb, { nil: undefined }) }).map((r): HabitRecord => (r.where ? { at: r.at, kind: 'offer_shown', routine: r.routine, where: r.where } : { at: r.at, kind: 'offer_shown', routine: r.routine })),
  fc.record({ at: stampArb, routine: routineArb, answer: fc.constantFrom(...ANSWERS), where: fc.option(whereArb, { nil: undefined }) }).map((r): HabitRecord => (r.where ? { at: r.at, kind: 'offer_answer', routine: r.routine, answer: r.answer, where: r.where } : { at: r.at, kind: 'offer_answer', routine: r.routine, answer: r.answer })),
  fc.record({ at: stampArb, where: whereArb }).map((r): HabitRecord => ({ at: r.at, kind: 'visit', where: r.where })),
)

describe('the log record', () => {
  it('accepts each kind with exactly its fields', () => {
    expect(parseRecord({ at: '2026-11-16T09:04', kind: 'routine_run', routine: 'weekly-report', why: 'quick_bar', where: 'site:Gmail', outcome: 'done', secs: 210 }).ok).toBe(true)
    expect(parseRecord({ at: '2026-11-16T09:04', kind: 'offer_shown', routine: 'weekly-report', where: 'app:com.apple.Safari' }).ok).toBe(true)
    expect(parseRecord({ at: '2026-11-16T09:04', kind: 'offer_answer', routine: 'h-3f2a', answer: 'later' }).ok).toBe(true)
    expect(parseRecord({ at: '2026-11-16T09:04', kind: 'visit', where: 'app:com.apple.Preview' }).ok).toBe(true)
  })

  it('rejects a missing field, a field of another kind, and bad values', () => {
    expect(parseRecord({ at: '2026-11-16T09:04', kind: 'routine_run', routine: 'x', why: 'manual' }).ok).toBe(false)
    expect(parseRecord({ at: '2026-11-16T09:04', kind: 'visit', where: 'app:com.apple.Preview', routine: 'x' }).ok).toBe(false)
    expect(parseRecord({ at: '2026-11-16T09:04', kind: 'offer_shown', routine: 'x', answer: 'accepted' }).ok).toBe(false)
    expect(parseRecord({ at: '2026-11-16 09:04', kind: 'visit', where: 'app:com.apple.Preview' }).ok).toBe(false)
    expect(parseRecord({ at: '2026-02-30T09:04', kind: 'visit', where: 'app:com.apple.Preview' }).ok).toBe(false)
    expect(parseRecord({ at: '2026-11-16T09:04:31', kind: 'visit', where: 'app:com.apple.Preview' }).ok).toBe(false)
    expect(parseRecord({ at: '2026-11-16T09:04', kind: 'routine_run', routine: 'x', why: 'manual', outcome: 'done', secs: 1.5 }).ok).toBe(false)
    expect(parseRecord({ at: '2026-11-16T09:04', kind: 'routine_run', routine: 'weekly report', why: 'manual', outcome: 'done' }).ok).toBe(false)
    expect(parseRecord(null).ok).toBe(false)
    expect(parseRecord([]).ok).toBe(false)
  })

  it('rejects any extra field, whatever its name or value (property)', () => {
    const extra = fc.string({ minLength: 1, maxLength: 12 }).filter((k) => !(RECORD_FIELDS as readonly string[]).includes(k) && k !== '__proto__')
    fc.assert(
      fc.property(recordArb, extra, fc.jsonValue(), (r, k, v) => {
        expect(parseRecord(r).ok).toBe(true)
        expect(parseRecord({ ...r, [k]: v }).ok).toBe(false)
      }),
    )
  })

  it('rejects any where that looks like a URL, a path or a window title (property)', () => {
    const rejectedBoth = (s: string) => {
      expect(isWhere(`app:${s}`)).toBe(false)
      expect(isWhere(`site:${s}`)).toBe(false)
      expect(parseRecord({ at: '2026-11-16T09:04', kind: 'visit', where: `app:${s}` }).ok).toBe(false)
      expect(parseRecord({ at: '2026-11-16T09:04', kind: 'visit', where: `site:${s}` }).ok).toBe(false)
    }
    // Anything with a scheme, a path, a query or an address in it.
    fc.assert(fc.property(fc.webUrl({ withQueryParameters: true, withFragments: true }), rejectedBoth))
    fc.assert(fc.property(fc.tuple(fc.string(), fc.constantFrom(':', '/', '\\', '?', '#', '=', '@', '~/'), fc.string()).map(([a, b, c]) => a + b + c), rejectedBoth))
    // A web host: a name and a common top-level domain, with or without www.
    const host = fc.tuple(fc.boolean(), fc.stringMatching(/^[a-z][a-z0-9-]{0,15}(\.[a-z][a-z0-9-]{0,15}){0,2}$/), fc.constantFrom('com', 'org', 'net', 'io', 'co', 'ai', 'uk', 'de')).map(([www, n, t]) => `${www ? 'www.' : ''}${n}.${t}`)
    fc.assert(fc.property(host, rejectedBoth))
    // Window titles: separators, brackets, file names.
    const word = fc.stringMatching(/^[A-Z][a-z]{1,10}$/)
    const title = fc.oneof(
      fc.tuple(word, fc.constantFrom(' — ', ' – ', ' | ', ' (3) '), word).map(([a, b, c]) => a + b + c),
      fc.tuple(word, fc.constantFrom('.pdf', '.docx', '.xlsx', '.png', '.txt')).map(([a, b]) => a + b),
    )
    fc.assert(fc.property(title, rejectedBoth))
    // A site label never has a dot in it.
    fc.assert(fc.property(fc.string(), fc.string(), (a, b) => {
      expect(isWhere(`site:${a}.${b}`)).toBe(false)
    }))
    expect(isWhere('app:com.apple.Safari')).toBe(true)
    expect(isWhere('site:Gmail')).toBe(true)
    expect(isWhere('site:Gmail.com')).toBe(false)
    expect(isWhere('site: Gmail')).toBe(false)
    expect(isWhere('Gmail')).toBe(false)
    // Labels are short names: at most 4 words and no account or card numbers.
    expect(isWhere('site:Bank of America')).toBe(true)
    expect(isWhere('site:Route 66')).toBe(true)
    expect(isWhere('site:acct 12345')).toBe(false)
    expect(isWhere('site:my weekly team sync notes')).toBe(false)
  })

  it('a site label is recorded only when it is on the watch list; otherwise the app', () => {
    expect(whereFor({ bundleId: 'com.apple.Safari', site: 'Gmail' }, ['Gmail'])).toBe('site:Gmail')
    expect(whereFor({ bundleId: 'com.apple.Safari', site: 'Secret project plan' }, ['Gmail'])).toBe('app:com.apple.Safari')
    expect(whereFor({ bundleId: 'https://evil.example', site: null }, [])).toBeNull()
    expect(parseRecord({ at: '2026-11-16T09:04', kind: 'visit', where: 'site:Chase' }, { labels: ['Gmail'] }).ok).toBe(false)
  })

  it('formatRecord and parseLog round-trip; bad lines are skipped and counted (property)', () => {
    fc.assert(
      fc.property(fc.array(recordArb, { maxLength: 30 }), (rs) => {
        const text = rs.map((r) => formatRecord(r)).join('\n')
        expect(parseLog(`${text}\nnot json\n{"at":"2026-11-16T09:04","kind":"visit","where":"app:com.apple.Safari","title":"x"}\n`)).toEqual({ records: rs, bad: 2 })
      }),
    )
  })

  it('writes the fields in the spec order and nothing else', () => {
    const line = formatRecord({ secs: 5, outcome: 'done', where: GMAIL, why: 'manual', routine: 'r', kind: 'routine_run', at: '2026-11-16T09:04' } as HabitRecord)
    expect(line).toBe('{"at":"2026-11-16T09:04","kind":"routine_run","routine":"r","why":"manual","where":"site:Gmail","outcome":"done","secs":5}')
    expect(formatRecord({ at: '2026-11-16T09:04', kind: 'visit', where: 'app:https://x' as Where })).toBeNull()
  })
})

describe('times', () => {
  it('parts of day have the preference-memory boundaries', () => {
    expect(['04:59', '05:00', '11:59', '12:00', '16:59', '17:00', '23:59', '00:00'].map((t) => partOfDay(`2026-11-16T${t}`))).toEqual(['evening', 'morning', 'morning', 'afternoon', 'afternoon', 'evening', 'evening', 'evening'])
  })

  it('an evening runs on past midnight: 00:30 Tuesday is still Monday evening', () => {
    expect(habitDay('2026-11-17T00:30')).toBe('2026-11-16')
    expect(habitDay('2026-11-17T05:00')).toBe('2026-11-17')
    expect(habitDay('2026-01-01T01:00')).toBe('2025-12-31')
    expect(weekdayOfDate('2026-11-16')).toBe('mon')
  })

  it('day arithmetic across DST changes is calendar arithmetic', () => {
    // US DST starts 2026-03-08 and ends 2026-11-01.
    expect(daysBetween('2026-03-07T23:30', '2026-03-09T00:10')).toBe(2)
    expect(daysBetween('2026-10-31T09:00', '2026-11-02T09:00')).toBe(2)
    expect(weekdayOfDate('2026-03-08')).toBe('sun')
    expect(weekdayOfDate('2026-11-01')).toBe('sun')
    // A day's weight across the change is exactly one day's, not 23 or 25 hours'.
    const ctx: HabitContext = { routine: 'weekly-report', where: GMAIL, part: 'morning' }
    const a = confidence([run('2026-03-07T09:00'), answer('2026-03-07T09:00', 'dismissed')], ctx, '2026-03-09T09:00')
    expect(a).toBeCloseTo(0.5)
  })

  it('localStamp uses the local clock, and both 01:30s of a fall-back night stamp the same', () => {
    const g = globalThis as unknown as { process?: { env: Record<string, string | undefined> } }
    const env = g.process?.env
    if (!env) return
    const before = env.TZ
    env.TZ = 'America/New_York'
    try {
      expect(localStamp(Date.UTC(2026, 10, 1, 5, 30))).toBe('2026-11-01T01:30')
      expect(localStamp(Date.UTC(2026, 10, 1, 6, 30))).toBe('2026-11-01T01:30')
      expect(localStamp(Date.UTC(2026, 2, 8, 7, 30))).toBe('2026-03-08T03:30')
    } finally {
      if (before === undefined) delete env.TZ
      else env.TZ = before
    }
  })
})

describe('retention', () => {
  it('keeps 90 days, drops older ones, and keeps a record from the future (the clock went back)', () => {
    const now = '2026-12-31T12:00'
    const log = [run('2026-10-01T09:00'), run('2026-10-03T09:00'), run('2027-01-05T09:00')]
    expect(prune(log, now).map((r) => r.at)).toEqual(['2026-10-03T09:00', '2027-01-05T09:00'])
    expect(prune([], now)).toEqual([])
  })

  it('caps the log at 5,000 lines, dropping the oldest first', () => {
    const log = Array.from({ length: 6000 }, (_, i): HabitRecord => ({ at: day(Math.floor(i / 100), '09:00'), kind: 'visit', where: `app:com.example${i}.app` as Where }))
    const out = prune(log, day(60))
    expect(out).toHaveLength(HABIT_CONSTANTS.maxLines)
    expect(out[0]).toBe(log[1000])
    expect(out[out.length - 1]).toBe(log[5999])
  })

  it('never grows the log and is idempotent (property)', () => {
    fc.assert(
      fc.property(fc.array(recordArb, { maxLength: 60 }), stampArb, (log, now) => {
        const once = prune(log, now)
        expect(once.length).toBeLessThanOrEqual(log.length)
        expect(prune(once, now)).toEqual(once)
      }),
    )
  })
})

describe('confidence', () => {
  const ctx: HabitContext = { routine: 'weekly-report', where: GMAIL, part: 'morning' }
  const ctxRecordArb = fc.tuple(fc.integer({ min: 0, max: 80 }), fc.constantFrom('06:00', '09:30', '11:00'), fc.constantFrom('manual', 'quick_bar', 'accepted', 'dismissed', 'ignored', 'later', 'schedule')).map(([d, t, k]): HabitRecord =>
    k === 'manual' || k === 'quick_bar' || k === 'schedule' ? run(day(d, t), ctx.routine, ctx.where, k) : answer(day(d, t), k as (typeof ANSWERS)[number]),
  )

  it('is 0 with no evidence, and 1 with only yeses', () => {
    expect(confidence([], ctx, day(10))).toBe(0)
    expect(confidence(mondays(3), ctx, day(30))).toBe(1)
  })

  it('is monotone in accepted offers and runs the user started (property)', () => {
    fc.assert(
      fc.property(fc.array(ctxRecordArb, { maxLength: 30 }), fc.integer({ min: 0, max: 80 }), fc.constantFrom('manual', 'accepted', 'hey_klip'), (log, d, k) => {
        const now = day(90)
        const extra = k === 'accepted' ? answer(day(d), 'accepted') : run(day(d), ctx.routine, ctx.where, k as 'manual')
        expect(confidence([...log, extra], ctx, now)).toBeGreaterThanOrEqual(confidence(log, ctx, now) - 1e-12)
      }),
    )
  })

  it('is anti-monotone in dismissed and ignored offers (property)', () => {
    fc.assert(
      fc.property(fc.array(ctxRecordArb, { maxLength: 30 }), fc.integer({ min: 0, max: 80 }), fc.constantFrom('dismissed', 'ignored', 'never'), (log, d, k) => {
        const now = day(90)
        expect(confidence([...log, answer(day(d), k as 'dismissed')], ctx, now)).toBeLessThanOrEqual(confidence(log, ctx, now) + 1e-12)
      }),
    )
  })

  it('weights by recency: a recent yes outweighs an old no, with a 21-day half-life', () => {
    const now = day(42)
    const c = confidence([answer(day(0), 'dismissed'), run(day(42))], ctx, now)
    // The no is two half-lives old: weight 1/4. 1 / (1 + 0.25) = 0.8.
    expect(c).toBeCloseTo(0.8, 6)
    expect(confidence([run(day(0)), answer(day(42), 'dismissed')], ctx, now)).toBeCloseTo(0.2, 6)
  })

  it('ignores evidence from another place, part of day or Routine, and Scheduled runs', () => {
    const now = day(20)
    expect(confidence([answer(day(1), 'dismissed', 'weekly-report', 'site:Jira board'), answer(day(1, '14:00'), 'dismissed'), answer(day(1), 'dismissed', 'other'), run(day(2))], ctx, now)).toBe(1)
    expect(confidence([run(day(2), ctx.routine, ctx.where, 'schedule')], ctx, now)).toBe(0)
  })
})

describe('summarize', () => {
  it('six Monday mornings in Gmail make a Monday-morning habit', () => {
    const s = summarize(mondays(6), day(42, '08:00'))
    const h = s.habits[0] as RunHabit
    expect(s.habits).toHaveLength(1)
    expect(h).toMatchObject({ kind: 'run', routine: 'weekly-report', where: GMAIL, part: 'morning', days: 'mon', runs: 6, evidenceDays: 6, fromOffer: false })
    expect(h.id).toMatch(HABIT_ID_RE)
    expect(h.confidence).toBe(1)
    expect(s.routines).toEqual([{ routine: 'weekly-report', runs: 6, done: 6, stopped: 0, failed: 0, lastAt: day(35, '09:04'), lastWhy: 'manual', lastWhere: GMAIL }])
  })

  it('needs 3 runs from one place, 2 in one part of day, and 3 different days', () => {
    const now = day(30)
    expect(summarize([run(day(0)), run(day(1))], now).habits).toEqual([])
    // Three runs on one busy afternoon are not a pattern.
    expect(summarize([run(day(0, '13:00')), run(day(0, '14:00')), run(day(0, '15:00'))], now).habits).toEqual([])
    // Three days, but a different part of day each time.
    expect(summarize([run(day(0, '08:00')), run(day(1, '13:00')), run(day(2, '20:00'))], now).habits).toEqual([])
    // Three places, one run each.
    expect(summarize([run(day(0)), run(day(1), undefined, 'site:Expenses'), run(day(2), undefined, 'app:com.apple.Safari')], now).habits).toEqual([])
    expect(summarize([run(day(0, '08:00')), run(day(1, '09:00')), run(day(2, '20:00'))], now).habits).toMatchObject([{ kind: 'run', part: 'morning', days: null, runs: 3 }])
  })

  it('a Scheduled run happens by itself and never makes a habit; one started from an offer does', () => {
    const now = day(30)
    expect(summarize([0, 7, 14].map((d) => run(day(d), undefined, GMAIL, 'schedule')), now).habits).toEqual([])
    expect(summarize([run(day(0), undefined, GMAIL, 'offer'), run(day(7)), run(day(14))], now).habits).toMatchObject([{ fromOffer: true }])
  })

  it('weekday patterns: 3 of the last 4 on one weekday, or all on Monday to Friday', () => {
    const now = day(40)
    expect((summarize([run(day(0)), run(day(7)), run(day(9)), run(day(14))], now).habits[0] as RunHabit).days).toBe('mon')
    expect((summarize([run(day(0)), run(day(1)), run(day(2)), run(day(3))], now).habits[0] as RunHabit).days).toBe('weekdays')
    expect((summarize([run(day(0)), run(day(5)), run(day(9)), run(day(13))], now).habits[0] as RunHabit).days).toBeNull()
  })

  it('an empty log says nothing', () => {
    expect(summarize([], day(0))).toEqual({ habits: [], routines: [] })
  })

  it('runs on DST change days count as ordinary days', () => {
    // Sundays around the US fall-back change (2026-11-01), including both 01:30s of that night (evening).
    const log = [run('2026-10-25T01:30'), run('2026-11-01T01:30'), run('2026-11-01T01:30'), run('2026-11-08T01:30')]
    const h = summarize(log, '2026-11-10T09:00').habits[0] as RunHabit
    expect(h).toMatchObject({ part: 'evening', runs: 4, evidenceDays: 3, days: 'sat' })
  })

  it('the same log in any order (a clock that went backwards) gives the same summary (property)', () => {
    const distinct = fc.uniqueArray(recordArb, { maxLength: 40, selector: (r) => r.at })
    fc.assert(
      fc.property(distinct, fc.integer({ min: 0, max: 1000 }), (log, seed) => {
        const shuffled = [...log].sort((a, b) => ((a.at.charCodeAt(15) * 31 + seed) % 7) - ((b.at.charCodeAt(15) * 31 + seed) % 7))
        expect(summarize(shuffled, day(120))).toEqual(summarize(log, day(120)))
      }),
    )
  })

  it('ids are stable, unique and shaped h-xxxx (property)', () => {
    fc.assert(
      fc.property(fc.array(recordArb, { maxLength: 80 }), (log) => {
        const a = summarize(log, day(100)).habits.map((h) => h.id)
        expect(summarize(log, day(100)).habits.map((h) => h.id)).toEqual(a)
        expect(new Set(a).size).toBe(a.length)
        for (const id of a) expect(id).toMatch(HABIT_ID_RE)
      }),
    )
    expect(habitId('run\nweekly-report\nsite:Gmail\nmorning')).toBe(habitId('run\nweekly-report\nsite:Gmail\nmorning'))
  })

  it('notices the same pair of apps worked back and forth on 4 weekdays in 3 weeks, same part of day', () => {
    const PREVIEW: Where = 'app:com.apple.Preview'
    const SAFARI: Where = 'app:com.apple.Safari'
    const bout = (d: number): HabitRecord[] => [
      { at: day(d, '14:00'), kind: 'visit', where: PREVIEW },
      { at: day(d, '14:02'), kind: 'visit', where: SAFARI },
      { at: day(d, '14:05'), kind: 'visit', where: PREVIEW },
    ]
    // Mon, Wed, Fri of week 1 and Tue of week 2.
    const four = [0, 2, 4, 8].flatMap(bout)
    const s = summarize(four, day(10))
    expect(s.habits).toMatchObject([{ kind: 'pair', from: 'com.apple.Preview', to: 'com.apple.Safari', part: 'afternoon', days: 4 }])
    // Three weekdays, or a weekend day as the fourth, is not enough.
    expect(summarize([0, 2, 4].flatMap(bout), day(10)).habits).toEqual([])
    expect(summarize([0, 2, 4, 5].flatMap(bout), day(10)).habits).toEqual([])
    // Too slow a back-and-forth is not one.
    const slow = [0, 2, 4, 8].flatMap((d): HabitRecord[] => [{ at: day(d, '14:00'), kind: 'visit', where: PREVIEW }, { at: day(d, '14:30'), kind: 'visit', where: SAFARI }, { at: day(d, '14:45'), kind: 'visit', where: PREVIEW }])
    expect(summarize(slow, day(10)).habits).toEqual([])
    // Older than 3 weeks no longer counts.
    expect(summarize(four, day(30)).habits).toEqual([])
  })

  it('notices offers that are usually turned down in one part of the day', () => {
    const log = [answer(day(0, '08:00'), 'dismissed', 'email-check'), answer(day(1, '08:00'), 'later', 'email-check'), answer(day(2, '08:00'), 'ignored', 'email-check'), answer(day(3, '08:00'), 'accepted', 'email-check'), answer(day(4, '08:00'), 'dismissed', 'email-check'), answer(day(5, '08:00'), 'dismissed', 'email-check')]
    // The timed-out one (ignored) counts as neither (D73).
    expect(summarize(log, day(6)).habits).toMatchObject([{ kind: 'decline', routine: 'email-check', part: 'morning', noes: 4, yeses: 1 }])
    expect(summarize(log.slice(0, 2), day(6)).habits).toEqual([])
  })
})
