/**
 * Usage limits, as each agent CLI reports them, and the mood they put a helper in.
 *
 * Sources (verified against kiro-cli 2.37, Claude Code 2.1.316, codex 0.161):
 * - Kiro CLI: the `/usage` slash command (`kiro-cli chat --no-interactive /usage`),
 *   "Credits (509.31 of 1000 covered in plan), 50.9%", monthly.
 * - Claude Code: `rate_limit_event` lines in `--output-format stream-json` during a turn
 *   (utilization per window, 0 to 1), and the `/usage` slash command in print mode
 *   between turns ("Current session: 12% used", "Current week (all models): 59% used").
 * - Codex: the app-server's `account/rateLimits/read` (usedPercent per window).
 *
 * Moods are driven by real numbers and real idle time (tenet 1): nothing here is random.
 * Usage never affects what a helper may do; the policy engine doesn't read it.
 */

import type { BackendId } from './backend-id'

export interface UsageWindow {
  /** Stable per CLI: 'credits', 'five_hour', 'seven_day', 'primary', ... */
  id: string
  /** In the user's words: "5-hour limit", "Weekly limit", "Monthly credits". */
  label: string
  /** How long the window is, in minutes, if known: 300 for Claude's session. */
  minutes: number | null
  /** 0 to 100. */
  usedPercent: number
  /** When it resets, in ms, if the CLI says. */
  resetsAt: number | null
  /** The reset as the CLI wrote it ("Nov 2 at 11pm"), kept when it couldn't be read as a time. */
  resetsText: string | null
}

export interface UsageReport {
  agent: BackendId
  windows: UsageWindow[]
  /** The CLI says the limit is reached right now. */
  limited: boolean
  /** Plan name, if the CLI says ("KIRO STUDENT", "free"). */
  plan: string | null
  fetchedAt: number
  /** Why the last check failed, if it did; the windows are then from an earlier check. */
  error: string | null
}

export type Energy = 'energetic' | 'ok' | 'exhausted'
export type Mood = Energy | 'bored' | 'sleeping'

/** Below this share used, a helper is energetic. */
export const ENERGETIC_BELOW = 50
/** At or above this share used, the limit is about to be reached: exhausted. */
export const EXHAUSTED_FROM = 85
/** Idle this long, a helper gets bored; this long, it falls asleep. Any click, hover or work wakes it. */
export const BORED_AFTER_MS = 90_000
export const SLEEP_AFTER_MS = 30 * 60_000

const clampPercent = (n: number) => Math.min(100, Math.max(0, Math.round(n * 10) / 10))
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 80) : null)

/** The share of a window used now: a window whose reset time has passed is fresh. */
export function liveUse(w: UsageWindow, now: number): number {
  return w.resetsAt !== null && w.resetsAt <= now ? 0 : w.usedPercent
}

/**
 * The limit a helper's battery and mood follow: the shortest window (Claude's 5-hour
 * limit over its weekly one), because it's the one that fills and empties within a day.
 * A longer window that is about to run out (EXHAUSTED_FROM or more) wins instead, since
 * that's the one that will actually stop the helper.
 */
export function shownWindow(report: UsageReport | null | undefined, now: number): UsageWindow | null {
  if (!report || report.windows.length === 0) return null
  const tightest = report.windows.reduce((a, b) => (liveUse(b, now) > liveUse(a, now) ? b : a))
  if (report.limited || liveUse(tightest, now) >= EXHAUSTED_FROM) return tightest
  const len = (w: UsageWindow) => w.minutes ?? Number.POSITIVE_INFINITY
  return report.windows.reduce((a, b) => (len(b) < len(a) || (len(b) === len(a) && liveUse(b, now) > liveUse(a, now)) ? b : a))
}

/**
 * The share of the shown window used now, 0 to 100, or null when the CLI reports no
 * limits (an API key, an unlimited plan) or hasn't been asked. A reached limit is 100.
 */
export function usedNow(report: UsageReport | null | undefined, now: number): number | null {
  if (!report) return null
  if (report.limited) return 100
  const w = shownWindow(report, now)
  return w ? liveUse(w, now) : null
}

export function energyFor(used: number | null): Energy | null {
  if (used === null || !Number.isFinite(used)) return null
  if (used >= EXHAUSTED_FROM) return 'exhausted'
  if (used >= ENERGETIC_BELOW) return 'ok'
  return 'energetic'
}

/**
 * How a helper looks. Working, asking or just finished: its energy (how much of the
 * limit is left). Idle: its energy for a moment, then bored, then asleep after 30
 * minutes. Any hover, click or work starts the clock over.
 */
export function moodFor(status: string, idleSince: number | null, now: number, energy: Energy | null): Mood {
  if (status === 'idle' && idleSince !== null) {
    const idle = Math.max(0, now - idleSince)
    if (idle >= SLEEP_AFTER_MS) return 'sleeping'
    if (idle >= BORED_AFTER_MS) return 'bored'
  }
  return energy ?? 'ok'
}

// ---- parsers (untrusted CLI output; never throw) -----------------------------------

/** Kiro CLI `/usage`, as plain text or as its stream-json lines. */
export function parseKiroUsage(raw: string, now: number): Omit<UsageReport, 'agent' | 'fetchedAt' | 'error'> | null {
  let body = raw
  // stream-json: the reply text is in runFinished.finalText (or the message chunks).
  if (raw.trimStart().startsWith('{')) {
    const parts: string[] = []
    for (const line of raw.split('\n')) {
      try {
        const ev = JSON.parse(line) as { type?: unknown; data?: Record<string, unknown> }
        const d = ev.data ?? {}
        if (ev.type === 'runFinished' && typeof d.finalText === 'string') {
          parts.length = 0
          parts.push(d.finalText)
          break
        }
        const upd = (d.update ?? {}) as { sessionUpdate?: unknown; content?: { text?: unknown } }
        if (upd.sessionUpdate === 'agent_message_chunk' && typeof upd.content?.text === 'string') parts.push(upd.content.text)
      } catch {
        // not a JSON line
      }
    }
    body = parts.join('')
  }
  const credits = /Credits \(([\d.,]+) of ([\d.,]+)[^)]*\),\s*([\d.]+)%/i.exec(body)
  if (!credits) return null
  const used = Number(credits[1]!.replace(/,/g, ''))
  const total = Number(credits[2]!.replace(/,/g, ''))
  const pct = Number(credits[3])
  const percent = Number.isFinite(pct) ? pct : total > 0 ? (used / total) * 100 : NaN
  if (!Number.isFinite(percent)) return null
  const reset = /resets on (\d{4})-(\d{2})-(\d{2})/i.exec(body)
  const resetsAt = reset ? new Date(Number(reset[1]), Number(reset[2]) - 1, Number(reset[3])).getTime() : null
  const plan = /\|\s*([A-Z][A-Z0-9 ]{1,40}?)\s*$/m.exec(body.split('\n')[0] ?? '')
  return {
    windows: [{ id: 'credits', label: 'Monthly credits', minutes: 30 * 24 * 60, usedPercent: clampPercent(percent), resetsAt: resetsAt && resetsAt > now - 400 * 86_400_000 ? resetsAt : null, resetsText: null }],
    limited: percent >= 100,
    plan: plan ? plan[1]!.trim() : null,
  }
}

const CLAUDE_WINDOWS: Record<string, string> = { five_hour: '5-hour limit', seven_day: 'Weekly limit', seven_day_opus: 'Weekly Opus limit', seven_day_sonnet: 'Weekly Sonnet limit' }

/** Window lengths by id, for Claude Code's windows and for reports saved before lengths were kept. */
export function windowMinutes(id: string): number | null {
  if (id === 'five_hour') return 300
  if (id.startsWith('seven_day')) return 7 * 24 * 60
  if (id === 'credits') return 30 * 24 * 60
  return null
}

/** Claude Code's `rate_limit_event` from a stream-json turn. */
export function parseClaudeRateLimit(ev: unknown): Omit<UsageReport, 'agent' | 'fetchedAt' | 'error'> | null {
  if (!ev || typeof ev !== 'object') return null
  const info = (ev as { type?: unknown; rate_limit_info?: unknown }).rate_limit_info
  if ((ev as { type?: unknown }).type !== 'rate_limit_event' || !info || typeof info !== 'object') return null
  const i = info as Record<string, unknown>
  const windows: UsageWindow[] = []
  const unified = i.unifiedWindows && typeof i.unifiedWindows === 'object' ? (i.unifiedWindows as Record<string, unknown>) : {}
  let limited = i.status === 'rejected'
  for (const [id, w] of Object.entries(unified).slice(0, 8)) {
    if (!w || typeof w !== 'object' || !/^[a-z0-9_]{1,40}$/.test(id)) continue
    const u = num((w as Record<string, unknown>).utilization)
    if (u === null) continue
    const at = num((w as Record<string, unknown>).resetsAt)
    if ((w as Record<string, unknown>).status === 'rejected') limited = true
    windows.push({ id, label: CLAUDE_WINDOWS[id] ?? id.replace(/_/g, ' '), minutes: windowMinutes(id), usedPercent: clampPercent(u * 100), resetsAt: at !== null ? at * 1000 : null, resetsText: null })
  }
  // Older events say only the status of one window.
  if (windows.length === 0 && typeof i.rateLimitType === 'string' && /^[a-z0-9_]{1,40}$/.test(i.rateLimitType)) {
    const at = num(i.resetsAt)
    const approx = i.status === 'rejected' ? 100 : i.status === 'allowed_warning' ? 90 : null
    if (approx !== null) windows.push({ id: i.rateLimitType, label: CLAUDE_WINDOWS[i.rateLimitType] ?? 'Limit', minutes: windowMinutes(i.rateLimitType), usedPercent: approx, resetsAt: at !== null ? at * 1000 : null, resetsText: null })
  }
  if (windows.length === 0 && !limited) return null
  return { windows, limited, plan: null }
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/** Wall-clock time in an IANA zone to ms. Unknown zones fall back to this Mac's zone. */
function zonedTime(y: number, mo: number, d: number, h: number, mi: number, zone: string | null): number {
  const local = new Date(y, mo, d, h, mi).getTime()
  if (!zone) return local
  try {
    const fmt = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })
    const offsetAt = (t: number) => {
      const p = Object.fromEntries(fmt.formatToParts(t).map((x) => [x.type, x.value]))
      return Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour) % 24, Number(p.minute)) - t
    }
    const guess = Date.UTC(y, mo, d, h, mi)
    // Twice, so a guess on the other side of a daylight-saving change settles.
    const first = guess - offsetAt(guess)
    return guess - offsetAt(first)
  } catch {
    return local
  }
}

/**
 * A reset as Claude Code writes it, to ms: "Nov 1 at 7:39pm (America/Vancouver)",
 * "Nov 2 at 11pm", "7:39pm". The year is the one that puts it nearest after `now`.
 * null when it can't be read.
 */
export function parseResetText(raw: string | null, now: number): number | null {
  if (!raw) return null
  const m = /^(?:([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(?:at\s+)?)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\s*(?:\(([A-Za-z0-9_+\-/]{1,40})\))?\s*$/i.exec(raw.trim())
  if (!m) return null
  let hour = Number(m[3]) % 12
  if (m[5]!.toLowerCase() === 'pm') hour += 12
  const minute = m[4] ? Number(m[4]) : 0
  if (minute > 59) return null
  const zone = m[6] ?? null
  const today = new Date(now)
  if (m[1]) {
    const month = MONTHS.indexOf(m[1].toLowerCase())
    const day = Number(m[2])
    if (month < 0 || day < 1 || day > 31) return null
    for (const y of [today.getFullYear(), today.getFullYear() + 1]) {
      const t = zonedTime(y, month, day, hour, minute, zone)
      if (t > now - 86_400_000) return t
    }
    return null
  }
  // A time only: today, or tomorrow if that has passed.
  const t = zonedTime(today.getFullYear(), today.getMonth(), today.getDate(), hour, minute, zone)
  return t > now ? t : zonedTime(today.getFullYear(), today.getMonth(), today.getDate() + 1, hour, minute, zone)
}

/** Claude Code's `/usage` text (print mode). "Current session: 12% used · resets …". */
export function parseClaudeUsageText(raw: string, now: number = Date.now()): Omit<UsageReport, 'agent' | 'fetchedAt' | 'error'> | null {
  let body = raw
  try {
    const j = JSON.parse(raw) as { result?: unknown }
    if (typeof j.result === 'string') body = j.result
  } catch {
    // plain text
  }
  const windows: UsageWindow[] = []
  for (const m of body.matchAll(/^\s*Current ([^:\n]{1,60}):\s*(\d{1,3}(?:\.\d+)?)%\s*used(?:\s*·\s*resets\s+([^\n]{1,80}))?/gim)) {
    const what = m[1]!.trim().toLowerCase()
    const id = what === 'session' ? 'five_hour' : /^week \(all models\)$|^week$/.test(what) ? 'seven_day' : /opus/.test(what) ? 'seven_day_opus' : /sonnet/.test(what) ? 'seven_day_sonnet' : what.replace(/[^a-z0-9]+/g, '_').slice(0, 40)
    if (windows.some((w) => w.id === id)) continue
    const resetsAt = parseResetText(text(m[3]), now)
    // Shown as written only if it couldn't be read as a time (the zone is dropped).
    const resetsText = resetsAt === null ? (text(m[3])?.replace(/\s*\([^)]*\)\s*$/, '') ?? null) : null
    windows.push({ id, label: CLAUDE_WINDOWS[id] ?? `${m[1]!.trim()} limit`, minutes: windowMinutes(id), usedPercent: clampPercent(Number(m[2])), resetsAt, resetsText })
  }
  if (windows.length === 0) return null
  return { windows, limited: windows.some((w) => w.usedPercent >= 100), plan: null }
}

function codexLabel(mins: number | null): string {
  if (mins === null) return 'Usage limit'
  if (mins < 24 * 60) return `${Math.max(1, Math.round(mins / 60))}-hour limit`
  if (mins <= 36 * 60) return 'Daily limit'
  if (mins <= 8 * 24 * 60) return 'Weekly limit'
  return 'Monthly limit'
}

/** Codex app-server `account/rateLimits/read` result (or an `account/rateLimits/updated` snapshot). */
export function parseCodexRateLimits(v: unknown): Omit<UsageReport, 'agent' | 'fetchedAt' | 'error'> | null {
  if (!v || typeof v !== 'object') return null
  const top = v as Record<string, unknown>
  const snap = (top.rateLimits && typeof top.rateLimits === 'object' ? top.rateLimits : top) as Record<string, unknown>
  const windows: UsageWindow[] = []
  for (const id of ['primary', 'secondary'] as const) {
    const w = snap[id]
    if (!w || typeof w !== 'object') continue
    const r = w as Record<string, unknown>
    const used = num(r.usedPercent)
    if (used === null) continue
    const at = num(r.resetsAt)
    const mins = num(r.windowDurationMins)
    windows.push({ id, label: codexLabel(mins), minutes: mins !== null && mins > 0 ? mins : null, usedPercent: clampPercent(used), resetsAt: at !== null ? at * 1000 : null, resetsText: null })
  }
  const limited = (typeof snap.rateLimitReachedType === 'string' && snap.rateLimitReachedType.length > 0) || top.ordinaryUsageAllowed === false
  if (windows.length === 0 && !limited) return null
  return { windows, limited, plan: text(snap.planType) }
}

/** Newer numbers for some windows (from a turn) folded into a report from a check. */
export function mergeWindows(base: UsageReport | null, agent: BackendId, update: Omit<UsageReport, 'agent' | 'fetchedAt' | 'error'>, now: number): UsageReport {
  const keep = (base?.windows ?? []).filter((w) => !update.windows.some((u) => u.id === w.id))
  return { agent, windows: [...update.windows, ...keep].slice(0, 8), limited: update.limited, plan: update.plan ?? base?.plan ?? null, fetchedAt: now, error: null }
}

/** "at 7:39 PM", "tomorrow at 2 AM", "Sat, Nov 2 at 11 PM", "on Dec 1": when a window is full again. */
export function whenFull(w: UsageWindow, now: number, locale?: string): string | null {
  if (w.resetsAt === null) return w.resetsText ? `on ${w.resetsText}` : null
  if (w.resetsAt <= now) return 'now'
  const at = new Date(w.resetsAt)
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const days = Math.round((day(at) - day(new Date(now))) / 86_400_000)
  const time = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }).format(at).replace(':00', '')
  if (days === 0) return `at ${time}`
  if (days === 1) return `tomorrow at ${time}`
  // A month-long window resets at midnight: the date is enough.
  if ((w.minutes ?? 0) >= 20 * 24 * 60) return `on ${new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' }).format(at)}`
  return `${new Intl.DateTimeFormat(locale, { weekday: 'short', month: 'short', day: 'numeric' }).format(at)} at ${time}`
}

/** Below this much left, the battery says what happens next. */
export const LOW_LEFT_PERCENT = 25
/** How many recent tasks the average cost is taken over, and how few make it worth saying. */
export const SPEND_KEEP = 5
export const SPEND_MIN = 2

/**
 * What one task cost, in points of the limit, from how much was used before and after a few
 * tasks. null when it can't be told: nothing ended, a number is missing, or the limit reset
 * or didn't move (the report rounds, so a tiny task shows no change).
 */
export function spendPerTask(before: number | null, after: number | null, tasks: number): number | null {
  if (before === null || after === null || tasks < 1) return null
  const delta = after - before
  return delta > 0 ? delta / tasks : null
}

/** How many more tasks fit in what is left, by the average of the last few. null: not enough history to say. */
export function tasksLeft(history: readonly number[], leftPercent: number): number | null {
  const recent = history.filter((n) => Number.isFinite(n) && n > 0).slice(-SPEND_KEEP)
  if (recent.length < SPEND_MIN) return null
  const mean = recent.reduce((a, b) => a + b, 0) / recent.length
  return Math.max(0, Math.floor(Math.max(0, leftPercent) / mean))
}

/**
 * "About 2 tasks left, full again at 6 pm" once the limit is low; null while it is not. The task
 * count is left out without enough history, and the time without a reset time from the CLI.
 */
export function lowBatteryText(w: UsageWindow, now: number, history: readonly number[], locale?: string): string | null {
  const used = liveUse(w, now)
  const left = Math.max(0, 100 - used)
  if (left >= LOW_LEFT_PERCENT) return null
  const n = tasksLeft(history, left)
  const when = used > 0 ? whenFull(w, now, locale) : null
  const count = n === null ? null : n === 0 ? 'Less than a task left' : `About ${n} task${n === 1 ? '' : 's'} left`
  const refill = when && when !== 'now' ? `full again ${when}` : null
  if (count && refill) return `${count}, ${refill}`
  if (count) return count
  if (refill) return `Running low, ${refill}`
  return 'Running low'
}

/** "88% of the 5-hour limit left", for the battery. */
export function leftOf(w: UsageWindow, now: number): string {
  return `${Math.max(0, Math.round(100 - liveUse(w, now)))}% of the ${w.label.charAt(0).toLowerCase()}${w.label.slice(1)} left`
}

/** "88% of the 5-hour limit left. Back to 100% at 7:39 PM." */
export function describeUse(w: UsageWindow, now: number, locale?: string): string {
  const when = whenFull(w, now, locale)
  return `${leftOf(w, now)}.${when && liveUse(w, now) > 0 ? ` Back to 100% ${when}.` : ''}`
}

export const MOOD_LABELS: Record<Mood, string> = {
  energetic: 'Full of energy',
  ok: 'Doing OK',
  exhausted: 'Exhausted',
  bored: 'Bored',
  sleeping: 'Napping',
}

/** A limit's label as the CLI wrote it ("week (Fable) limit"), with a capital first letter. */
export function capitalizeLabel(label: string): string {
  return label.replace(/^\s*(\S)/u, (_, c: string) => c.toUpperCase())
}
