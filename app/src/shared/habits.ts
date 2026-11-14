/**
 * Habit memory (docs/20-habit-memory.md, D68): the run log's record schema, and the pure
 * functions that turn the log into habits. No Node, no DOM, no model: counters, dates and
 * thresholds only (requirement 7.3).
 *
 * The log holds facts and ids, never free text. A record has exactly the fields in spec 3.1,
 * every value is an enumerated word, an id, a local time, a count, or a place that is a bundle
 * id or a watch-list site label. Anything else (an extra field, a URL, a path, a title) rejects
 * the record, and nothing is ever partly applied.
 *
 * Times are local wall-clock stamps (`2026-11-16T09:04`), so day and weekday arithmetic is
 * calendar arithmetic and a DST change never shifts a run into another day or part of day.
 */

import { WEEKDAYS, type Weekday } from './activity'
import { partOf, type Part } from './prefs-memory'

export type { Part, Weekday }

/** Every threshold habit memory uses, in one place, so tuning needs no code change (spec 10.4). */
export const HABIT_CONSTANTS = {
  /** Runs from the same place before a Routine is habitual. */
  habitRuns: 3,
  /** Of those, runs in the same part of day. */
  samePartRuns: 2,
  /** A weekday habit: this many of the last `weekdayWindow` runs on the same weekday. */
  weekdayRuns: 3,
  weekdayWindow: 4,
  /** An offer to run a Routine needs at least this confidence. */
  minConfidence: 0.6,
  /** Recency weighting of the evidence behind confidence. */
  halfLifeDays: 21,
  /** Retention of the log. */
  keepDays: 90,
  maxLines: 5000,
  /** A habit needs evidence from this many different days. */
  minEvidenceDays: 3,
  /** Soft nos ("Not now", or left to time out) in a row that stop an offer. */
  softNos: 3,
  /** "Same request, again": word overlap, on this many different days within this window. */
  similarity: 0.6,
  similarDays: 3,
  similarWindowDays: 14,
  /** Messages shorter than this (in normalized words) never count as a request. */
  similarMinWords: 3,
  /** "Same stretch of work": the same ordered app pair on this many weekdays within this window. */
  pairDays: 4,
  pairWindowDays: 21,
  /** A back-and-forth (A, B, A) has to fit in this many minutes. */
  pairGapMinutes: 10,
  /** Offer answers in one part of day before "you usually say no" can be noticed. */
  declineAnswers: 3,
  /** One log line, in characters. */
  maxLineChars: 512,
  /** Offers per day the Rules can ask for at most (they can only lower the budget). */
  maxOffersPerDay: 10,
} as const

// ---- times -----------------------------------------------------------------------------

/** A local time to the minute: `2026-11-16T09:04`. */
export type LocalTime = string

const STAMP_RE = /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):([0-5]\d)$/
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/

function ymd(y: number, m: number, d: number): boolean {
  const t = new Date(Date.UTC(y, m - 1, d))
  return y >= 2000 && y <= 2999 && t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d
}

export function isLocalTime(v: unknown): v is LocalTime {
  if (typeof v !== 'string') return false
  const m = STAMP_RE.exec(v)
  return Boolean(m && ymd(Number(m[1]), Number(m[2]), Number(m[3])))
}

/** The local stamp of an epoch time, from the Mac's own clock and time zone. */
export function localStamp(ms: number): LocalTime {
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

/** `2026-11-16`. */
export function dateOf(at: LocalTime): string {
  return at.slice(0, 10)
}

/** Minutes after local midnight. */
export function minutesOf(at: LocalTime): number {
  return Number(at.slice(11, 13)) * 60 + Number(at.slice(14, 16))
}

/** Days since a fixed day, by the calendar (no clock, no time zone). */
export function dayNumber(date: string): number {
  const m = DATE_RE.exec(date.slice(0, 10))
  if (!m) return 0
  return Math.round(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000)
}

/** Wall-clock minutes since a fixed time, by the calendar. A DST change adds or loses nothing. */
function wallMinutes(at: LocalTime): number {
  return dayNumber(at) * 1440 + minutesOf(at)
}

function addDaysTo(date: string, n: number): string {
  return new Date((dayNumber(date) + n) * 86_400_000).toISOString().slice(0, 10)
}

export function weekdayOfDate(date: string): Weekday {
  // Day 0 (1970-01-01) was a Thursday.
  return WEEKDAYS[(((dayNumber(date) + 3) % 7) + 7) % 7]!
}

export const isWorkday = (d: Weekday): boolean => d !== 'sat' && d !== 'sun'

/** Morning 05:00 to 12:00, afternoon to 17:00, evening to 05:00 (the same parts as preference memory). */
export function partOfDay(at: LocalTime): Part {
  return partOf(minutesOf(at))
}

/**
 * The day a time belongs to for habits: an evening runs on past midnight, so 00:30 on Tuesday
 * is still Monday evening. Weekday patterns, evidence days and "already ran" use this.
 */
export function habitDay(at: LocalTime): string {
  return minutesOf(at) < 5 * 60 ? addDaysTo(dateOf(at), -1) : dateOf(at)
}

/** Whole days from `then` to `now`; negative when `then` is later (the clock went backwards). */
export function daysBetween(then: LocalTime | string, now: LocalTime | string): number {
  return dayNumber(dateOf(now)) - dayNumber(dateOf(then))
}

// ---- the record ------------------------------------------------------------------------

export const RECORD_KINDS = ['routine_run', 'offer_shown', 'offer_answer', 'visit'] as const
export const RUN_WHYS = ['manual', 'schedule', 'offer', 'quick_bar', 'hey_klip'] as const
export const ANSWERS = ['accepted', 'dismissed', 'later', 'never', 'ignored'] as const
export const OUTCOMES = ['done', 'stopped', 'failed'] as const
/** The only fields a record may have, in the order they are written. */
export const RECORD_FIELDS = ['at', 'kind', 'routine', 'why', 'where', 'answer', 'outcome', 'secs'] as const

export type RecordKind = (typeof RECORD_KINDS)[number]
export type RunWhy = (typeof RUN_WHYS)[number]
export type OfferAnswer = (typeof ANSWERS)[number]
export type RunOutcome = (typeof OUTCOMES)[number]
/** `app:<bundle id>` or `site:<watch-list label>`. Never a URL, a path or a window title. */
export type Where = `app:${string}` | `site:${string}`

export type HabitRecord =
  | { at: LocalTime; kind: 'routine_run'; routine: string; why: RunWhy; outcome: RunOutcome; where?: Where; secs?: number }
  | { at: LocalTime; kind: 'offer_shown'; routine: string; where?: Where }
  | { at: LocalTime; kind: 'offer_answer'; routine: string; answer: OfferAnswer; where?: Where }
  | { at: LocalTime; kind: 'visit'; where: Where }

/** A routine's id (a file id or recipe id), or a habit's id for an offer about a pattern. */
export const ROUTINE_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/
/** `h-` and 4 hex digits. */
export const HABIT_ID_RE = /^h-[0-9a-f]{4}$/
const BUNDLE_RE = /^[A-Za-z0-9][A-Za-z0-9-]*(\.[A-Za-z0-9][A-Za-z0-9-]*)+$/
/** The last label of a host name or a file name: a bundle id never ends like this, a web address or a document does. */
const WEB_TLDS = new Set(['com', 'org', 'net', 'edu', 'gov', 'io', 'co', 'me', 'ai', 'uk', 'de', 'fr', 'jp', 'ca', 'au', 'info', 'biz', 'html', 'htm', 'php', 'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'csv', 'md', 'rtf', 'png', 'jpg', 'jpeg', 'gif', 'heic', 'zip', 'json'])
const LABEL_RE = /^[\p{L}\p{N}][\p{L}\p{N} &'’+-]{0,31}$/u
const MAX_SECS = 86_400

/** A bundle id: reverse-DNS, no scheme, no path, no spaces, and not shaped like a web address. */
export function isBundleId(v: string): boolean {
  if (v.length > 128 || !BUNDLE_RE.test(v)) return false
  const labels = v.toLowerCase().split('.')
  return labels[0] !== 'www' && !WEB_TLDS.has(labels[labels.length - 1]!)
}

/**
 * A site label: a short name such as "Gmail" or "Jira board". No dots, slashes, colons or
 * other URL or path parts, at most 4 words, no run of 4 digits (a card or account number).
 * Shape alone can't tell a short title from a label, so the service also checks the watch
 * list (`whereFor`, or `parseRecord` with `labels`).
 */
export function isSiteLabel(v: string): boolean {
  return LABEL_RE.test(v) && v.trim() === v && v.split(/\s+/).length <= 4 && !/\d{4}/.test(v)
}

export function isWhere(v: unknown): v is Where {
  if (typeof v !== 'string') return false
  if (v.startsWith('app:')) return isBundleId(v.slice(4))
  if (v.startsWith('site:')) return isSiteLabel(v.slice(5))
  return false
}

/**
 * The place to record: the site label only when it is on the user-visible watch list (exact
 * match), the app otherwise (requirement 3.3). Null when even the app is not a bundle id.
 */
export function whereFor(front: { bundleId: string | null; site?: string | null }, watchList: readonly string[]): Where | null {
  if (front.site && watchList.includes(front.site) && isSiteLabel(front.site)) return `site:${front.site}`
  return front.bundleId && isBundleId(front.bundleId) ? `app:${front.bundleId}` : null
}

export type RecordParsed = { ok: true; record: HabitRecord } | { ok: false; error: string }

/** Fields each kind must have and may have. Anything else on a record rejects it. */
const SHAPE: Record<RecordKind, { need: readonly string[]; may: readonly string[] }> = {
  routine_run: { need: ['routine', 'why', 'outcome'], may: ['where', 'secs'] },
  offer_shown: { need: ['routine'], may: ['where'] },
  offer_answer: { need: ['routine', 'answer'], may: ['where'] },
  visit: { need: ['where'], may: [] },
}

const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === 'string' && (list as readonly string[]).includes(v)

/**
 * One record from storage or from the service. Strict: any extra or missing field, or any
 * value outside its set, rejects it. Errors name the field, never the value (a bad value may
 * be exactly the text that must not be written anywhere). With `labels`, a `site:` place must
 * also be on that watch list.
 */
export function parseRecord(v: unknown, opts: { labels?: readonly string[] } = {}): RecordParsed {
  const fail = (error: string): RecordParsed => ({ ok: false, error })
  if (!v || typeof v !== 'object' || Array.isArray(v)) return fail('A record must be an object.')
  const o = v as Record<string, unknown>
  if (Object.getPrototypeOf(o) !== Object.prototype && Object.getPrototypeOf(o) !== null) return fail('A record must be a plain object.')
  const keys = Object.keys(o)
  for (const k of keys) if (!(RECORD_FIELDS as readonly string[]).includes(k)) return fail('A record has a field that is not allowed.')
  if (!isLocalTime(o.at)) return fail('at must be a local time like 2026-11-16T09:04.')
  if (!oneOf(RECORD_KINDS, o.kind)) return fail('kind is not one of the record kinds.')
  const shape = SHAPE[o.kind]
  for (const k of keys) if (k !== 'at' && k !== 'kind' && !shape.need.includes(k) && !shape.may.includes(k)) return fail(`A ${o.kind} record can't have ${k}.`)
  for (const k of shape.need) if (!(k in o)) return fail(`A ${o.kind} record needs ${k}.`)
  if ('routine' in o && (typeof o.routine !== 'string' || !ROUTINE_ID_RE.test(o.routine))) return fail('routine must be an id.')
  if ('why' in o && !oneOf(RUN_WHYS, o.why)) return fail('why is not one of the reasons.')
  if ('answer' in o && !oneOf(ANSWERS, o.answer)) return fail('answer is not one of the answers.')
  if ('outcome' in o && !oneOf(OUTCOMES, o.outcome)) return fail('outcome is not one of the outcomes.')
  if ('secs' in o && !(typeof o.secs === 'number' && Number.isInteger(o.secs) && o.secs >= 0 && o.secs <= MAX_SECS)) return fail('secs must be a whole number of seconds.')
  if ('where' in o) {
    if (!isWhere(o.where)) return fail('where must be app:<bundle id> or site:<label>.')
    if (opts.labels && o.where.startsWith('site:') && !opts.labels.includes(o.where.slice(5))) return fail('where names a site that is not on the watch list.')
  }
  // Rebuilt field by field, so nothing but the checked values comes through.
  const at = o.at
  switch (o.kind) {
    case 'routine_run': {
      const r: HabitRecord = { at, kind: 'routine_run', routine: o.routine as string, why: o.why as RunWhy, outcome: o.outcome as RunOutcome }
      if ('where' in o) r.where = o.where as Where
      if ('secs' in o) r.secs = o.secs as number
      return { ok: true, record: r }
    }
    case 'offer_shown': {
      const r: HabitRecord = { at, kind: 'offer_shown', routine: o.routine as string }
      if ('where' in o) r.where = o.where as Where
      return { ok: true, record: r }
    }
    case 'offer_answer': {
      const r: HabitRecord = { at, kind: 'offer_answer', routine: o.routine as string, answer: o.answer as OfferAnswer }
      if ('where' in o) r.where = o.where as Where
      return { ok: true, record: r }
    }
    case 'visit':
      return { ok: true, record: { at, kind: 'visit', where: o.where as Where } }
  }
}

/** One JSONL line, fields in a fixed order. Null if the record isn't valid (it is checked again). */
export function formatRecord(r: HabitRecord, opts: { labels?: readonly string[] } = {}): string | null {
  const p = parseRecord(r, opts)
  if (!p.ok) return null
  const src = p.record as Record<string, unknown>
  const out: Record<string, unknown> = {}
  for (const k of RECORD_FIELDS) if (src[k] !== undefined) out[k] = src[k]
  return JSON.stringify(out)
}

/** The records in a log file, in file order. Bad lines are skipped and counted, never half-read. */
export function parseLog(text: string, opts: { labels?: readonly string[] } = {}): { records: HabitRecord[]; bad: number } {
  const records: HabitRecord[] = []
  let bad = 0
  for (const line of text.split(/\r?\n/)) {
    if (line.trim() === '') continue
    if (line.length > HABIT_CONSTANTS.maxLineChars) {
      bad++
      continue
    }
    let v: unknown
    try {
      v = JSON.parse(line)
    } catch {
      bad++
      continue
    }
    const r = parseRecord(v, opts)
    if (r.ok) records.push(r.record)
    else bad++
  }
  return { records, bad }
}

/**
 * The log after retention (requirement 3.4, HM-11): records from the last 90 days, then the
 * newest 5,000 in file order (the file is append-only, so the first lines are the oldest).
 * A record stamped after `now` (the clock went backwards) is kept: dropping it would let a
 * wrong clock wipe the log.
 */
export function prune(log: readonly HabitRecord[], now: LocalTime): HabitRecord[] {
  const kept = log.filter((r) => daysBetween(r.at, now) < HABIT_CONSTANTS.keepDays)
  return kept.slice(-HABIT_CONSTANTS.maxLines)
}

// ---- ids -------------------------------------------------------------------------------

/** FNV-1a, 32 bits. */
function fnv(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h >>> 0
}

/** A habit's id: `h-` and 4 hex digits from a hash of its pattern key. The same pattern always gets the same id. */
export function habitId(key: string): string {
  const h = fnv(key)
  return `h-${(((h >>> 16) ^ h) & 0xffff).toString(16).padStart(4, '0')}`
}

/** Ids for a set of keys, with a collision moved on by rehashing; the same set always gives the same ids. */
function assignIds(keys: readonly string[]): Map<string, string> {
  const out = new Map<string, string>()
  const taken = new Set<string>()
  for (const key of [...new Set(keys)].sort()) {
    let id = habitId(key)
    for (let n = 1; taken.has(id); n++) id = habitId(`${key}\n${n}`)
    taken.add(id)
    out.set(key, id)
  }
  return out
}

// ---- confidence ------------------------------------------------------------------------

/** Where and when a Routine is run: the context its confidence is measured in. */
export interface HabitContext {
  routine: string
  where: Where
  part: Part
}

/** Runs the user started (not the schedule, and not an accepted offer, which counts as its answer). */
export const USER_WHYS: readonly RunWhy[] = ['manual', 'quick_bar', 'hey_klip']
/** Runs that show a habit: the user's own and accepted offers. A Scheduled run happens by itself. */
const HABIT_WHYS: readonly RunWhy[] = ['manual', 'quick_bar', 'hey_klip', 'offer']
// A timed-out offer (ignored) was most likely never seen: it says nothing about the habit (D73).
const NEGATIVE: readonly OfferAnswer[] = ['dismissed', 'never']

function weight(at: LocalTime, now: LocalTime): number {
  const age = Math.max(0, wallMinutes(now) - wallMinutes(at)) / 1440
  return 0.5 ** (age / HABIT_CONSTANTS.halfLifeDays)
}

const inContext = (r: HabitRecord, c: HabitContext): boolean => 'routine' in r && r.routine === c.routine && r.where === c.where && partOfDay(r.at) === c.part

/**
 * (accepted offers + runs the user started, in the context) ÷ (those + dismissed and never
 * offers), each weighted by recency with a 21-day half-life (requirement 6.2). 0 with no
 * evidence. "Not now" is a soft no: it counts towards stopping, not against confidence.
 */
export function confidence(log: readonly HabitRecord[], c: HabitContext, now: LocalTime): number {
  let yes = 0
  let no = 0
  for (const r of log) {
    if (!inContext(r, c)) continue
    if (r.kind === 'routine_run' && USER_WHYS.includes(r.why)) yes += weight(r.at, now)
    else if (r.kind === 'offer_answer' && r.answer === 'accepted') yes += weight(r.at, now)
    else if (r.kind === 'offer_answer' && NEGATIVE.includes(r.answer)) no += weight(r.at, now)
  }
  return yes + no === 0 ? 0 : yes / (yes + no)
}

// ---- summarize -------------------------------------------------------------------------

/** `mon`, or every weekday (Monday to Friday), or no weekday pattern. */
export type DayPattern = Weekday | 'weekdays' | null

export interface RunHabit {
  kind: 'run'
  id: string
  routine: string
  where: Where
  part: Part
  days: DayPattern
  /** Habit-forming runs in this place (any part of day). */
  runs: number
  /** Different days they came from. */
  evidenceDays: number
  lastAt: LocalTime
  /** The first of these runs came from an accepted offer. */
  fromOffer: boolean
  confidence: number
}

export interface PairHabit {
  kind: 'pair'
  id: string
  /** Bundle ids, in the order of the back-and-forth. */
  from: string
  to: string
  part: Part
  /** Weekdays it happened on, within the window. */
  days: number
  lastAt: LocalTime
}

export interface DeclineHabit {
  kind: 'decline'
  id: string
  routine: string
  part: Part
  noes: number
  yeses: number
}

export type Habit = RunHabit | PairHabit | DeclineHabit

export interface RoutineStat {
  routine: string
  runs: number
  done: number
  stopped: number
  failed: number
  lastAt: LocalTime
  lastWhy: RunWhy
  lastWhere: Where | null
}

export interface HabitSummary {
  habits: Habit[]
  routines: RoutineStat[]
}

const PARTS: readonly Part[] = ['morning', 'afternoon', 'evening']

/** Records in time order; equal times keep file order. A clock that went backwards can't scramble a count. */
function byTime<T extends HabitRecord>(log: readonly T[]): T[] {
  return log.map((r, i) => [r, i] as const).sort((a, b) => (a[0].at < b[0].at ? -1 : a[0].at > b[0].at ? 1 : a[1] - b[1])).map(([r]) => r)
}

function dayPattern(runs: readonly HabitRecord[]): DayPattern {
  const last = runs.slice(-HABIT_CONSTANTS.weekdayWindow).map((r) => weekdayOfDate(habitDay(r.at)))
  if (last.length < HABIT_CONSTANTS.weekdayRuns) return null
  const counts = new Map<Weekday, number>()
  for (const d of last) counts.set(d, (counts.get(d) ?? 0) + 1)
  for (const d of WEEKDAYS) if ((counts.get(d) ?? 0) >= HABIT_CONSTANTS.weekdayRuns) return d
  return last.every(isWorkday) ? 'weekdays' : null
}

function runHabits(log: readonly HabitRecord[], now: LocalTime): Array<Omit<RunHabit, 'id'> & { key: string }> {
  const groups = new Map<string, Array<Extract<HabitRecord, { kind: 'routine_run' }>>>()
  for (const r of log) {
    if (r.kind !== 'routine_run' || !r.where || !HABIT_WHYS.includes(r.why)) continue
    const k = `${r.routine}\n${r.where}`
    groups.set(k, [...(groups.get(k) ?? []), r])
  }
  const out: Array<Omit<RunHabit, 'id'> & { key: string }> = []
  for (const runs of groups.values()) {
    if (runs.length < HABIT_CONSTANTS.habitRuns) continue
    const evidenceDays = new Set(runs.map((r) => habitDay(r.at))).size
    if (evidenceDays < HABIT_CONSTANTS.minEvidenceDays) continue
    let part: Part | null = null
    let best = 0
    for (const p of PARTS) {
      const n = runs.filter((r) => partOfDay(r.at) === p).length
      if (n > best) [part, best] = [p, n]
    }
    if (!part || best < HABIT_CONSTANTS.samePartRuns) continue
    const first = runs[0]!
    const inPart = runs.filter((r) => partOfDay(r.at) === part)
    const ctx: HabitContext = { routine: first.routine, where: first.where!, part }
    out.push({
      key: `run\n${ctx.routine}\n${ctx.where}\n${part}`,
      kind: 'run',
      ...ctx,
      days: dayPattern(inPart),
      runs: runs.length,
      evidenceDays,
      lastAt: runs[runs.length - 1]!.at,
      fromOffer: first.why === 'offer',
      confidence: confidence(log, ctx, now),
    })
  }
  return out
}

function pairHabits(log: readonly HabitRecord[], now: LocalTime): Array<Omit<PairHabit, 'id'> & { key: string }> {
  // Front apps in order; the same app twice in a row is one stay, timed from its latest visit.
  // Each new stay closes at most one back-and-forth: the stay two before it was the same app.
  const trail: Array<{ at: LocalTime; app: string }> = []
  const seen = new Map<string, { from: string; to: string; part: Part; days: Set<string>; lastAt: LocalTime }>()
  for (const r of log) {
    if (r.kind !== 'visit' || !r.where.startsWith('app:')) continue
    const app = r.where.slice(4)
    if (trail[trail.length - 1]?.app === app) {
      trail[trail.length - 1] = { at: r.at, app }
      continue
    }
    trail.push({ at: r.at, app })
    if (trail.length > 3) trail.shift()
    if (trail.length < 3) continue
    const [a, b, c] = [trail[0]!, trail[1]!, trail[2]!]
    if (a.app !== c.app) continue
    const gap = wallMinutes(c.at) - wallMinutes(a.at)
    if (gap < 0 || gap > HABIT_CONSTANTS.pairGapMinutes) continue
    const part = partOfDay(a.at)
    if (partOfDay(c.at) !== part) continue
    const day = habitDay(a.at)
    const age = daysBetween(day, now)
    if (age < 0 || age >= HABIT_CONSTANTS.pairWindowDays || !isWorkday(weekdayOfDate(day))) continue
    const key = `pair\n${a.app}\n${b.app}\n${part}`
    const s = seen.get(key) ?? { from: a.app, to: b.app, part, days: new Set<string>(), lastAt: c.at }
    s.days.add(day)
    if (c.at > s.lastAt) s.lastAt = c.at
    seen.set(key, s)
  }
  return [...seen.entries()]
    .filter(([, s]) => s.days.size >= HABIT_CONSTANTS.pairDays && s.days.size >= HABIT_CONSTANTS.minEvidenceDays)
    .map(([key, s]) => ({ key, kind: 'pair' as const, from: s.from, to: s.to, part: s.part, days: s.days.size, lastAt: s.lastAt }))
}

function declineHabits(log: readonly HabitRecord[]): Array<Omit<DeclineHabit, 'id'> & { key: string }> {
  const groups = new Map<string, { routine: string; part: Part; yes: number; no: number; days: Set<string> }>()
  for (const r of log) {
    // A timed-out offer was most likely never seen: it is neither a yes nor a no (D73).
    if (r.kind !== 'offer_answer' || r.answer === 'ignored' || HABIT_ID_RE.test(r.routine)) continue
    const part = partOfDay(r.at)
    const k = `no\n${r.routine}\n${part}`
    const g = groups.get(k) ?? { routine: r.routine, part, yes: 0, no: 0, days: new Set<string>() }
    if (r.answer === 'accepted') g.yes++
    else g.no++
    g.days.add(habitDay(r.at))
    groups.set(k, g)
  }
  return [...groups.entries()]
    .filter(([, g]) => g.yes + g.no >= HABIT_CONSTANTS.declineAnswers && g.no >= g.yes * 2 && g.days.size >= HABIT_CONSTANTS.minEvidenceDays)
    .map(([key, g]) => ({ key, kind: 'decline' as const, routine: g.routine, part: g.part, noes: g.no, yeses: g.yes }))
}

function routineStats(log: readonly HabitRecord[]): RoutineStat[] {
  const stats = new Map<string, RoutineStat>()
  for (const r of log) {
    if (r.kind !== 'routine_run') continue
    const s = stats.get(r.routine) ?? { routine: r.routine, runs: 0, done: 0, stopped: 0, failed: 0, lastAt: r.at, lastWhy: r.why, lastWhere: null }
    s.runs++
    s[r.outcome]++
    if (r.at >= s.lastAt) Object.assign(s, { lastAt: r.at, lastWhy: r.why, lastWhere: r.where ?? null })
    stats.set(r.routine, s)
  }
  return [...stats.values()].sort((a, b) => (a.lastAt < b.lastAt ? 1 : a.lastAt > b.lastAt ? -1 : a.routine < b.routine ? -1 : 1))
}

/**
 * What the log says, after retention: habitual Routines (requirement 6.3: 3 runs from one
 * place, 2 in one part of day, evidence from 3 days), app pairs worked back and forth, offers
 * the user usually turns down, and per-Routine run counts. Pure and deterministic.
 */
export function summarize(log: readonly HabitRecord[], now: LocalTime): HabitSummary {
  const recent = byTime(prune(log, now))
  const found = [...runHabits(recent, now), ...pairHabits(recent, now), ...declineHabits(recent)]
  const ids = assignIds(found.map((h) => h.key))
  const habits: Habit[] = found.map(({ key, ...h }) => ({ ...h, id: ids.get(key)! }) as Habit)
  const rank = (h: Habit) => (h.kind === 'run' ? 0 : h.kind === 'pair' ? 1 : 2)
  habits.sort((a, b) => rank(a) - rank(b) || (a.kind === 'run' && b.kind === 'run' ? b.runs - a.runs : 0) || (a.id < b.id ? -1 : 1))
  return { habits, routines: routineStats(recent) }
}

/** The key a "Make this a Routine?" pattern is known by, for its id. */
export function patternKey(p: { signal: 'copy_loop'; from: string; to: string } | { signal: 'similar_request'; firstChat: string } | { signal: 'app_pair'; from: string; to: string; part: Part }): string {
  switch (p.signal) {
    case 'copy_loop':
      return `copy\n${p.from}\n${p.to}`
    case 'similar_request':
      return `ask\n${p.firstChat}`
    case 'app_pair':
      return `pair\n${p.from}\n${p.to}\n${p.part}`
  }
}

/** "Nov 9", for a sentence. */
export function shortDate(at: LocalTime | string): string {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  return `${months[Number(at.slice(5, 7)) - 1] ?? ''} ${Number(at.slice(8, 10))}`
}
