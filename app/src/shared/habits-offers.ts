/**
 * Habit offers (docs/20-habit-memory.md section 4, D68): "Make this a Routine?" and "Run X
 * now?". Pure functions only: word overlap, counters and thresholds. Nothing here calls a
 * model, reads a file or a clock, or touches the network (requirement 7.3, HM-10); the service
 * passes in the log, the time, the Rules, the tombstones and the `allowNudge` verdict.
 *
 * Rules and tombstones can only make Klip quieter: each one is a further reason to say no,
 * never a reason to say yes.
 */

import { HABIT_CONSTANTS, HABIT_ID_RE, ROUTINE_ID_RE, daysBetween, dateOf, habitDay, habitId, isLocalTime, isWorkday, partOfDay, patternKey, shortDate, summarize, weekdayOfDate, type HabitRecord, type LocalTime, type Part, type PairHabit, type RunHabit, type Where, type DayPattern } from './habits'
import { isNeverOn, isQuiet, namesOfWhere, whenPhrase, type HabitRules } from './habits-file'
import { showName, type CopyLoop } from './repetition'

/** The `allowNudge` result for the offer's recipe: budget, quiet hours, ladder, pause, meetings, full screen. */
export type NudgeVerdict = { ok: true } | { ok: false; why: string }

/** What is in front now. `site` is a watch-list label or null; `appName` is only for matching Rules. */
export interface FrontPlace {
  bundleId: string | null
  site: string | null
  appName?: string | null
}

export interface OfferApp {
  bundleId: string
  name: string
}

export type MakeOffer =
  | { kind: 'make'; id: string; signal: 'copy_loop'; from: OfferApp; to: OfferApp; rounds: number }
  | { kind: 'make'; id: string; signal: 'similar_request'; chatIds: string[]; count: number }
  | { kind: 'make'; id: string; signal: 'app_pair'; from: OfferApp; to: OfferApp; part: Part; days: number }

export interface RunOffer {
  kind: 'run'
  /** The habit it came from. */
  id: string
  routine: string
  where: Where
  part: Part
  days: DayPattern
  runs: number
  lastAt: LocalTime
  confidence: number
}

export type HabitOffer = MakeOffer | RunOffer

// ---- "Same request, again" -------------------------------------------------------------

export interface ChatMessage {
  chatId: string
  at: LocalTime
  text: string
}

/** Chat ids and the number of different days: never any of the text. */
export interface SimilarResult {
  chatIds: string[]
  count: number
}

const STOP_WORDS = new Set(['a', 'an', 'and', 'are', 'as', 'at', 'be', 'but', 'by', 'can', 'could', 'do', 'for', 'from', 'how', 'i', 'if', 'in', 'into', 'is', 'it', 'its', 'me', 'my', 'of', 'on', 'or', 'our', 'please', 'so', 'that', 'the', 'then', 'this', 'to', 'up', 'us', 'was', 'we', 'what', 'with', 'would', 'you', 'your'])

/** Lowercased words without punctuation, stop words or one-letter words, as a set. */
export function normalizedWords(text: string): Set<string> {
  const words = text.normalize('NFKC').toLowerCase().split(/[^\p{L}\p{N}]+/u)
  return new Set(words.filter((w) => w.length >= 2 && !STOP_WORDS.has(w)))
}

export function jaccard(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (a.size === 0 && b.size === 0) return 0
  let both = 0
  for (const w of a) if (b.has(w)) both++
  return both / (a.size + b.size - both)
}

/**
 * Whether `msg` repeats earlier requests: word overlap of at least 0.6 with messages from 3
 * different days (counting today) in the last 14. Computed in memory when a message is sent;
 * the result holds chat ids and a count, so no text is kept (spec 4.1, signal 2).
 */
export function similarRequest(history: readonly ChatMessage[], msg: ChatMessage): SimilarResult | null {
  if (!isLocalTime(msg.at) || !ROUTINE_ID_RE.test(msg.chatId)) return null
  const mine = normalizedWords(msg.text)
  if (mine.size < HABIT_CONSTANTS.similarMinWords) return null
  const hits = history.filter((m) => {
    if (!isLocalTime(m.at) || !ROUTINE_ID_RE.test(m.chatId)) return false
    const age = daysBetween(m.at, msg.at)
    if (age < 0 || age >= HABIT_CONSTANTS.similarWindowDays || m.at > msg.at) return false
    const theirs = normalizedWords(m.text)
    return theirs.size >= HABIT_CONSTANTS.similarMinWords && jaccard(mine, theirs) >= HABIT_CONSTANTS.similarity
  })
  const days = new Set([...hits.map((m) => dateOf(m.at)), dateOf(msg.at)])
  if (days.size < HABIT_CONSTANTS.similarDays) return null
  const ordered = [...hits].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0))
  const chatIds = [...new Set([...ordered.map((m) => m.chatId), msg.chatId])]
  return { chatIds, count: days.size }
}

// ---- what the log says about past offers -----------------------------------------------

const today = (r: HabitRecord, now: LocalTime) => dateOf(r.at) === dateOf(now)

/** Offers shown on this local day, of any kind: the day's budget is counted against these. */
export function offersToday(log: readonly HabitRecord[], now: LocalTime): number {
  return log.filter((r) => r.kind === 'offer_shown' && today(r, now)).length
}

/** The day's budget for habit offers: the nudge budget, lowered by a Rules "max offers per day". */
export function offerBudget(budget: number, rules: HabitRules): number {
  const b = Math.max(0, Math.min(HABIT_CONSTANTS.maxOffersPerDay, Math.floor(Number.isFinite(budget) ? budget : 0)))
  return rules.maxPerDay === null ? b : Math.min(b, rules.maxPerDay)
}

interface OfferHistory {
  /** Shown on this local day already. */
  shownToday: boolean
  /** Answered in a way that ends it: made into a Routine, "Less often" for a pattern, or never. */
  closed: boolean
  /** Soft nos in a row since the last acceptance. An offer shown and never answered counts as one. */
  softNos: number
}

/** The history of offers about one id (a routine id for run offers, a habit id for make offers). */
function historyOf(log: readonly HabitRecord[], id: string, now: LocalTime, closing: readonly string[]): OfferHistory {
  let shownToday = false
  let closed = false
  let softNos = 0
  let open = false
  for (const r of log) {
    if (!('routine' in r) || r.routine !== id) continue
    if (r.kind === 'offer_shown') {
      if (today(r, now)) shownToday = true
      if (open) softNos++
      open = true
    } else if (r.kind === 'offer_answer') {
      open = false
      if (closing.includes(r.answer)) closed = true
      if (r.answer === 'accepted') softNos = 0
      else if (r.answer === 'later' || r.answer === 'ignored') softNos++
    }
  }
  if (open && !shownToday) softNos++
  return { shownToday, closed, softNos }
}

function frontWheres(front: FrontPlace | null | undefined): Where[] {
  if (!front) return []
  const out: Where[] = []
  if (front.site) out.push(`site:${front.site}`)
  if (front.bundleId) out.push(`app:${front.bundleId}`)
  return out
}

function blockedByRules(rules: HabitRules, now: LocalTime, names: ReadonlyArray<string | null | undefined>): boolean {
  return isQuiet(rules, now) || isNeverOn(rules, names)
}

function frontNames(front: FrontPlace | null | undefined): string[] {
  if (!front) return []
  return [front.site, front.bundleId, front.appName].filter((n): n is string => typeof n === 'string' && n.length > 0)
}

const appOf = (bundleId: string, apps: ReadonlyMap<string, string> | undefined, fallback?: string): OfferApp => ({ bundleId, name: showName(apps?.get(bundleId) ?? fallback ?? bundleId) })

// ---- "Make this a Routine?" ------------------------------------------------------------

export interface MakeOfferInput {
  log: readonly HabitRecord[]
  now: LocalTime
  rules: HabitRules
  tombstones: ReadonlySet<string>
  nudge: NudgeVerdict
  /** The day's nudge budget (for example `dailyCap(perDay, prefs)`). */
  budget: number
  front?: FrontPlace | null
  /** A copy loop that just completed (shared/repetition.ts). */
  copyLoop?: CopyLoop | null
  /** The result of `similarRequest` for the message just sent. */
  similar?: SimilarResult | null
  /** Bundle id to app name, for the bubble. */
  apps?: ReadonlyMap<string, string>
}

/**
 * The "Make this a Routine?" offer to show now, or null. The three signals of spec 4.1, in
 * order: a copy loop that just completed, a request sent again, the same pair of apps worked
 * back and forth. Each pattern is offered at most once a day, never again once accepted,
 * turned down or "never", and not after 3 soft nos (requirements 5.1, 5.2, 7.2).
 */
export function makeRoutineOffer(input: MakeOfferInput): MakeOffer | null {
  const { log, now, rules, tombstones } = input
  if (!input.nudge.ok || !isLocalTime(now)) return null
  if (offersToday(log, now) >= offerBudget(input.budget, rules)) return null
  if (blockedByRules(rules, now, frontNames(input.front))) return null
  const candidates: MakeOffer[] = []
  const loop = input.copyLoop
  if (loop) {
    const id = habitId(patternKey({ signal: 'copy_loop', from: loop.from.bundleId, to: loop.to.bundleId }))
    const names = [loop.from.bundleId, loop.from.name, loop.to.bundleId, loop.to.name, input.apps?.get(loop.from.bundleId), input.apps?.get(loop.to.bundleId)]
    if (!isNeverOn(rules, names)) candidates.push({ kind: 'make', id, signal: 'copy_loop', from: appOf(loop.from.bundleId, input.apps, loop.from.name), to: appOf(loop.to.bundleId, input.apps, loop.to.name), rounds: loop.rounds })
  }
  const similar = input.similar
  if (similar && similar.chatIds.length > 0 && similar.count >= HABIT_CONSTANTS.similarDays && similar.chatIds.every((c) => ROUTINE_ID_RE.test(c))) {
    candidates.push({ kind: 'make', id: habitId(patternKey({ signal: 'similar_request', firstChat: similar.chatIds[0]! })), signal: 'similar_request', chatIds: [...similar.chatIds], count: similar.count })
  }
  const part = partOfDay(now)
  const inFront = input.front?.bundleId ?? null
  for (const h of summarize(log, now).habits) {
    if (h.kind !== 'pair' || h.part !== part || (inFront !== h.from && inFront !== h.to)) continue
    if (isNeverOn(rules, [h.from, h.to, input.apps?.get(h.from), input.apps?.get(h.to)])) continue
    candidates.push(pairOffer(h, input.apps))
  }
  for (const c of candidates) {
    if (tombstones.has(c.id)) continue
    const past = historyOf(log, c.id, now, ['accepted', 'dismissed', 'never'])
    if (past.shownToday || past.closed || past.softNos >= HABIT_CONSTANTS.softNos) continue
    return c
  }
  return null
}

function pairOffer(h: PairHabit, apps: ReadonlyMap<string, string> | undefined): MakeOffer {
  return { kind: 'make', id: h.id, signal: 'app_pair', from: appOf(h.from, apps), to: appOf(h.to, apps), part: h.part, days: h.days }
}

// ---- "Run X now?" ----------------------------------------------------------------------

export interface RunOfferInput {
  log: readonly HabitRecord[]
  now: LocalTime
  rules: HabitRules
  tombstones: ReadonlySet<string>
  nudge: NudgeVerdict
  budget: number
  front: FrontPlace | null
  /** The Routines that exist now. A Routine that was deleted is never offered. */
  routines: ReadonlyArray<{ id: string; running: boolean }>
}

function daysMatch(days: DayPattern, now: LocalTime): boolean {
  if (days === null) return true
  const d = weekdayOfDate(habitDay(now))
  return days === 'weekdays' ? isWorkday(d) : d === days
}

/** Ran on this local date, or in this habit day (an evening runs on past midnight), or stamped later (the clock went back). */
function ranToday(log: readonly HabitRecord[], routine: string, now: LocalTime): boolean {
  return log.some((r) => r.kind === 'routine_run' && r.routine === routine && (dateOf(r.at) === dateOf(now) || habitDay(r.at) === habitDay(now) || r.at > now))
}

/** Declined so often in this part of day that What Klip noticed says Klip doesn't offer it then. Tombstoning that line keeps it quiet. */
function declinedNow(habits: ReturnType<typeof summarize>['habits'], routine: string, part: Part): boolean {
  return habits.some((h) => h.kind === 'decline' && h.routine === routine && h.part === part)
}

/**
 * The "Run X now?" offer to show now, or null. Every condition of spec 4.2 / requirement 6.1
 * must hold: the front app or site is the habit's place, the part of day (and weekday, for a
 * weekday habit) matches, the Routine exists, isn't running and hasn't run today, nothing in
 * Rules blocks it, its habit isn't tombstoned, `allowNudge` allows it, the day's budget has
 * room, confidence is at least 0.6, and it has not had 3 soft nos in a row.
 */
export function runRoutineOffer(input: RunOfferInput): RunOffer | null {
  const { log, now, rules, tombstones } = input
  if (!input.nudge.ok || !isLocalTime(now) || !input.front) return null
  if (offersToday(log, now) >= offerBudget(input.budget, rules)) return null
  if (blockedByRules(rules, now, frontNames(input.front))) return null
  const here = frontWheres(input.front)
  const part = partOfDay(now)
  const exists = new Map(input.routines.filter((r) => ROUTINE_ID_RE.test(r.id) && !HABIT_ID_RE.test(r.id)).map((r) => [r.id, r.running]))
  const { habits } = summarize(log, now)
  const fits = habits
    .filter((h): h is RunHabit => h.kind === 'run')
    .filter((h) => !tombstones.has(h.id) && here.includes(h.where) && h.part === part && daysMatch(h.days, now))
    .filter((h) => exists.get(h.routine) === false)
    .filter((h) => h.confidence >= HABIT_CONSTANTS.minConfidence)
    .filter((h) => !isNeverOn(rules, namesOfWhere(h.where)) && !declinedNow(habits, h.routine, part))
    .filter((h) => !ranToday(log, h.routine, now))
    .filter((h) => !log.some((r) => r.kind === 'offer_answer' && r.routine === h.routine && r.answer === 'never' && r.where === h.where))
    .filter((h) => {
      const past = historyOf(log, h.routine, now, [])
      return !past.shownToday && past.softNos < HABIT_CONSTANTS.softNos
    })
    .sort((a, b) => b.confidence - a.confidence || (a.id < b.id ? -1 : 1))
  const h = fits[0]
  if (!h) return null
  return { kind: 'run', id: h.id, routine: h.routine, where: h.where, part: h.part, days: h.days, runs: h.runs, lastAt: h.lastAt, confidence: h.confidence }
}

// ---- "Why am I seeing this?" -----------------------------------------------------------

const placeOf = (w: Where) => (w.startsWith('site:') ? w.slice(5) : w.slice(4))

/**
 * The one log summary behind an offer, in one sentence (requirement 6.5). Run offers include their
 * confidence. `place` is the run offer's place as people know it (the app's shown name); without
 * it the label or bundle id is used.
 */
export function whyLine(offer: HabitOffer, place?: string): string {
  if (offer.kind === 'run') {
    const pct = Math.round(offer.confidence * 100)
    return `You ran this ${offer.runs} times in ${place || placeOf(offer.where)}, usually ${whenPhrase(offer.part, offer.days)}, last on ${shortDate(offer.lastAt)} (confidence ${pct}%).`
  }
  switch (offer.signal) {
    case 'copy_loop':
      return `You copied from ${offer.from.name} into ${offer.to.name} ${offer.rounds} times in the last 5 minutes.`
    case 'similar_request':
      return `You sent agents a similar message on ${offer.count} different days in the last ${HABIT_CONSTANTS.similarWindowDays} days.`
    case 'app_pair':
      return `You went back and forth between ${offer.from.name} and ${offer.to.name} in the ${offer.part} on ${offer.days} weekdays in the last 3 weeks.`
  }
}
