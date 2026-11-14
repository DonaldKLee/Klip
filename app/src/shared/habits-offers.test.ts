import fc from 'fast-check'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ANSWERS, HABIT_CONSTANTS, dayNumber, habitId, partOfDay, patternKey, summarize, type HabitRecord, type LocalTime, type OfferAnswer, type RunWhy, type Where } from './habits'
import { NO_RULES, parseHabits, type HabitRules } from './habits-file'
import { jaccard, makeRoutineOffer, normalizedWords, offerBudget, runRoutineOffer, similarRequest, whyLine, type ChatMessage, type FrontPlace, type MakeOfferInput, type RunOfferInput } from './habits-offers'
import type { CopyLoop } from './repetition'

const day = (n: number, hm = '09:00', from = '2026-09-07'): LocalTime => `${new Date((dayNumber(from) + n) * 86_400_000).toISOString().slice(0, 10)}T${hm}`
const GMAIL: Where = 'site:Gmail'
const IN_GMAIL: FrontPlace = { bundleId: 'com.apple.Safari', site: 'Gmail', appName: 'Safari' }
const run = (at: LocalTime, routine = 'weekly-report', where: Where = GMAIL, why: RunWhy = 'manual'): HabitRecord => ({ at, kind: 'routine_run', routine, why, outcome: 'done', where })
const shown = (at: LocalTime, routine = 'weekly-report', where: Where = GMAIL): HabitRecord => ({ at, kind: 'offer_shown', routine, where })
const answer = (at: LocalTime, a: OfferAnswer, routine = 'weekly-report', where: Where = GMAIL): HabitRecord => ({ at, kind: 'offer_answer', routine, answer: a, where })
/** Six Monday mornings of "Weekly report" in Gmail. 2026-09-07 is a Monday. */
const SIX_MONDAYS = Array.from({ length: 6 }, (_, w) => run(day(w * 7, '09:04')))
const rulesOf = (body: string): HabitRules => {
  const p = parseHabits(`---\n---\n## Rules\n${body}\n`)
  if (!p.ok) throw new Error(p.error)
  return p.rules
}

const base = (over: Partial<RunOfferInput> = {}): RunOfferInput => ({
  log: SIX_MONDAYS,
  now: day(42, '09:10'),
  rules: NO_RULES,
  tombstones: new Set(),
  nudge: { ok: true },
  budget: 3,
  front: IN_GMAIL,
  routines: [{ id: 'weekly-report', running: false }],
  ...over,
})

const LOOP: CopyLoop = { from: { bundleId: 'com.apple.Preview', name: 'Preview' }, to: { bundleId: 'com.apple.Safari', name: 'Safari' }, rounds: 4 }
const make = (over: Partial<MakeOfferInput> = {}): MakeOfferInput => ({ log: [], now: day(42, '14:00'), rules: NO_RULES, tombstones: new Set(), nudge: { ok: true }, budget: 3, front: { bundleId: 'com.apple.Safari', site: null }, ...over })

describe('Run X now?', () => {
  it('six Monday mornings in Gmail: on the seventh Monday morning, in Gmail, Klip offers it', () => {
    const o = runRoutineOffer(base())
    expect(o).toMatchObject({ kind: 'run', routine: 'weekly-report', where: GMAIL, part: 'morning', days: 'mon', runs: 6, confidence: 1 })
    expect(o!.id).toBe(summarize(SIX_MONDAYS, day(42)).habits[0]!.id)
    expect(whyLine(o!)).toBe('You ran this 6 times in Gmail, usually on Monday mornings, last on Oct 12 (confidence 100%).')
    // The place as people know it, when the caller has the app's shown name.
    expect(whyLine(o!, 'Google Chrome')).toBe('You ran this 6 times in Google Chrome, usually on Monday mornings, last on Oct 12 (confidence 100%).')
  })

  it('only there, then: not elsewhere, not in the afternoon, not on Tuesday', () => {
    expect(runRoutineOffer(base({ front: { bundleId: 'com.apple.Safari', site: null } }))).toBeNull()
    expect(runRoutineOffer(base({ front: null }))).toBeNull()
    expect(runRoutineOffer(base({ now: day(42, '13:00') }))).toBeNull()
    expect(runRoutineOffer(base({ now: day(43, '09:10') }))).toBeNull()
  })

  it('not when it already ran today, is running, was deleted, or the clock went back past a run', () => {
    expect(runRoutineOffer(base({ log: [...SIX_MONDAYS, run(day(42, '08:00'), 'weekly-report', 'app:com.apple.Safari', 'schedule')] }))).toBeNull()
    expect(runRoutineOffer(base({ routines: [{ id: 'weekly-report', running: true }] }))).toBeNull()
    expect(runRoutineOffer(base({ routines: [] }))).toBeNull()
    expect(runRoutineOffer(base({ routines: [{ id: 'other', running: false }] }))).toBeNull()
    expect(runRoutineOffer(base({ log: [...SIX_MONDAYS, run(day(50, '09:00'))] }))).toBeNull()
  })

  it('not when allowNudge says no, the budget is spent, or a rule blocks it', () => {
    expect(runRoutineOffer(base({ nudge: { ok: false, why: 'quiet_hours' } }))).toBeNull()
    expect(runRoutineOffer(base({ budget: 0 }))).toBeNull()
    expect(runRoutineOffer(base({ log: [...SIX_MONDAYS, shown(day(42, '08:00'), 'other'), shown(day(42, '08:30'), 'other2')], budget: 2 }))).toBeNull()
    expect(runRoutineOffer(base({ rules: rulesOf('- never suggest on: gmail') }))).toBeNull()
    expect(runRoutineOffer(base({ rules: rulesOf('- never suggest on: Safari') }))).toBeNull()
    expect(runRoutineOffer(base({ rules: rulesOf('- quiet: mon before 10:00') }))).toBeNull()
    expect(runRoutineOffer(base({ rules: rulesOf('- max offers per day: 0') }))).toBeNull()
    expect(runRoutineOffer(base({ rules: rulesOf('- quiet: weekends\n- never suggest on: Chase') }))).not.toBeNull()
  })

  it('not when its habit was tombstoned', () => {
    const id = summarize(SIX_MONDAYS, day(42)).habits[0]!.id
    expect(runRoutineOffer(base({ tombstones: new Set([id]) }))).toBeNull()
  })

  it('once a day, and "Never here" means never in that place', () => {
    expect(runRoutineOffer(base({ log: [...SIX_MONDAYS, shown(day(42, '09:05')), answer(day(42, '09:06'), 'later')] }))).toBeNull()
    expect(runRoutineOffer(base({ log: [...SIX_MONDAYS, shown(day(35, '10:00')), answer(day(35, '10:01'), 'never')] }))).toBeNull()
  })

  it('3 soft nos in a row stop it; dismissals lower its confidence until it stops', () => {
    const later = [42, 49, 56].flatMap((d) => [shown(day(d, '09:10')), answer(day(d, '09:11'), 'later')])
    expect(runRoutineOffer(base({ log: [...SIX_MONDAYS, ...later.slice(0, 4)], now: day(63, '09:10') }))).not.toBeNull()
    expect(runRoutineOffer(base({ log: [...SIX_MONDAYS, ...later], now: day(63, '09:10') }))).toBeNull()
    // Shown and never answered, or timed out, was most likely never seen: it doesn't stop it (D73).
    expect(runRoutineOffer(base({ log: [...SIX_MONDAYS, shown(day(42, '09:10')), shown(day(49, '09:10')), shown(day(56, '09:10'))], now: day(63, '09:10') }))).not.toBeNull()
    const unseen = [42, 49, 56].flatMap((d) => [shown(day(d, '09:10')), answer(day(d, '09:11'), 'ignored')])
    expect(runRoutineOffer(base({ log: [...SIX_MONDAYS, ...unseen], now: day(63, '09:10') }))).not.toBeNull()
    const dismissed = (n: number) => Array.from({ length: n }, (_, i) => [shown(day(42 + i * 7, '09:10')), answer(day(42 + i * 7, '09:11'), 'dismissed')]).flat()
    const c1 = runRoutineOffer(base({ log: [...SIX_MONDAYS, ...dismissed(1)], now: day(49, '09:10') }))!.confidence
    expect(c1).toBeLessThan(1)
    expect(c1).toBeGreaterThanOrEqual(HABIT_CONSTANTS.minConfidence)
    // Two "Less often" after six weeks of runs bring it under 0.6, so it stops.
    const second = [...SIX_MONDAYS, ...dismissed(2)]
    const h = summarize(second, day(56, '09:10')).habits[0]
    expect(h?.kind === 'run' && h.confidence).toBeLessThan(HABIT_CONSTANTS.minConfidence)
    expect(runRoutineOffer(base({ log: second, now: day(56, '09:10') }))).toBeNull()
  })

  it('an accepted offer counts for it, like a run started by hand', () => {
    const before = [run(day(0, '09:00')), run(day(7, '09:00')), answer(day(14, '09:00'), 'dismissed'), run(day(14, '09:40'))]
    const log = [...before, answer(day(21, '09:00'), 'accepted'), run(day(21, '09:01'), undefined, undefined, 'offer')]
    const without = runRoutineOffer(base({ log: before, now: day(28, '09:10') }))!.confidence
    const withYes = runRoutineOffer(base({ log, now: day(28, '09:10') }))!.confidence
    expect(withYes).toBeGreaterThan(without)
  })

  it('evening habits run past midnight: one run at 23:55 counts until 05:00', () => {
    const evenings = [0, 1, 2].map((d) => run(day(d, '23:30')))
    const routines = [{ id: 'weekly-report', running: false }]
    expect(runRoutineOffer(base({ log: evenings, now: day(3, '23:50'), routines }))).toMatchObject({ part: 'evening', days: 'weekdays' })
    const ranLate = [...evenings, run(day(3, '23:55'))]
    expect(runRoutineOffer(base({ log: ranLate, now: day(4, '00:10'), routines }))).toBeNull()
    expect(runRoutineOffer(base({ log: ranLate, now: day(4, '18:00'), routines }))).not.toBeNull()
    // A run at 00:20 is the evening before, so that evening is done.
    expect(runRoutineOffer(base({ log: [...evenings, run(day(4, '00:20'))], now: day(3, '23:59'), routines }))).toBeNull()
  })

  it('works across DST change days', () => {
    // Sunday mornings before the US fall-back change; offered on the change day itself.
    const sundays = ['2026-10-11T10:00', '2026-10-18T10:00', '2026-10-25T10:00'].map((at) => run(at))
    expect(runRoutineOffer(base({ log: sundays, now: '2026-11-01T10:05' }))).toMatchObject({ days: 'sun' })
    const spring = ['2026-02-15T10:00', '2026-02-22T10:00', '2026-03-01T10:00'].map((at) => run(at))
    expect(runRoutineOffer(base({ log: spring, now: '2026-03-08T10:05' }))).toMatchObject({ days: 'sun' })
  })

  it('two Routines with the same name are two habits, offered by id', () => {
    const log = [...SIX_MONDAYS, ...Array.from({ length: 4 }, (_, w) => run(day(w * 7, '09:20'), 'weekly-report-2'))]
    const routines = [{ id: 'weekly-report', running: false }, { id: 'weekly-report-2', running: false }]
    const first = runRoutineOffer(base({ log, routines }))!
    expect(first.routine).toBe('weekly-report')
    const second = runRoutineOffer(base({ log, routines: [routines[1]!] }))!
    expect(second.routine).toBe('weekly-report-2')
    expect(second.id).not.toBe(first.id)
  })

  it('with an empty log there is nothing to offer', () => {
    expect(runRoutineOffer(base({ log: [] }))).toBeNull()
  })
})

describe('Make this a Routine?', () => {
  it('offers on a copy loop, once a day, and never again after a yes, a no or never', () => {
    const o = makeRoutineOffer(make({ copyLoop: LOOP }))
    expect(o).toMatchObject({ kind: 'make', signal: 'copy_loop', from: { name: 'Preview' }, to: { name: 'Safari' }, rounds: 4 })
    expect(o!.id).toBe(habitId(patternKey({ signal: 'copy_loop', from: 'com.apple.Preview', to: 'com.apple.Safari' })))
    expect(whyLine(o!)).toBe('You copied from Preview into Safari 4 times in the last 5 minutes.')
    const at = day(42, '13:00')
    expect(makeRoutineOffer(make({ copyLoop: LOOP, log: [shown(at, o!.id)] }))).toBeNull()
    expect(makeRoutineOffer(make({ copyLoop: LOOP, log: [shown(day(40), o!.id), answer(day(40), 'later', o!.id)] }))).not.toBeNull()
    for (const a of ['accepted', 'dismissed', 'never'] as const) expect(makeRoutineOffer(make({ copyLoop: LOOP, log: [shown(day(10), o!.id), answer(day(10), a, o!.id)] }))).toBeNull()
    const soft = [30, 35, 40].flatMap((d) => [shown(day(d), o!.id), answer(day(d), 'later', o!.id)])
    expect(makeRoutineOffer(make({ copyLoop: LOOP, log: soft }))).toBeNull()
  })

  it('respects allowNudge, the budget, quiet rules, never-on rules and tombstones', () => {
    const id = habitId(patternKey({ signal: 'copy_loop', from: 'com.apple.Preview', to: 'com.apple.Safari' }))
    expect(makeRoutineOffer(make({ copyLoop: LOOP, nudge: { ok: false, why: 'busy' } }))).toBeNull()
    expect(makeRoutineOffer(make({ copyLoop: LOOP, budget: 0 }))).toBeNull()
    expect(makeRoutineOffer(make({ copyLoop: LOOP, rules: rulesOf('- quiet: daily after 12:00') }))).toBeNull()
    expect(makeRoutineOffer(make({ copyLoop: LOOP, rules: rulesOf('- never suggest on: Preview') }))).toBeNull()
    expect(makeRoutineOffer(make({ copyLoop: LOOP, tombstones: new Set([id]) }))).toBeNull()
  })

  it('offers on a request sent again, holding only chat ids and a count', () => {
    const similar = { chatIds: ['c1', 'c2', 'c3'], count: 3 }
    const o = makeRoutineOffer(make({ similar }))
    expect(o).toEqual({ kind: 'make', id: habitId(patternKey({ signal: 'similar_request', firstChat: 'c1' })), signal: 'similar_request', chatIds: ['c1', 'c2', 'c3'], count: 3 })
    expect(whyLine(o!)).toBe('You sent agents a similar message on 3 different days in the last 14 days.')
    expect(makeRoutineOffer(make({ similar: { chatIds: ['c1'], count: 2 } }))).toBeNull()
  })

  it('offers on the same pair of apps worked back and forth, when one of them is in front in that part of day', () => {
    const PREVIEW: Where = 'app:com.apple.Preview'
    const SAFARI: Where = 'app:com.apple.Safari'
    const log = [0, 1, 2, 3].flatMap((d): HabitRecord[] => [
      { at: day(35 + d, '14:00'), kind: 'visit', where: PREVIEW },
      { at: day(35 + d, '14:01'), kind: 'visit', where: SAFARI },
      { at: day(35 + d, '14:03'), kind: 'visit', where: PREVIEW },
    ])
    const apps = new Map([['com.apple.Preview', 'Preview'], ['com.apple.Safari', 'Safari']])
    const o = makeRoutineOffer(make({ log, apps, now: day(42, '14:00') }))
    expect(o).toMatchObject({ signal: 'app_pair', from: { name: 'Preview' }, to: { name: 'Safari' }, part: 'afternoon', days: 4 })
    expect(whyLine(o!)).toBe('You went back and forth between Preview and Safari in the afternoon on 4 weekdays in the last 3 weeks.')
    expect(makeRoutineOffer(make({ log, apps, now: day(42, '09:00') }))).toBeNull()
    expect(makeRoutineOffer(make({ log, apps, now: day(42, '14:00'), front: { bundleId: 'com.apple.Notes', site: null } }))).toBeNull()
  })
})

describe('same request, again', () => {
  const msg = (chatId: string, at: LocalTime, text: string): ChatMessage => ({ chatId, at, text })

  it('fires on 3 different days within 14 with word overlap of at least 0.6', () => {
    const history = [msg('c1', day(0), 'Find new remote TypeScript jobs and list them'), msg('c2', day(5), 'find remote typescript jobs, list them!'), msg('c9', day(5, '10:00'), 'what is the weather')]
    const r = similarRequest(history, msg('c3', day(10), 'Find new remote TypeScript jobs, then list them'))
    expect(r).toEqual({ chatIds: ['c1', 'c2', 'c3'], count: 3 })
  })

  it('needs 3 different days, inside 14 days, and enough overlap', () => {
    const t = 'Find new remote TypeScript jobs and list them'
    expect(similarRequest([msg('c1', day(10, '08:00'), t), msg('c2', day(10, '09:00'), t)], msg('c3', day(10, '10:00'), t))).toBeNull()
    expect(similarRequest([msg('c1', day(0), t), msg('c2', day(5), t)], msg('c3', day(14), t))).toBeNull()
    expect(similarRequest([msg('c1', day(1), t), msg('c2', day(5), t)], msg('c3', day(14), t))).not.toBeNull()
    expect(similarRequest([msg('c1', day(1), 'Find old Python jobs in Berlin'), msg('c2', day(5), t)], msg('c3', day(10), t))).toBeNull()
    // Short messages never count: "ok thanks" is not a request.
    expect(similarRequest([msg('c1', day(1), 'ok thanks'), msg('c2', day(5), 'ok thanks')], msg('c3', day(10), 'ok thanks'))).toBeNull()
    // A message from the future (the clock went back) doesn't count.
    expect(similarRequest([msg('c1', day(1), t), msg('c2', day(20), t)], msg('c3', day(10), t))).toBeNull()
  })

  it('word overlap is Jaccard on normalized words', () => {
    expect(jaccard(normalizedWords('The Weekly REPORT, please!'), normalizedWords('weekly report'))).toBe(1)
    expect(jaccard(normalizedWords('a b'), normalizedWords(''))).toBe(0)
    expect(jaccard(new Set(['x', 'y']), new Set(['y', 'z']))).toBeCloseTo(1 / 3)
  })
})

// ---- properties ------------------------------------------------------------------------

const WHERES: Where[] = [GMAIL, 'site:Expenses', 'app:com.apple.Safari', 'app:com.apple.Preview']
const FRONTS: FrontPlace[] = [IN_GMAIL, { bundleId: 'com.apple.Safari', site: 'Expenses' }, { bundleId: 'com.apple.Safari', site: null }, { bundleId: 'com.apple.Preview', site: null }, { bundleId: 'com.apple.Notes', site: null }]
const ROUTINES = ['weekly-report', 'email-check', 'expenses']
const histRecord: fc.Arbitrary<HabitRecord> = fc.oneof(
  { weight: 5, arbitrary: fc.tuple(fc.integer({ min: 0, max: 48 }), fc.constantFrom('07:00', '09:00', '09:30', '13:00', '15:00', '20:00', '23:50', '00:30'), fc.constantFrom(...ROUTINES), fc.constantFrom(...WHERES), fc.constantFrom<RunWhy>('manual', 'quick_bar', 'offer', 'schedule')).map(([d, t, r, w, why]) => run(day(d, t), r, w, why)) },
  { weight: 2, arbitrary: fc.tuple(fc.integer({ min: 0, max: 48 }), fc.constantFrom('09:00', '14:00', '20:00'), fc.constantFrom(...ROUTINES), fc.constantFrom(...WHERES), fc.constantFrom(...ANSWERS)).map(([d, t, r, w, a]) => answer(day(d, t), a, r, w)) },
  { weight: 1, arbitrary: fc.tuple(fc.integer({ min: 0, max: 48 }), fc.constantFrom('09:00', '14:00'), fc.constantFrom(...ROUTINES), fc.constantFrom(...WHERES)).map(([d, t, r, w]) => shown(day(d, t), r, w)) },
  { weight: 2, arbitrary: fc.tuple(fc.integer({ min: 30, max: 48 }), fc.integer({ min: 0, max: 50 }), fc.constantFrom<Where>('app:com.apple.Safari', 'app:com.apple.Preview')).map(([d, m, w]): HabitRecord => ({ at: day(d, `14:${String(m).padStart(2, '0')}`), kind: 'visit', where: w })) },
)
/** Random history around one real habit (a Routine run in one place at one time on one weekday for some weeks), plus the next time it would be due. */
const seeded = fc
  .record({ hist: fc.array(histRecord, { maxLength: 40 }), routine: fc.constantFrom(...ROUTINES), w: fc.integer({ min: 0, max: 3 }), t: fc.constantFrom('07:00', '09:00', '13:00', '20:00'), k: fc.integer({ min: 0, max: 6 }), weeks: fc.integer({ min: 3, max: 6 }), due: fc.boolean() })
  .map(({ hist, routine, w, t, k, weeks, due }) => ({
    log: [...Array.from({ length: weeks }, (_, i) => run(day(k + i * 7, t), routine, WHERES[w]!)), ...hist],
    due: day(k + weeks * 7, t.replace(':00', ':05')),
    front: due ? FRONTS[w]! : FRONTS[(w + 1) % FRONTS.length]!,
  }))
const histArb = fc.array(histRecord, { maxLength: 60 })
const nowArb = fc.tuple(fc.integer({ min: 42, max: 56 }), fc.integer({ min: 0, max: 23 }), fc.integer({ min: 0, max: 59 })).map(([d, h, m]) => day(d, `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`))
const rulesArb = fc.constantFrom(NO_RULES, rulesOf('- max offers per day: 1'), rulesOf('- never suggest on: Gmail'), rulesOf('- quiet: weekdays before 09:00\n- max offers per day: 2'))
const routinesArb = fc.subarray(ROUTINES).chain((ids) => fc.tuple(...ids.map((id) => fc.boolean().map((running) => ({ id, running })))))

describe('offer properties', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('a tombstoned id is never in any later offer', () => {
    fc.assert(
      fc.property(seeded, fc.array(nowArb, { minLength: 1, maxLength: 6 }), fc.boolean(), fc.boolean(), ({ log, due, front }, others, loop, sim) => {
        const nows = [due, ...others]
        const ids = new Set(summarize(log, day(56)).habits.map((h) => h.id))
        ids.add(habitId(patternKey({ signal: 'copy_loop', from: LOOP.from.bundleId, to: LOOP.to.bundleId })))
        ids.add(habitId(patternKey({ signal: 'similar_request', firstChat: 'c1' })))
        for (const now of nows) {
          const routines = ROUTINES.map((id) => ({ id, running: false }))
          const r = runRoutineOffer({ log, now, rules: NO_RULES, tombstones: ids, nudge: { ok: true }, budget: 10, front, routines })
          const m = makeRoutineOffer({ log, now, rules: NO_RULES, tombstones: ids, nudge: { ok: true }, budget: 10, front, ...(loop ? { copyLoop: LOOP } : {}), ...(sim ? { similar: { chatIds: ['c1', 'c2', 'c3'], count: 3 } } : {}) })
          expect(r).toBeNull()
          expect(m).toBeNull()
        }
      }),
    )
  })

  it('a tombstone added after an offer removes that offer for good', () => {
    fc.assert(
      fc.property(seeded, nowArb, fc.boolean(), ({ log, due, front }, other, onTime) => {
        const now = onTime ? due : other
        const input = { log, now, rules: NO_RULES, nudge: { ok: true } as const, budget: 10, front, routines: ROUTINES.map((id) => ({ id, running: false })) }
        const first = runRoutineOffer({ ...input, tombstones: new Set() })
        if (!first) return
        const tomb = new Set([first.id])
        for (let d = 0; d < 21; d++) {
          const later = day(dayNumber(now.slice(0, 10)) - dayNumber('2026-09-07') + d, now.slice(11))
          expect(runRoutineOffer({ ...input, now: later, tombstones: tomb })?.id).not.toBe(first.id)
        }
      }),
    )
  })

  it('offers in one local day never exceed the budget (Rules can only lower it)', () => {
    fc.assert(
      fc.property(histArb, fc.integer({ min: 0, max: 5 }), rulesArb, fc.integer({ min: 42, max: 50 }), fc.array(fc.constantFrom(...FRONTS), { minLength: 10, maxLength: 10 }), fc.array(fc.constantFrom<OfferAnswer>(...ANSWERS), { minLength: 10, maxLength: 10 }), (hist, budget, rules, d, fronts, answers) => {
        let log = [...hist, ...SIX_MONDAYS]
        let n = 0
        for (let m = 0; m < 24 * 60; m += 11) {
          const now = day(d, `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`)
          const front = fronts[m % fronts.length]!
          const offer =
            runRoutineOffer({ log, now, rules, tombstones: new Set(), nudge: { ok: true }, budget, front, routines: ROUTINES.map((id) => ({ id, running: false })) }) ??
            makeRoutineOffer({ log, now, rules, tombstones: new Set(), nudge: { ok: true }, budget, front, copyLoop: m % 3 === 0 ? LOOP : null, similar: m % 5 === 0 ? { chatIds: [`c${m}`], count: 3 } : null })
          if (offer) {
            const id = offer.kind === 'run' ? offer.routine : offer.id
            log = [...log, shown(now, id, offer.kind === 'run' ? offer.where : GMAIL), answer(now, answers[n % answers.length]!, id, offer.kind === 'run' ? offer.where : GMAIL)]
            n++
          }
        }
        expect(n).toBeLessThanOrEqual(offerBudget(budget, rules))
      }),
    )
  })

  it('a run offer never fires outside its habitual part of day, place or weekday, or below 0.6', () => {
    fc.assert(
      fc.property(seeded, nowArb, fc.boolean(), routinesArb, rulesArb, ({ log, due, front }, other, onTime, routines, rules) => {
        const now = onTime ? due : other
        const o = runRoutineOffer({ log, now, rules, tombstones: new Set(), nudge: { ok: true }, budget: 10, front, routines })
        if (!o) return
        const h = summarize(log, now).habits.find((x) => x.id === o.id)
        expect(h?.kind).toBe('run')
        expect(partOfDay(now)).toBe(o.part)
        expect(h && h.kind === 'run' && h.part).toBe(o.part)
        expect([front.site ? `site:${front.site}` : null, `app:${front.bundleId}`]).toContain(o.where)
        expect(o.confidence).toBeGreaterThanOrEqual(HABIT_CONSTANTS.minConfidence)
        expect(routines.find((r) => r.id === o.routine)?.running).toBe(false)
        expect(log.some((r) => r.kind === 'routine_run' && r.routine === o.routine && r.at.slice(0, 10) === now.slice(0, 10))).toBe(false)
      }),
      { numRuns: 400 },
    )
  })

  it('makes no model call, no network call and no promise: everything is synchronous and pure', () => {
    const fetch = vi.fn(() => {
      throw new Error('network')
    })
    vi.stubGlobal('fetch', fetch)
    vi.stubGlobal('XMLHttpRequest', fetch)
    vi.stubGlobal('WebSocket', fetch)
    fc.assert(
      fc.property(histArb, nowArb, fc.constantFrom(...FRONTS), (log, now, front) => {
        const routines = ROUTINES.map((id) => ({ id, running: false }))
        const outs: unknown[] = [
          runRoutineOffer({ log, now, rules: NO_RULES, tombstones: new Set(), nudge: { ok: true }, budget: 3, front, routines }),
          makeRoutineOffer({ log, now, rules: NO_RULES, tombstones: new Set(), nudge: { ok: true }, budget: 3, front, copyLoop: LOOP }),
          similarRequest([{ chatId: 'a', at: day(40), text: 'make the weekly report now' }], { chatId: 'b', at: now, text: 'make the weekly report' }),
          summarize(log, now),
        ]
        for (const o of outs) expect(o !== null && typeof o === 'object' && typeof (o as { then?: unknown }).then === 'function').toBe(false)
        // The same inputs give the same answer: nothing outside the arguments is read.
        expect(runRoutineOffer({ log, now, rules: NO_RULES, tombstones: new Set(), nudge: { ok: true }, budget: 3, front, routines })).toEqual(outs[0])
      }),
    )
    expect(fetch).not.toHaveBeenCalled()
  })
})

describe('privacy sentinel', () => {
  const SENTINELS = ['Q3 layoffs plan — Confidential', 'https://bank.example.com/acct/12345', '/Users/donald/Secret/tax-2026.pdf', 'Draft my resignation letter to Pat zorblax', 'clipboard 4111 1111 1111 1111']
  const MARKERS = ['layoffs', 'bank.example', 'tax-2026', 'resignation', 'zorblax', '4111']

  it('message text, titles, URLs and clipboard text never appear in a similar-request result, an offer or its why line', () => {
    const history: ChatMessage[] = [0, 3, 6].map((d, i) => ({ chatId: `c${i}`, at: day(30 + d), text: [SENTINELS[3], `${SENTINELS[3]} please`, `${SENTINELS[3]}, for me`][i]! }))
    const sim = similarRequest(history, { chatId: 'c9', at: day(40), text: `${SENTINELS[3]} ${SENTINELS[4]}` })
    expect(sim).not.toBeNull()
    const loop: CopyLoop = { from: { bundleId: 'com.apple.Preview', name: 'Preview' }, to: { bundleId: 'com.apple.Safari', name: 'Safari' }, rounds: 4 }
    const offers = [
      makeRoutineOffer(make({ similar: sim, now: day(40, '14:00') })),
      makeRoutineOffer(make({ copyLoop: loop, front: { bundleId: 'com.apple.Safari', site: null, appName: SENTINELS[0]! } })),
      runRoutineOffer(base({ front: { bundleId: 'com.apple.Safari', site: 'Gmail', appName: SENTINELS[2]! } })),
    ]
    expect(offers.every((o) => o !== null)).toBe(true)
    const out = [JSON.stringify(sim), JSON.stringify(offers), ...offers.map((o) => whyLine(o!))].join('\n')
    for (const m of MARKERS) expect(out).not.toContain(m)
  })
})
