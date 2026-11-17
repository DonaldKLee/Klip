/**
 * Proactive mode's activity classifier (docs/10-proactive-mode-lld.md, section 3).
 * Pure: sensor facts in, an activity state out. No content is read here: a window title
 * is only ever matched against lowercase substrings, never stored or shown.
 */

import type { Clip } from './clip'
import { parseClip } from './clip'
import type { ParseResult } from './protocol'
import { FEED_DOMAINS, domainMatches, normaliseHost } from './domains'
import { UNREAD_DOCK_NAMES } from './unread'

export type AppCategory = 'work' | 'comms' | 'distracting' | 'meeting' | 'agent' | 'other'

export type ActivityState = 'unknown' | 'away' | 'meeting' | 'focused' | 'distracted' | 'waiting_on_agent' | 'idle' | 'winding_down' | 'active'

export const ACTIVITY_STATES: readonly ActivityState[] = ['unknown', 'away', 'meeting', 'focused', 'distracted', 'waiting_on_agent', 'idle', 'winding_down', 'active']

export interface Sample {
  at: number
  app: { bundleId: string; name: string } | null
  /** Only for watched apps. Matched in memory, never stored. */
  title: string | null
  fullScreen: boolean
  /** Seconds since the last key press, and since any input. */
  keyIdleS: number
  idleS: number
  locked: boolean
  /** Phase D; null means unknown. */
  mic: boolean | null
  camera: boolean | null
  eventNow: boolean | null
  /** Klip helpers with a task, plus external agent CLIs reporting "working". */
  agentsWorking: number
  /**
   * Seconds since the last scroll, and the bare host of the front browser tab (watched browsers
   * only). null: unknown or not allowed (the pact that names them, WEB_FACTS_VERSION, isn't
   * accepted). In memory only: never logged, stored or put in the habit log.
   */
  scrollIdleS: number | null
  domain: string | null
}

export interface CategoryRule {
  bundleId: string
  /** Lowercase substring of the window title; only for watched apps. */
  titleContains?: string
  /** A bare host: matches it and its subdomains (`x.com` matches `mobile.x.com`). Only for watched browsers. */
  domain?: string
  category: AppCategory
}

export interface QuietHours {
  start: string
  end: string
}

export interface ActivityConfig {
  /** First match wins; user rules come before the defaults. */
  rules: readonly CategoryRule[]
  quietHours: QuietHours | null
}

export interface ClassifierState {
  state: ActivityState
  since: number
  /** The last 10 minutes of samples (at most 300 at 2 s). */
  history: Sample[]
  /** A state seen once, waiting for a second sample before it takes over (hysteresis). */
  pending: ActivityState | null
}

export const HISTORY_MS = 10 * 60_000
export const MAX_HISTORY = 300
/** A sample older than this means "unknown". Above the sensor's slowest idle interval (15 s, docs/23-energy.md). */
export const STALE_MS = 20_000

export const EMPTY_CLASSIFIER: ClassifierState = { state: 'unknown', since: 0, history: [], pending: null }

export const BROWSERS: readonly string[] = ['com.google.Chrome', 'com.apple.Safari', 'company.thebrowser.Browser', 'org.mozilla.firefox', 'com.microsoft.edgemac', 'com.brave.Browser']

/** Apps whose front window title the sensor reads (matched here, never stored). */
export const WATCHED_APPS: readonly string[] = [...BROWSERS, 'com.apple.mail', 'com.apple.iCal']

const each = (ids: readonly string[], category: AppCategory, titleContains?: string): CategoryRule[] => ids.map((bundleId) => (titleContains ? { bundleId, titleContains, category } : { bundleId, category }))
const byDomain = (domain: string, category: AppCategory): CategoryRule[] => BROWSERS.map((bundleId) => ({ bundleId, domain, category }))

/**
 * Default categories. Bundle ids checked on the demo Mac with mdls (Codex's desktop app
 * and some browsers weren't installed there). Domain rules come first, then title rules, so a
 * browser on YouTube is distracting even though browsers have no app-wide category. The title
 * rules stay for helpers that send no domain, and for YouTube Shorts, which only the title shows.
 */
export const DEFAULT_RULES: readonly CategoryRule[] = [
  ...FEED_DOMAINS.flatMap((d) => byDomain(d, 'distracting')),
  ...['youtube', 'reddit', 'instagram', 'tiktok', '/ x', 'twitter'].flatMap((t) => each(BROWSERS, 'distracting', t)),
  ...['gmail', 'outlook'].flatMap((t) => each(BROWSERS, 'comms', t)),
  ...each(BROWSERS, 'work', 'google calendar'),
  ...['meet.google.com', 'meet -'].flatMap((t) => each(BROWSERS, 'meeting', t)),
  ...each(['com.microsoft.VSCode', 'com.todesktop.230313mzl4w4u92', 'dev.kiro.desktop', 'com.apple.dt.Xcode', 'com.figma.Desktop', 'com.apple.iWork.Pages', 'com.apple.iWork.Numbers', 'com.apple.iWork.Keynote'], 'work'),
  ...each(['com.mitchellh.ghostty', 'com.googlecode.iterm2', 'com.apple.Terminal', 'com.anthropic.claudefordesktop', 'com.openai.codex'], 'agent'),
  ...each(['com.tinyspeck.slackmacgap', 'com.apple.mail', 'com.apple.MobileSMS'], 'comms'),
  ...each(['us.zoom.xos', 'com.microsoft.teams2', 'com.apple.FaceTime'], 'meeting'),
]

export function categorize(sample: Pick<Sample, 'app' | 'title'> & { domain?: string | null }, rules: readonly CategoryRule[]): AppCategory {
  if (!sample.app) return 'other'
  const title = sample.title?.toLowerCase() ?? null
  const domain = sample.domain ?? null
  for (const r of rules) {
    if (r.bundleId !== sample.app.bundleId) continue
    if (r.domain !== undefined && (domain === null || !domainMatches(domain, r.domain))) continue
    if (r.titleContains === undefined) return r.category
    if (title !== null && title.includes(r.titleContains)) return r.category
  }
  return 'other'
}

/** "22:00" to minutes after midnight, or null. */
export function hhmm(s: string): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(s)
  return m ? Number(m[1]) * 60 + Number(m[2]) : null
}

/** Inside quiet hours, which may wrap past midnight (22:00 to 08:00). */
export function inQuietHours(localMinutes: number, q: QuietHours | null): boolean {
  if (!q) return false
  const a = hhmm(q.start)
  const b = hhmm(q.end)
  if (a === null || b === null || a === b) return false
  return a < b ? localMinutes >= a && localMinutes < b : localMinutes >= a || localMinutes < b
}

/** Samples within `ms` before `at`, if the history actually covers that long. */
function window(history: readonly Sample[], at: number, ms: number): Sample[] | null {
  const first = history[0]
  // Allow one missed sample at the edge.
  if (!first || first.at > at - ms + 4_000) return null
  return history.filter((s) => s.at >= at - ms)
}

function candidate(history: readonly Sample[], s: Sample, cfg: ActivityConfig, localMinutes: number): ActivityState {
  const cat = categorize(s, cfg.rules)
  // Watching a video or sitting in a call needs no keyboard or mouse, so that isn't "away".
  if (s.locked || (s.idleS >= 300 && cat !== 'distracting' && cat !== 'meeting')) return 'away'
  if (((s.mic === true || s.camera === true) && (s.eventNow === true || cat === 'meeting')) || (s.mic === true && s.camera === true)) return 'meeting'
  // Distracting now, and for most of the last 3 minutes. "Most" rather than "every" so a
  // tab's title briefly losing the keyword, or a quick glance elsewhere, doesn't reset it.
  const last3 = window(history, s.at, 3 * 60_000)
  if (categorize(s, cfg.rules) === 'distracting' && last3 && last3.length > 0 && last3.filter((x) => categorize(x, cfg.rules) === 'distracting').length >= 0.7 * last3.length) return 'distracted'
  if (s.agentsWorking > 0 && s.keyIdleS >= 30) return 'waiting_on_agent'
  const last10 = window(history, s.at, HISTORY_MS)
  if (last10 && last10.length > 0) {
    const work = last10.filter((x) => {
      const c = categorize(x, cfg.rules)
      return c === 'work' || c === 'agent'
    }).length
    // Hands on the Mac: any key, click or scroll in the last minute. Working with an agent means
    // typing a prompt and then reading, so keys alone missed it (D73).
    const typing = last10.filter((x) => Math.min(x.keyIdleS, x.idleS) < 60).length
    // A look at a browser tab (docs, a ticket) doesn't end focus: 70% in work apps is enough.
    if (work >= 0.7 * last10.length && typing >= 0.6 * last10.length) return 'focused'
  }
  if (s.idleS >= 60) return 'idle'
  if (inQuietHours(localMinutes, cfg.quietHours)) return 'winding_down'
  return 'active'
}

const IMMEDIATE: ReadonlySet<ActivityState> = new Set(['away', 'unknown', 'meeting'])

/**
 * The next classifier state. `sample` null means no fresh sample (the sensor is stale or
 * gone): the state is `unknown` at once (fail closed, PNFR-7). Other states replace the
 * current one only after two samples in a row, except away and meeting.
 */
export function classify(prev: ClassifierState, sample: Sample | null, cfg: ActivityConfig, localMinutes: number): ClassifierState {
  if (!sample) return prev.state === 'unknown' ? { ...prev, pending: null } : { ...prev, state: 'unknown', since: prev.history.at(-1)?.at ?? prev.since, pending: null }
  const history = [...prev.history.filter((x) => x.at >= sample.at - HISTORY_MS && x.at < sample.at), sample].slice(-MAX_HISTORY)
  const next = candidate(history, sample, cfg, localMinutes)
  if (next === prev.state) return { state: prev.state, since: prev.since, history, pending: null }
  if (IMMEDIATE.has(next) || prev.pending === next) return { state: next, since: sample.at, history, pending: null }
  return { state: prev.state, since: prev.since, history, pending: next }
}

// ---- sensor lines (untrusted: a child process's stdout) ----------------------------

export interface SensorSample {
  at: number
  app: { name: string; bundleId: string; pid: number } | null
  title: string | null
  fullScreen: boolean
  keyIdleS: number
  lidClosed: boolean | null
  accessibility: boolean
  /** Phase D. null: unknown. */
  mic: boolean | null
  camera: boolean | null
  /** Timed calendar events under way or in the next 30 minutes; null when the calendar is off. */
  events: CalendarEvent[] | null
  /** How many times anything was copied (a counter, never the clipboard). null: unknown. */
  copies: number | null
  /** The front window is a dialog, alert or sheet (structure only, never its text). null: unknown. */
  dialog: boolean | null
  /** Set only on the sample right after a copy that looked like a tracking number, date, address or error line, and only when clipboard nudges are on. */
  clip: Clip | null
  /** Seconds since the last scroll. null: not allowed yet (pact v2), unknown, or an older helper. */
  scrollIdleS?: number | null
  /** Bare lowercase host of a watched browser's front tab. null: not a browser, not allowed, unknown. */
  domain?: string | null
  /**
   * Dock badges for the messaging apps main named (D83): Dock name to the badge's text ("12", "99+").
   * Only those names, only the badge. null: not allowed, none open, or an older helper.
   */
  dock?: Readonly<Record<string, string>> | null
}

export interface CalendarEvent {
  startAt: number
  endAt: number
  hasVideoLink: boolean
  /** https only. */
  link: string | null
}

export type SensorLine = { type: 'hello'; v: number } | ({ type: 'sample' } & SensorSample)

export const MAX_SENSOR_LINE = 4096
export const MAX_TITLE = 256
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/

/** One line from `ghost_hands --sense`, checked field by field. Anything else is rejected whole. */
export function parseSensorLine(line: string): ParseResult<SensorLine> {
  if (line.length > MAX_SENSOR_LINE) return { ok: false, error: 'line too long' }
  let v: unknown
  try {
    v = JSON.parse(line)
  } catch {
    return { ok: false, error: 'not JSON' }
  }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return { ok: false, error: 'not an object' }
  const o = v as Record<string, unknown>
  if (o.type === 'hello') return typeof o.v === 'number' && o.v === 1 ? { ok: true, value: { type: 'hello', v: 1 } } : { ok: false, error: 'unknown version' }
  if (o.type !== 'sample' || o.v !== 1) return { ok: false, error: 'unknown message' }
  const num = (x: unknown, min: number, max: number) => typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max
  if (!num(o.at, 0, 1e14) || typeof o.fullScreen !== 'boolean' || !num(o.keyIdleS, 0, 86_400)) return { ok: false, error: 'bad sample fields' }
  if (!(o.lidClosed === null || typeof o.lidClosed === 'boolean')) return { ok: false, error: 'bad lidClosed' }
  let app: SensorSample['app'] = null
  if (o.app !== null) {
    const a = o.app as Record<string, unknown> | undefined
    if (!a || typeof a !== 'object' || typeof a.name !== 'string' || typeof a.bundleId !== 'string' || a.name.length > 256 || a.bundleId.length > 256 || !num(a.pid, 0, 2 ** 31)) return { ok: false, error: 'bad app' }
    app = { name: a.name, bundleId: a.bundleId, pid: Math.floor(a.pid as number) }
  }
  let title: string | null = null
  if (o.title !== null && o.title !== undefined) {
    if (typeof o.title !== 'string' || o.title.length > MAX_TITLE || CONTROL.test(o.title)) return { ok: false, error: 'bad title' }
    title = o.title
  }
  const perms = o.permissions as Record<string, unknown> | undefined
  if (!perms || typeof perms !== 'object' || typeof perms.accessibility !== 'boolean') return { ok: false, error: 'bad permissions' }
  const flag = (x: unknown) => (x === undefined || x === null ? null : typeof x === 'boolean' ? x : undefined)
  const mic = flag(o.mic)
  const camera = flag(o.camera)
  if (mic === undefined || camera === undefined) return { ok: false, error: 'bad mic or camera' }
  let events: CalendarEvent[] | null = null
  if (o.events !== undefined && o.events !== null) {
    if (!Array.isArray(o.events) || o.events.length > 5) return { ok: false, error: 'bad events' }
    events = []
    for (const e of o.events as unknown[]) {
      const x = e as Record<string, unknown> | null
      if (!x || typeof x !== 'object' || !num(x.startAt, 0, 1e14) || !num(x.endAt, 0, 1e14) || typeof x.hasVideoLink !== 'boolean') return { ok: false, error: 'bad event' }
      const link = x.link === null ? null : typeof x.link === 'string' && x.link.startsWith('https://') && x.link.length <= 300 && !CONTROL.test(x.link) ? x.link : undefined
      if (link === undefined) return { ok: false, error: 'bad event link' }
      events.push({ startAt: x.startAt as number, endAt: x.endAt as number, hasVideoLink: x.hasVideoLink, link })
    }
  }
  // An older helper sends no count: unknown.
  const copies = o.copies === undefined || o.copies === null ? null : Number.isSafeInteger(o.copies) && (o.copies as number) >= 0 ? (o.copies as number) : undefined
  if (copies === undefined) return { ok: false, error: 'bad copies' }
  // An older helper sends no flag: unknown.
  const dialog = flag(o.dialog)
  if (dialog === undefined) return { ok: false, error: 'bad dialog' }
  const clip = parseClip(o.clip)
  if (clip === undefined) return { ok: false, error: 'bad clip' }
  // An older helper, or one not allowed to look yet, sends neither: unknown.
  const scrollIdleS = o.scrollIdleS === undefined || o.scrollIdleS === null ? null : num(o.scrollIdleS, 0, 86_400) ? (o.scrollIdleS as number) : undefined
  if (scrollIdleS === undefined) return { ok: false, error: 'bad scrollIdleS' }
  // Only a host already in its plain form: anything with a path, port, scheme or odd letters is refused.
  const domain = o.domain === undefined || o.domain === null ? null : typeof o.domain === 'string' && normaliseHost(o.domain) === o.domain ? o.domain : undefined
  if (domain === undefined) return { ok: false, error: 'bad domain' }
  // Only the messaging apps' Dock names, each with a short badge: anything else rejects the line.
  let dock: Record<string, string> | null = null
  if (o.dock !== undefined && o.dock !== null) {
    if (typeof o.dock !== 'object' || Array.isArray(o.dock)) return { ok: false, error: 'bad dock' }
    const entries = Object.entries(o.dock as Record<string, unknown>)
    if (entries.length > 12 || entries.some(([k, b]) => !UNREAD_DOCK_NAMES.includes(k) || typeof b !== 'string' || b.length > 8 || CONTROL.test(b))) return { ok: false, error: 'bad dock' }
    dock = Object.fromEntries(entries) as Record<string, string>
  }
  return { ok: true, value: { type: 'sample', at: o.at as number, app, title, fullScreen: o.fullScreen, keyIdleS: o.keyIdleS as number, lidClosed: o.lidClosed as boolean | null, accessibility: perms.accessibility, mic, camera, events, copies, dialog, clip, scrollIdleS, domain, dock } }
}

/** Minutes after local midnight, and the local date and weekday, for a time. */
export function localClock(now: number): { minutes: number; date: string; day: Weekday; hhmm: string } {
  const d = new Date(now)
  const pad = (n: number) => String(n).padStart(2, '0')
  return {
    minutes: d.getHours() * 60 + d.getMinutes(),
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    day: WEEKDAYS[(d.getDay() + 6) % 7]!,
    hhmm: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  }
}

export type Weekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun'
export const WEEKDAYS: readonly Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
