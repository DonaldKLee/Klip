/**
 * `habits.md` (docs/20-habit-memory.md section 3.2, D68): the readable, editable file of what
 * Klip has noticed. Pure: format, parse, typed Rules, tombstones from a user's edit, and the
 * sentences Klip writes from a summary of the log.
 *
 * Parsing follows the routine-file rules (shared/doc-file.ts): unknown headings or keys, a file
 * over 20 KB, control characters or a secret-shaped line reject the whole file and the error
 * names the line. **Rules** is the user's: its bytes are kept exactly across every regeneration,
 * and Klip only ever appends a "never suggest on" line when asked to (Never here). A rule can
 * only make Klip quieter. **What Klip noticed** and **Routines you run** are Klip's and are
 * replaced from the log on each save.
 *
 * The file is data: it never goes into an agent's prompt and never reaches the policy engine.
 */

import { WEEKDAYS, hhmm, type Weekday } from './activity'
import { HINT_LINE, secretLine } from './doc-file'
import { HABIT_CONSTANTS, HABIT_ID_RE, isWorkday, minutesOf, shortDate, weekdayOfDate, type DayPattern, type Habit, type HabitSummary, type LocalTime, type Part, type RoutineStat, type RunWhy, type Where } from './habits'

export const HABITS_FILE_LIMITS = {
  bytes: 20_000,
  /** Characters in one line of What Klip noticed or Routines you run. */
  line: 300,
  /** Names in one "never suggest on" line, and in all of them together. */
  names: 50,
  name: 64,
} as const

export const HABIT_SECTIONS = ['Rules', 'What Klip noticed', 'Routines you run'] as const
export type HabitSection = (typeof HABIT_SECTIONS)[number]

export const RULES_HINT = '<!-- Yours. Klip obeys these and never rewrites them. -->'
export const NOTICED_HINT = '<!-- Klip rewrites this section. Delete a line to make Klip forget it. -->'
/** The Rules body of a new file. */
export const DEFAULT_RULES = `${RULES_HINT}\n\n`

export interface NoticedLine {
  id: string
  text: string
}

/** The file, as lines. `rules` is the raw Rules body, byte for byte: '' or ending in a newline. */
export interface HabitsDoc {
  /** `2026-11-16 09:30`, or null when the header has none. */
  updated: string | null
  rules: string
  noticed: NoticedLine[]
  routines: string[]
}

export type QuietDays = 'daily' | 'weekdays' | 'weekends' | Weekday

/** A quiet stretch: minutes after midnight, `from` to `to` (may wrap past midnight; equal means all day). */
export interface QuietRule {
  days: QuietDays
  from: number
  to: number
}

/** What the Rules say. Every field can only narrow what Klip does. */
export interface HabitRules {
  /** Lowercased app names, bundle ids or site labels Klip never suggests on. */
  never: string[]
  quiet: QuietRule[]
  /** The lowest "max offers per day" given, or null. */
  maxPerDay: number | null
}

export const NO_RULES: HabitRules = { never: [], quiet: [], maxPerDay: null }

export type HabitsParsed = { ok: true; doc: HabitsDoc; rules: HabitRules } | { ok: false; error: string }

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u2028\u2029]/
const UPDATED_RE = /^(\d{4})-(\d{2})-(\d{2}) ([01]\d|2[0-3]):([0-5]\d)$/
const HEADING_RE = /^##\s+(.+?)\s*$/
const NOTICED_RE = /^[-*]\s+\[([^\]]*)\]\s+(\S.*?)\s*$/
const BULLET_RE = /^[-*]\s+(\S.*?)\s*$/

const fail = (error: string): HabitsParsed => ({ ok: false, error })

// ---- rules -----------------------------------------------------------------------------

const DAY_WORDS: Record<string, QuietDays> = {
  'every day': 'daily',
  daily: 'daily',
  weekdays: 'weekdays',
  weekends: 'weekends',
  ...Object.fromEntries(WEEKDAYS.map((d) => [d, d])),
  ...Object.fromEntries(['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'].map((d, i) => [d, WEEKDAYS[i]!])),
}

/** `weekdays before 09:00`, `daily after 21:00`, `sat 12:00-14:00`, `weekends`, `before 08:00`. */
export function parseQuiet(raw: string): QuietRule | string {
  const t = raw.trim().toLowerCase().replace(/\s+/g, ' ')
  const m = /^(?:(every day|daily|weekdays|weekends|[a-z]+)\s*)?(?:(before|after) (\d{2}:\d{2})|(\d{2}:\d{2}) ?- ?(\d{2}:\d{2}))?$/.exec(t)
  if (!m || t === '') return 'quiet must look like “weekdays before 09:00”, “daily after 21:00” or “sat 12:00-14:00”'
  const days = m[1] === undefined ? 'daily' : DAY_WORDS[m[1]]
  if (!days) return `“${m[1]!.slice(0, 20)}” isn’t a day: use daily, weekdays, weekends or a weekday`
  if (m[2]) {
    const at = hhmm(m[3]!)
    if (at === null) return 'give the time as 24-hour HH:MM, like 09:00'
    return m[2] === 'before' ? { days, from: 0, to: at } : { days, from: at, to: 24 * 60 }
  }
  if (m[4]) {
    const from = hhmm(m[4])
    const to = hhmm(m[5]!)
    if (from === null || to === null) return 'give the times as 24-hour HH:MM, like 12:00-14:00'
    if (from === to) return 'a quiet stretch needs two different times'
    return { days, from, to }
  }
  if (m[1] === undefined) return 'quiet needs days or times'
  return { days, from: 0, to: 0 }
}

const dayMatches = (d: QuietDays, day: Weekday) => d === 'daily' || (d === 'weekdays' ? isWorkday(day) : d === 'weekends' ? !isWorkday(day) : d === day)

/** Whether a Rules quiet line holds at this local time. */
export function isQuiet(rules: HabitRules, at: LocalTime): boolean {
  const mins = minutesOf(at)
  const day = weekdayOfDate(at.slice(0, 10))
  return rules.quiet.some((q) => {
    if (!dayMatches(q.days, day)) return false
    if (q.from === q.to) return true
    return q.from < q.to ? mins >= q.from && mins < q.to : mins >= q.from || mins < q.to
  })
}

/** Whether a Rules "never suggest on" line names this place, app or app name (any case). */
export function isNeverOn(rules: HabitRules, names: ReadonlyArray<string | null | undefined>): boolean {
  if (rules.never.length === 0) return false
  return names.some((n) => typeof n === 'string' && n.length > 0 && rules.never.includes(n.trim().toLowerCase()))
}

/** The names to check a place against: the label or bundle id, plus a shown name if there is one. */
export function namesOfWhere(where: Where | null | undefined, shownName?: string | null): string[] {
  const out: string[] = []
  if (where) out.push(where.slice(where.indexOf(':') + 1))
  if (shownName) out.push(shownName)
  return out
}

const RULE_KEYS = ['never suggest on', 'quiet', 'max offers per day'] as const
const NAME_RE = /^[\p{L}\p{N}][\p{L}\p{N} .&'’+_-]*$/u

/** Rules from the raw body. `firstLine` is the 1-based file line the body starts on, for errors. */
function parseRules(body: string, firstLine: number): HabitRules | string {
  const rules: HabitRules = { never: [], quiet: [], maxPerDay: null }
  for (const [k, raw] of body.replace(/\r\n?/g, '\n').split('\n').entries()) {
    const at = ` (line ${firstLine + k})`
    if (raw.trim() === '' || HINT_LINE.test(raw)) continue
    const b = BULLET_RE.exec(raw.trim())
    const m = b ? /^([A-Za-z][A-Za-z ]*?)\s*:\s*(.*)$/.exec(b[1]!) : null
    if (!m) return `Each rule is a line like “- never suggest on: Chase”, not “${raw.trim().slice(0, 40)}”.${at}`
    const key = m[1]!.toLowerCase().replace(/\s+/g, ' ')
    const value = m[2]!.trim()
    if (!(RULE_KEYS as readonly string[]).includes(key)) return `Unknown rule “${key.slice(0, 40)}”. Rules can be: ${RULE_KEYS.join(', ')}.${at}`
    if (key === 'never suggest on') {
      const names = value.split(',').map((s) => s.trim())
      if (names.length === 0 || names.some((s) => s === '')) return `Name at least one app or site, separated by commas.${at}`
      for (const n of names) if (n.length > HABITS_FILE_LIMITS.name || !NAME_RE.test(n)) return `“${n.slice(0, 40)}” isn’t an app or site name.${at}`
      for (const n of names) if (!rules.never.includes(n.toLowerCase())) rules.never.push(n.toLowerCase())
      if (rules.never.length > HABITS_FILE_LIMITS.names) return `At most ${HABITS_FILE_LIMITS.names} names in “never suggest on”.${at}`
    } else if (key === 'quiet') {
      const q = parseQuiet(value)
      if (typeof q === 'string') return `${q}.${at}`
      rules.quiet.push(q)
      if (rules.quiet.length > 20) return `At most 20 quiet lines.${at}`
    } else {
      if (!/^\d{1,2}$/.test(value) || Number(value) > HABIT_CONSTANTS.maxOffersPerDay) return `max offers per day must be 0 to ${HABIT_CONSTANTS.maxOffersPerDay}.${at}`
      // The lowest one wins: a rule can only lower the budget.
      rules.maxPerDay = Math.min(rules.maxPerDay ?? HABIT_CONSTANTS.maxOffersPerDay, Number(value))
    }
  }
  return rules
}

// ---- parse -----------------------------------------------------------------------------

/** Start offsets of each line in `source`, and the lines without their line break. */
function splitLines(source: string): Array<{ start: number; end: number; text: string }> {
  const out: Array<{ start: number; end: number; text: string }> = []
  const re = /\r\n|\r|\n/g
  let start = 0
  for (let m = re.exec(source); m; m = re.exec(source)) {
    out.push({ start, end: m.index + m[0].length, text: source.slice(start, m.index) })
    start = m.index + m[0].length
  }
  if (start < source.length) out.push({ start, end: source.length, text: source.slice(start) })
  return out
}

/** Reads `habits.md`. Strict: anything unexpected rejects the whole file; nothing is partly applied. */
export function parseHabits(source: string): HabitsParsed {
  if (new TextEncoder().encode(source).length > HABITS_FILE_LIMITS.bytes) return fail('The file is over 20 KB.')
  if (CONTROL.test(source)) {
    const n = source.replace(/\r\n?/g, '\n').split('\n').findIndex((l) => CONTROL.test(l))
    return fail(`The file has control characters in it. (line ${n + 1})`)
  }
  const secret = secretLine(source)
  if (secret !== null) return fail(`This looks like a password or key. Take it out: habits.md is no place for secrets. (line ${secret})`)
  const lines = splitLines(source)
  let i = 0
  while (i < lines.length && lines[i]!.text.trim() === '') i++
  if (lines[i]?.text.trim() !== '---') return fail('The file must start with a header between two --- lines.')
  const close = lines.findIndex((l, k) => k > i && l.text.trim() === '---')
  if (close < 0) return fail('The header never closes: add a second --- line.')

  let updated: string | null = null
  for (let k = i + 1; k < close; k++) {
    const line = lines[k]!.text
    const at = ` (line ${k + 1})`
    if (line.trim() === '' || line.trim().startsWith('#')) continue
    const m = /^([A-Za-z][A-Za-z-]*):\s*(.*?)\s*$/.exec(line)
    if (!m) return fail(`Header line “${line.slice(0, 40)}” isn’t key: value.${at}`)
    if (m[1]!.toLowerCase() !== 'updated') return fail(`Unknown header key “${m[1]!.toLowerCase().slice(0, 40)}”. Allowed: updated.${at}`)
    if (updated !== null) return fail(`“updated” appears twice in the header.${at}`)
    const u = UPDATED_RE.exec(m[2]!)
    if (!u) return fail(`updated must look like 2026-11-16 09:30.${at}`)
    updated = m[2]!
  }

  // Sections: where each starts and ends, by line.
  const found = new Map<HabitSection, { head: number; from: number; to: number }>()
  let current: HabitSection | null = null
  for (let k = close + 1; k < lines.length; k++) {
    const h = HEADING_RE.exec(lines[k]!.text)
    if (h) {
      const title = HABIT_SECTIONS.find((s) => s.toLowerCase() === h[1]!.toLowerCase())
      if (!title) return fail(`Unknown section “${h[1]!.slice(0, 40)}”. Allowed: ${HABIT_SECTIONS.join(', ')}. (line ${k + 1})`)
      if (found.has(title)) return fail(`The ${title} section appears twice. (line ${k + 1})`)
      if (current) found.get(current)!.to = k
      found.set(title, { head: k, from: k + 1, to: lines.length })
      current = title
    } else if (current === null && lines[k]!.text.trim() !== '') {
      return fail(`Put everything after the header under a ## section heading. (line ${k + 1})`)
    }
  }

  let rulesRaw = DEFAULT_RULES
  let rules: HabitRules = { ...NO_RULES, never: [], quiet: [] }
  const r = found.get('Rules')
  if (r) {
    const start = r.from < lines.length ? lines[r.from]!.start : source.length
    const end = r.to < lines.length ? lines[r.to]!.start : source.length
    rulesRaw = source.slice(start, end)
    // Only when Rules is the last thing in the file can it lack a final line break.
    if (rulesRaw !== '' && !/[\r\n]$/.test(rulesRaw)) rulesRaw += '\n'
    const parsed = parseRules(rulesRaw, r.from + 1)
    if (typeof parsed === 'string') return fail(parsed)
    rules = parsed
  }

  const noticed: NoticedLine[] = []
  const n = found.get('What Klip noticed')
  if (n) {
    for (let k = n.from; k < n.to; k++) {
      const line = lines[k]!.text
      const at = ` (line ${k + 1})`
      if (line.trim() === '' || HINT_LINE.test(line)) continue
      const m = NOTICED_RE.exec(line.trim())
      if (!m) return fail(`Lines in What Klip noticed start with “- [h-1234]”. Put your own lines under Rules.${at}`)
      if (!HABIT_ID_RE.test(m[1]!)) return fail(`“[${m[1]!.slice(0, 12)}]” isn’t one of Klip’s ids.${at}`)
      if (noticed.some((x) => x.id === m[1])) return fail(`The id ${m[1]} appears twice.${at}`)
      if (m[2]!.length > HABITS_FILE_LIMITS.line) return fail(`This line is over ${HABITS_FILE_LIMITS.line} characters.${at}`)
      noticed.push({ id: m[1]!, text: m[2]! })
    }
  }

  const routines: string[] = []
  const rr = found.get('Routines you run')
  if (rr) {
    for (let k = rr.from; k < rr.to; k++) {
      const line = lines[k]!.text
      const at = ` (line ${k + 1})`
      if (line.trim() === '' || HINT_LINE.test(line)) continue
      const m = BULLET_RE.exec(line.trim())
      if (!m) return fail(`Lines in Routines you run start with “- ”.${at}`)
      if (m[1]!.length > HABITS_FILE_LIMITS.line) return fail(`This line is over ${HABITS_FILE_LIMITS.line} characters.${at}`)
      routines.push(m[1]!)
    }
  }
  return { ok: true, doc: { updated, rules: rulesRaw, noticed, routines }, rules }
}

// ---- format ----------------------------------------------------------------------------

/** The canonical text. The Rules body is written exactly as given. */
export function formatHabits(doc: HabitsDoc): string {
  const rules = doc.rules === '' || /[\r\n]$/.test(doc.rules) ? doc.rules : `${doc.rules}\n`
  const head = doc.updated === null ? '---\n---\n' : `---\nupdated: ${doc.updated}\n---\n`
  const noticed = [NOTICED_HINT, ...doc.noticed.map((l) => `- [${l.id}] ${l.text}`)].join('\n')
  const routines = doc.routines.map((l) => `- ${l}`).join('\n')
  return `${head}\n## Rules\n${rules}## What Klip noticed\n${noticed}\n\n## Routines you run\n${routines}${routines ? '\n' : ''}`
}

/** `2026-11-16 09:30` for the header. */
export function updatedStamp(now: LocalTime): string {
  return now.replace('T', ' ')
}

// ---- tombstones ------------------------------------------------------------------------

export type EditResult = { ok: true; tombstones: string[]; doc: HabitsDoc; rules: HabitRules } | { ok: false; error: string }

/**
 * After the user edits the file: the ids that were in What Klip noticed before and are gone
 * now. Each becomes a tombstone (stored by the caller, never in the file). A file that doesn't
 * parse forgets nothing.
 */
export function tombstonesFromEdit(prevIds: Iterable<string>, newText: string): EditResult {
  const p = parseHabits(newText)
  if (!p.ok) return p
  const now = new Set(p.doc.noticed.map((l) => l.id))
  const tombstones = [...new Set(prevIds)].filter((id) => HABIT_ID_RE.test(id) && !now.has(id))
  return { ok: true, tombstones, doc: p.doc, rules: p.rules }
}

/**
 * The file with `- never suggest on: <name>` added at the end of Rules (Never here, requirement
 * 6.4). Every byte already there stays; a name already named changes nothing.
 */
export function addNeverRule(source: string, name: string): { ok: true; text: string } | { ok: false; error: string } {
  const clean = name.trim()
  if (clean.length === 0 || clean.length > HABITS_FILE_LIMITS.name || !NAME_RE.test(clean)) return { ok: false, error: 'That isn’t an app or site name Klip can write down.' }
  const p = parseHabits(source)
  if (!p.ok) return p
  if (p.rules.never.includes(clean.toLowerCase())) return { ok: true, text: source }
  const line = `- never suggest on: ${clean}\n`
  const lines = splitLines(source)
  const open = lines.findIndex((l) => l.text.trim() !== '')
  const close = lines.findIndex((l, k) => k > open && l.text.trim() === '---')
  const head = lines.findIndex((l, k) => k > close && /^rules$/i.test(HEADING_RE.exec(l.text)?.[1] ?? ''))
  const breakAfter = (s: string) => (s === '' || /[\r\n]$/.test(s) ? '' : '\n')
  let text: string
  if (head < 0) {
    // No Rules yet: the section goes right after the header.
    const at = lines[close]!.end
    const before = source.slice(0, at)
    text = `${before}${breakAfter(before)}\n## Rules\n${line}\n${source.slice(at).replace(/^(\r?\n)+/, '')}`
  } else {
    // After the last line in Rules with anything on it, so the user's lines and the blank line before the next heading stay as they are.
    const start = head + 1 < lines.length ? lines[head + 1]!.start : source.length
    const next = lines.findIndex((l, k) => k > head && HEADING_RE.test(l.text))
    const end = next < 0 ? source.length : lines[next]!.start
    const body = splitLines(source.slice(start, end))
    let last = body.length - 1
    while (last >= 0 && body[last]!.text.trim() === '') last--
    const at = last < 0 ? start : start + body[last]!.end
    const before = source.slice(0, at)
    text = `${before}${breakAfter(before)}${line}${source.slice(at)}`
  }
  const check = parseHabits(text)
  return check.ok ? { ok: true, text } : { ok: false, error: check.error }
}

// ---- sentences -------------------------------------------------------------------------

export interface DocNames {
  /** Routine id to its name. A Routine not here has been deleted: its lines are left out. */
  routines: ReadonlyMap<string, string>
  /** Bundle id to app name, for sentences. */
  apps?: ReadonlyMap<string, string>
}

/** A name fit for a sentence: no quotes, brackets or control characters, never anything shaped like a URL or path. */
function sentenceName(name: string | undefined, fallback: string): string {
  const t = (name ?? '').replace(/["“”[\]<>`\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60).trim()
  if (t === '' || /:\/\/|^www\.|^[/~]|\/\w/i.test(t) || secretLine(t) !== null || CONTROL.test(t)) return fallback
  return t
}

/** An app's name for a sentence: the name Klip saw, else the end of its bundle id (`com.apple.Preview` → Preview). */
function appName(bundleId: string, names: DocNames): string {
  const tail = bundleId.split('.').pop() ?? bundleId
  return sentenceName(names.apps?.get(bundleId), sentenceName(tail.charAt(0).toUpperCase() + tail.slice(1), bundleId))
}

function placeName(where: Where | null, names: DocNames): string {
  if (!where) return ''
  return where.startsWith('site:') ? where.slice(5) : appName(where.slice(4), names)
}

const DAY_NAMES: Record<Weekday, string> = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' }

/** "on Monday mornings", "on weekday afternoons", "in the evening". */
export function whenPhrase(part: Part, days: DayPattern): string {
  if (days === null) return `in the ${part}`
  return `on ${days === 'weekdays' ? 'weekday' : DAY_NAMES[days]} ${part}s`
}

const WHY_WORDS: Record<RunWhy, string> = { manual: 'by hand', schedule: 'on its schedule', offer: 'from an offer', quick_bar: 'from the quick bar', hey_klip: 'from Hey Klip' }

/** Routine names to show, with the id added where two Routines share a name. */
function routineLabels(names: DocNames): Map<string, string> {
  const shown = new Map<string, string>()
  const count = new Map<string, number>()
  for (const [id, n] of names.routines) {
    const s = sentenceName(n, id)
    shown.set(id, s)
    count.set(s.toLowerCase(), (count.get(s.toLowerCase()) ?? 0) + 1)
  }
  for (const [id, s] of shown) if ((count.get(s.toLowerCase()) ?? 0) > 1 && s !== id) shown.set(id, `${s} (${id})`)
  return shown
}

/** One sentence for What Klip noticed, or null when it is about a Routine that no longer exists. */
export function noticedText(h: Habit, names: DocNames, labels = routineLabels(names)): string | null {
  switch (h.kind) {
    case 'run': {
      const name = labels.get(h.routine)
      if (!name) return null
      const tail = h.fromOffer ? ' It started as an offer you accepted.' : ''
      return `You run "${name}" ${whenPhrase(h.part, h.days)}, usually in ${placeName(h.where, names)}. ${h.runs} runs, last ${shortDate(h.lastAt)}.${tail}`
    }
    case 'pair':
      return `You go back and forth between ${appName(h.from, names)} and ${appName(h.to, names)} in the ${h.part}, on ${h.days} weekdays in the last 3 weeks.`
    case 'decline': {
      const name = labels.get(h.routine)
      if (!name) return null
      return `You usually say no to "${name}" in the ${h.part}, so Klip doesn't offer it then.`
    }
  }
}

/** One line for Routines you run, or null for a deleted Routine. */
export function routineText(s: RoutineStat, names: DocNames, labels = routineLabels(names)): string | null {
  const name = labels.get(s.routine)
  if (!name) return null
  const parts = [`${s.done} done`, ...(s.stopped ? [`${s.stopped} stopped`] : []), ...(s.failed ? [`${s.failed} failed`] : [])]
  const where = s.lastWhere ? `, in ${placeName(s.lastWhere, names)}` : ''
  return `${name}: ${s.runs} run${s.runs === 1 ? '' : 's'}, ${parts.join(', ')}. Last run ${shortDate(s.lastAt)} ${WHY_WORDS[s.lastWhy]}${where}.`
}

/** A line that would make the file unreadable (a secret shape, too long) is left out. */
const safeLine = (t: string | null): t is string => t !== null && t.length <= HABITS_FILE_LIMITS.line && secretLine(t) === null && !CONTROL.test(t)

/** The doc Klip writes from a summary: the given Rules body untouched, tombstoned habits left out. */
export function habitsDoc(summary: HabitSummary, names: DocNames, opts: { rules: string; now: LocalTime; tombstones?: ReadonlySet<string> }): HabitsDoc {
  const labels = routineLabels(names)
  const noticed = summary.habits.filter((h) => !opts.tombstones?.has(h.id)).flatMap((h) => {
    const text = noticedText(h, names, labels)
    return safeLine(text) ? [{ id: h.id, text }] : []
  })
  const routines = summary.routines.map((s) => routineText(s, names, labels)).filter(safeLine)
  return { updated: updatedStamp(opts.now), rules: opts.rules, noticed, routines }
}

/**
 * The new file after a save: the previous file's Rules kept byte for byte, Klip's sections
 * replaced. A previous file that doesn't parse is the user's to fix, so it is never written over.
 */
export function regenerateHabits(prev: string | null, summary: HabitSummary, names: DocNames, now: LocalTime, tombstones?: ReadonlySet<string>): { ok: true; text: string } | { ok: false; error: string } {
  let rules = DEFAULT_RULES
  if (prev !== null) {
    const p = parseHabits(prev)
    if (!p.ok) return p
    rules = p.doc.rules
  }
  const text = formatHabits(habitsDoc(summary, names, { rules, now, ...(tombstones ? { tombstones } : {}) }))
  const check = parseHabits(text)
  return check.ok ? { ok: true, text } : { ok: false, error: check.error }
}
