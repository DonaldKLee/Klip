/**
 * Preference memory (docs/11-clippy-reborn.md, section 5): how the user reacts to each
 * kind of nudge, so a "no" lasts past a lid close. It holds counts, a place on the back-off
 * ladder and local dates, never titles, content or clock times. Pure; the user can see all
 * of it under "What I've learned" and clear it.
 *
 * "Not now" and a nudge left to time out are soft nos: three in a row count as one
 * "Less often", which moves the routine one step down the ladder.
 */

import type { SignalClass } from './recipes'

export type Part = 'morning' | 'afternoon' | 'evening'
export type Reaction = 'shown' | 'tapped' | 'later' | 'dismissed' | 'ignored' | 'never'

export interface RoutinePrefs {
  shown: number
  tapped: number
  dismissed: number
  ignored: number
  /** "Not now" and time-outs in a row. */
  softNos: number
  /** 0 is normal; each step rests the routine longer; the last retires it. */
  ladder: number
  /** Resting through this local date. */
  waitUntil: string | null
  never: boolean
  parts: Record<Part, { tapped: number; dismissed: number }>
}

export interface PrefsMemory {
  routines: Record<string, RoutinePrefs>
  /** Inference and Wellbeing nudges in a row with no tap, and the date they went quiet for. */
  missStreak: number
  quietDate: string | null
  /** This week's nudges, for lowering the daily cap. */
  week: { start: string; shown: number; noes: number }
  capDrop: number
}

export const EMPTY_PREFS: PrefsMemory = { routines: {}, missStreak: 0, quietDate: null, week: { start: '', shown: 0, noes: 0 }, capDrop: 0 }

/** Days a routine rests at each step of the ladder. Past the last one it is retired. */
export const LADDER_DAYS = [0, 1, 3, 7, 30] as const
export const RETIRED = LADDER_DAYS.length
const SOFT_NOS = 3
const MISSES_FOR_QUIET_DAY = 3
/** Fewer nudges than this in a week says nothing about whether they were wanted. */
const MIN_WEEK_SAMPLE = 4
const MAX_COUNT = 100_000

const blank = (): RoutinePrefs => ({ shown: 0, tapped: 0, dismissed: 0, ignored: 0, softNos: 0, ladder: 0, waitUntil: null, never: false, parts: { morning: { tapped: 0, dismissed: 0 }, afternoon: { tapped: 0, dismissed: 0 }, evening: { tapped: 0, dismissed: 0 } } })

/** "2026-11-01" plus n days. */
export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y!, m! - 1, d! + n)).toISOString().slice(0, 10)
}

/** The Monday of a local date's week. */
function weekOf(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  return addDays(date, -((new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay() + 6) % 7))
}

/** Morning 05:00 to 12:00, afternoon to 17:00, evening to 05:00. Nothing finer is ever kept. */
export function partOf(localMinutes: number): Part {
  if (localMinutes >= 5 * 60 && localMinutes < 12 * 60) return 'morning'
  return localMinutes >= 12 * 60 && localMinutes < 17 * 60 ? 'afternoon' : 'evening'
}

function stepDown(r: RoutinePrefs, date: string): RoutinePrefs {
  const ladder = Math.min(RETIRED, r.ladder + 1)
  return { ...r, ladder, softNos: 0, waitUntil: ladder >= RETIRED ? null : addDays(date, LADDER_DAYS[ladder]!) }
}

/** The week's nudges, after rolling over: a week of mostly "no" lowers the cap by one. */
function rollWeek(p: PrefsMemory, date: string): PrefsMemory {
  const start = weekOf(date)
  if (p.week.start === start) return p
  const unwanted = p.week.shown >= MIN_WEEK_SAMPLE && p.week.noes * 2 > p.week.shown
  return { ...p, capDrop: p.capDrop + (unwanted ? 1 : 0), week: { start, shown: 0, noes: 0 } }
}

export function recordReaction(prefs: PrefsMemory, id: string, signal: SignalClass, reaction: Reaction, clock: { date: string; minutes: number }): PrefsMemory {
  let p = rollWeek(prefs, clock.date)
  let r = p.routines[id] ?? blank()
  const part = partOf(clock.minutes)
  const counted = (tapped: number, dismissed: number) => ({ ...r.parts, [part]: { tapped: r.parts[part].tapped + tapped, dismissed: r.parts[part].dismissed + dismissed } })
  let missed = false
  switch (reaction) {
    case 'shown':
      r = { ...r, shown: r.shown + 1 }
      p = { ...p, week: { ...p.week, shown: p.week.shown + 1 } }
      break
    case 'tapped': {
      const ladder = Math.max(0, r.ladder - 1)
      r = { ...r, tapped: r.tapped + 1, softNos: 0, ladder, waitUntil: null, parts: counted(1, 0) }
      if (signal !== 'fact') p = { ...p, missStreak: 0 }
      break
    }
    case 'dismissed':
      r = stepDown({ ...r, dismissed: r.dismissed + 1, parts: counted(0, 1) }, clock.date)
      p = { ...p, week: { ...p.week, noes: p.week.noes + 1 } }
      missed = true
      break
    case 'later': {
      const next = { ...r, ignored: r.ignored + 1, softNos: r.softNos + 1, parts: counted(0, 1) }
      r = next.softNos >= SOFT_NOS ? stepDown(next, clock.date) : next
      p = { ...p, week: { ...p.week, noes: p.week.noes + 1 } }
      missed = true
      break
    }
    // A bubble that timed out was most likely never seen (it sits at the screen's edge while the
    // user works). It is not a no: it backs nothing off and never counts toward a quiet day (D73).
    // The daily limit still counts it, because it was shown.
    case 'ignored':
      r = { ...r, ignored: r.ignored + 1 }
      break
    case 'never':
      r = { ...r, never: true, ladder: RETIRED, waitUntil: null }
      missed = true
      break
  }
  p = { ...p, routines: { ...p.routines, [id]: r } }
  if (missed && signal !== 'fact') {
    const missStreak = p.missStreak + 1
    p = missStreak >= MISSES_FOR_QUIET_DAY ? { ...p, missStreak: 0, quietDate: clock.date } : { ...p, missStreak }
  }
  return p
}

export function isRetired(p: PrefsMemory, id: string): boolean {
  const r = p.routines[id]
  return Boolean(r && (r.never || r.ladder >= RETIRED))
}

export function isResting(p: PrefsMemory, id: string, date: string): boolean {
  const until = p.routines[id]?.waitUntil
  return isRetired(p, id) || Boolean(until && until >= date)
}

/** Inference and Wellbeing nudges are off for the rest of this local day. */
export function isQuietDay(p: PrefsMemory, date: string): boolean {
  return p.quietDate === date
}

/** At least 3 reactions in this part of the day, and twice as many noes as taps. */
export function isWrongTime(p: PrefsMemory, id: string, localMinutes: number): boolean {
  const c = p.routines[id]?.parts[partOf(localMinutes)]
  return Boolean(c && c.tapped + c.dismissed >= 3 && c.dismissed >= c.tapped * 2)
}

/** The cap after the user's week of reactions. 0 stays 0: it means no nudges at all. */
export function dailyCap(perDay: number, p: PrefsMemory): number {
  return perDay <= 0 ? 0 : Math.max(1, perDay - p.capDrop)
}

/** In plain words, for "What I've learned". Null when there is nothing to say. */
export function learnedLine(p: PrefsMemory, id: string, date: string): string | null {
  const r = p.routines[id]
  if (!r) return null
  if (r.never) return 'Retired: you said never.'
  if (r.ladder >= RETIRED) return 'Retired: you turned it down every time.'
  if (r.waitUntil && r.waitUntil >= date) return `Resting until ${r.waitUntil}.`
  const wrong = (Object.keys(r.parts) as Part[]).filter((k) => r.parts[k].tapped + r.parts[k].dismissed >= 3 && r.parts[k].dismissed >= r.parts[k].tapped * 2)
  if (wrong.length > 0) return `You usually say no to this in the ${wrong.join(' and ')}.`
  return r.shown > 0 ? `Shown ${r.shown} time${r.shown === 1 ? '' : 's'}, tapped ${r.tapped}.` : null
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/
const date = (v: unknown) => (typeof v === 'string' && DATE_RE.test(v) ? v : null)
const count = (v: unknown, max = MAX_COUNT) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? Math.min(v, max) : 0)

/** From storage: each bad field falls back alone, so damage to one never clears a "no". */
export function parsePrefs(v: unknown): PrefsMemory {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const raw = o.routines && typeof o.routines === 'object' ? (o.routines as Record<string, unknown>) : {}
  const routines: PrefsMemory['routines'] = {}
  for (const [id, r] of Object.entries(raw).slice(0, 200)) {
    if (!ID_RE.test(id) || !r || typeof r !== 'object') continue
    const x = r as Record<string, unknown>
    const parts = (x.parts && typeof x.parts === 'object' ? x.parts : {}) as Record<string, Record<string, unknown> | undefined>
    const part = (k: Part) => ({ tapped: count(parts[k]?.tapped), dismissed: count(parts[k]?.dismissed) })
    routines[id] = { shown: count(x.shown), tapped: count(x.tapped), dismissed: count(x.dismissed), ignored: count(x.ignored), softNos: count(x.softNos, SOFT_NOS), ladder: count(x.ladder, RETIRED), waitUntil: date(x.waitUntil), never: x.never === true, parts: { morning: part('morning'), afternoon: part('afternoon'), evening: part('evening') } }
  }
  const w = (o.week && typeof o.week === 'object' ? o.week : {}) as Record<string, unknown>
  return { routines, missStreak: count(o.missStreak, MISSES_FOR_QUIET_DAY), quietDate: date(o.quietDate), week: { start: date(w.start) ?? '', shown: count(w.shown), noes: count(w.noes) }, capDrop: count(o.capDrop, 10) }
}

/** Snoozes from before the ladder become a wait at the one-week step, so none comes back early. */
export function prefsFromSnoozes(recipes: unknown): PrefsMemory {
  const routines: PrefsMemory['routines'] = {}
  for (const [id, r] of Object.entries(recipes && typeof recipes === 'object' ? recipes : {}).slice(0, 200)) {
    const until = date((r as { snoozedUntil?: unknown } | null)?.snoozedUntil)
    if (ID_RE.test(id) && until) routines[id] = { ...blank(), ladder: 3, waitUntil: until }
  }
  return { ...EMPTY_PREFS, routines }
}
