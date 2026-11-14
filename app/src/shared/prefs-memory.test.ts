import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { EMPTY_PREFS, LADDER_DAYS, RETIRED, addDays, dailyCap, isQuietDay, isResting, isRetired, isWrongTime, learnedLine, parsePrefs, partOf, prefsFromSnoozes, recordReaction, type PrefsMemory, type Reaction } from './prefs-memory'
import type { SignalClass } from './recipes'

const DAY = '2026-11-04'
const clock = { date: DAY, minutes: 10 * 60 }
const R = 'builtin-stuck'

const react = (p: PrefsMemory, reaction: Reaction, signal: SignalClass = 'inference', c = clock) => recordReaction(p, R, signal, reaction, c)
const many = (p: PrefsMemory, ...rs: Reaction[]) => rs.reduce((x, r) => react(x, r), p)

const reactionArb = fc.constantFrom<Reaction>('shown', 'tapped', 'later', 'dismissed', 'ignored')
const signalArb = fc.constantFrom<SignalClass>('fact', 'inference', 'wellbeing')
const eventArb = fc.record({ reaction: reactionArb, signal: signalArb, day: fc.integer({ min: 0, max: 60 }), minutes: fc.integer({ min: 0, max: 1439 }) })
const run = (evs: { reaction: Reaction; signal: SignalClass; day: number; minutes: number }[], start = EMPTY_PREFS) =>
  evs.reduce((p, e) => recordReaction(p, R, e.signal, e.reaction, { date: addDays(DAY, e.day), minutes: e.minutes }), start)

describe('the back-off ladder', () => {
  it('each "Less often" rests the routine longer, then retires it', () => {
    let p = EMPTY_PREFS
    for (const days of LADDER_DAYS.slice(1)) {
      p = react(p, 'dismissed')
      expect(p.routines[R]!.waitUntil).toBe(addDays(DAY, days))
      expect(isResting(p, R, addDays(DAY, days))).toBe(true)
      expect(isResting(p, R, addDays(DAY, days + 1))).toBe(false)
    }
    expect(isRetired(react(p, 'dismissed'), R)).toBe(true)
  })

  it('a tap moves it one step back up', () => {
    const p = many(EMPTY_PREFS, 'dismissed', 'dismissed', 'tapped')
    expect(p.routines[R]!.ladder).toBe(1)
    expect(p.routines[R]!.waitUntil).toBeNull()
  })

  it('three soft nos in a row count as one "Less often", and a tap resets them', () => {
    expect(many(EMPTY_PREFS, 'later', 'later').routines[R]!.ladder).toBe(0)
    expect(many(EMPTY_PREFS, 'later', 'later', 'later').routines[R]!.ladder).toBe(1)
    expect(many(EMPTY_PREFS, 'later', 'later', 'tapped', 'later').routines[R]!.ladder).toBe(0)
  })

  it('a bubble that timed out unseen backs nothing off, however many times (D73)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 30 }), (n) => {
        const p = many(EMPTY_PREFS, ...Array<Reaction>(n).fill('ignored'))
        expect(p.routines[R]!.ladder).toBe(0)
        expect(p.routines[R]!.softNos).toBe(0)
        expect(p.routines[R]!.ignored).toBe(n)
        expect(isQuietDay(p, DAY)).toBe(false)
        expect(isWrongTime(p, R, 9 * 60)).toBe(false)
      }),
    )
  })

  it('"Never" retires at once', () => {
    const p = react(EMPTY_PREFS, 'never')
    expect(isRetired(p, R)).toBe(true)
    expect(learnedLine(p, R, DAY)).toBe('Retired: you said never.')
  })

  it('never moves except by a reaction: no later date or reload undoes a no', () => {
    fc.assert(
      fc.property(fc.array(eventArb, { maxLength: 40 }), (evs) => {
        const p = run(evs)
        expect(parsePrefs(JSON.parse(JSON.stringify(p)))).toEqual(p)
        const before = p.routines[R]
        if (before) expect(before.ladder).toBeLessThanOrEqual(RETIRED)
      }),
    )
    const retired = react(EMPTY_PREFS, 'never')
    expect(isRetired(parsePrefs(JSON.parse(JSON.stringify(retired))), R)).toBe(true)
    expect(isResting(retired, R, addDays(DAY, 3650))).toBe(true)
  })

  it('a retired routine stays retired through anything but a tap it can no longer get', () => {
    fc.assert(
      fc.property(fc.array(eventArb.filter((e) => e.reaction !== 'tapped'), { maxLength: 30 }), (evs) => {
        expect(isRetired(run(evs, react(EMPTY_PREFS, 'never')), R)).toBe(true)
      }),
    )
  })
})

describe('quiet days', () => {
  it('three guesses in a row with no tap quiet the rest of the day, and a tap resets the run', () => {
    const quiet = many(EMPTY_PREFS, 'later', 'later', 'later')
    expect(isQuietDay(quiet, DAY)).toBe(true)
    expect(isQuietDay(quiet, addDays(DAY, 1))).toBe(false)
    expect(isQuietDay(many(EMPTY_PREFS, 'later', 'later', 'tapped', 'later'), DAY)).toBe(false)
  })

  it('an ignored fact never counts toward it', () => {
    const p = [1, 2, 3, 4].reduce((x) => react(x, 'ignored', 'fact'), EMPTY_PREFS)
    expect(isQuietDay(p, DAY)).toBe(false)
  })
})

describe('part of day', () => {
  it('splits the day into three, and nothing finer', () => {
    expect(partOf(4 * 60 + 59)).toBe('evening')
    expect(partOf(5 * 60)).toBe('morning')
    expect(partOf(12 * 60)).toBe('afternoon')
    expect(partOf(17 * 60)).toBe('evening')
  })

  it('stops a routine only in the part of the day it keeps getting a no', () => {
    const mornings = many(EMPTY_PREFS, 'later', 'dismissed', 'later')
    expect(isWrongTime(mornings, R, 9 * 60)).toBe(true)
    expect(isWrongTime(mornings, R, 14 * 60)).toBe(false)
    expect(isWrongTime(many(EMPTY_PREFS, 'later', 'dismissed'), R, 9 * 60)).toBe(false)
    expect(isWrongTime(many(EMPTY_PREFS, 'tapped', 'later', 'dismissed', 'tapped'), R, 9 * 60)).toBe(false)
  })
})

describe('the daily cap', () => {
  const week = (p: PrefsMemory, shown: number, noes: number, date: string) => {
    let x = p
    for (let i = 0; i < shown; i++) x = recordReaction(x, `r${i}`, 'inference', i < noes ? 'shown' : 'shown', { date, minutes: 600 })
    for (let i = 0; i < noes; i++) x = recordReaction(x, `r${i}`, 'inference', 'later', { date, minutes: 600 })
    return x
  }
  const monday = '2026-11-02'

  it('a week of mostly no lowers it by one, once the week is over', () => {
    const p = week(EMPTY_PREFS, 4, 3, monday)
    expect(p.capDrop).toBe(0)
    expect(recordReaction(p, R, 'inference', 'shown', { date: addDays(monday, 7), minutes: 600 }).capDrop).toBe(1)
  })

  it('a good week, or too few nudges to tell, changes nothing', () => {
    const roll = (p: PrefsMemory) => recordReaction(p, R, 'inference', 'shown', { date: addDays(monday, 7), minutes: 600 }).capDrop
    expect(roll(week(EMPTY_PREFS, 4, 2, monday))).toBe(0)
    expect(roll(week(EMPTY_PREFS, 2, 2, monday))).toBe(0)
  })

  it('never goes under one, and 0 still means none', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 10 }), fc.integer({ min: 0, max: 20 }), (perDay, capDrop) => {
        const cap = dailyCap(perDay, { ...EMPTY_PREFS, capDrop })
        expect(cap).toBeGreaterThanOrEqual(1)
        expect(cap).toBeLessThanOrEqual(perDay)
      }),
    )
    expect(dailyCap(0, EMPTY_PREFS)).toBe(0)
  })
})

describe('what is stored', () => {
  it('holds counts and dates, never a title or a clock time, whatever goes in', () => {
    fc.assert(
      fc.property(fc.array(eventArb, { maxLength: 40 }), (evs) => {
        const json = JSON.stringify(run(evs))
        expect(json).not.toMatch(/\d{2}:\d{2}/)
        expect(Object.keys(JSON.parse(json).routines[R] ?? {}).sort()).toEqual(json.includes(R) ? ['dismissed', 'ignored', 'ladder', 'never', 'parts', 'shown', 'softNos', 'tapped', 'waitUntil'] : [])
        for (const n of json.replace(/\d{4}-\d{2}-\d{2}/g, '').match(/\d+/g) ?? []) expect(Number(n)).toBeLessThan(100_000)
      }),
    )
  })

  it('bad storage falls back field by field, so damage elsewhere keeps a no', () => {
    expect(parsePrefs(null)).toEqual(EMPTY_PREFS)
    expect(parsePrefs('junk')).toEqual(EMPTY_PREFS)
    const p = parsePrefs({ missStreak: 'x', routines: { [R]: { never: true, shown: 'lots' }, 'bad id!': { never: true } } })
    expect(isRetired(p, R)).toBe(true)
    expect(p.routines[R]!.shown).toBe(0)
    expect(Object.keys(p.routines)).toEqual([R])
  })

  it('snoozes from before the ladder keep their date', () => {
    const p = prefsFromSnoozes({ [R]: { dismissStreak: 0, snoozedUntil: '2026-11-08' }, other: { dismissStreak: 1, snoozedUntil: null } })
    expect(isResting(p, R, '2026-11-08')).toBe(true)
    expect(p.routines.other).toBeUndefined()
    expect(prefsFromSnoozes(undefined)).toEqual(EMPTY_PREFS)
  })
})
