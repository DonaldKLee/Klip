/**
 * Proactive mode's settings, nudge budget and pause gate (docs/10-proactive-mode-lld.md,
 * section 6). Pure. The ledger is memory only and wiped with the rest of the proactive
 * context; the durable counters hold only today's count, and reactions live in
 * preference memory (prefs-memory.ts).
 */

import { BROWSERS, hhmm, inQuietHours, type ActivityState, type CategoryRule, type QuietHours } from './activity'
import { normaliseHost } from './domains'
import { FOCUS_DRIFT_ID, attentionOf, signalOf } from './builtin-recipes'
import { DEFAULT_GROUPS, groupAllows, groupOf, parseGroups, type GroupSwitches } from './groups'
import { dailyCap, isQuietDay, isResting, isWrongTime, type PrefsMemory } from './prefs-memory'
import { showsBubble, type Recipe, type SignalClass, type Trigger } from './recipes'

export interface ProactiveSettings {
  on: boolean
  helperId: string | null
  /** Nudges per local day, 0 to 10. */
  perDay: number
  quietHours: QuietHours | null
  pausedUntil: number | null
  pactAcceptedAt: number | null
  /** Which wording of the pact was accepted. A pact that now lists more needs accepting again. */
  pactVersion: number
  /** The user's own category rules (distracting apps and sites), before the defaults. */
  rules: CategoryRule[]
  /** Read calendar event times (phase D). Off until the user turns it on; macOS asks then. */
  calendar: boolean
  /** Which groups of tips may run (shared/groups.ts). A tip needs its group on as well as its own switch. */
  groups: GroupSwitches
  /** How much an idle ghost strolls (shared/ambient.ts). */
  wander: Wander
  /**
   * Helping hand: before a tapped offer like "Take over" starts, ask in the quick bar if there's anything
   * it should know. Off (the default): the task starts at once, and the agent asks a follow-up question
   * (D82) if it needs one. Replaces `skipDetails`, which was off by default and opened the box every time.
   */
  askDetails: boolean
  /**
   * Study mode (requirement 4.5 to 4.7): no nudge of any kind, and no proactive look at the
   * screen. On until this time, or until turned off (Number.MAX_SAFE_INTEGER). Null: off.
   */
  studyUntil: number | null
  /** A front window whose title holds one of these counts as study mode on, while it's in front. */
  studyTerms: string[]
}

/** Starter terms for study mode. Titles won't catch everything; the switch is the guarantee. */
export const DEFAULT_STUDY_TERMS: readonly string[] = ['quiz', 'exam', 'midterm', 'final', 'test']
const MAX_STUDY_TERMS = 20

/** Whether study mode holds now: the switch is on and not past its end, or the front title names a study term. */
export function studyActive(s: Pick<ProactiveSettings, 'studyUntil' | 'studyTerms'>, now: number, title: string | null): boolean {
  if (s.studyUntil !== null && s.studyUntil > now) return true
  if (!title) return false
  const t = title.toLowerCase()
  return s.studyTerms.some((term) => term.length > 0 && t.includes(term))
}

export const WANDER_LEVELS = ['off', 'occasionally', 'playful'] as const
export type Wander = (typeof WANDER_LEVELS)[number]

export const DEFAULT_PROACTIVE: ProactiveSettings = { on: false, helperId: null, perDay: 3, quietHours: { start: '22:00', end: '08:00' }, pausedUntil: null, pactAcceptedAt: null, pactVersion: 0, rules: [], calendar: false, groups: DEFAULT_GROUPS, wander: 'occasionally', askDetails: false, studyUntil: null, studyTerms: [...DEFAULT_STUDY_TERMS] }

/**
 * The pact's wording. Raise it whenever the pact starts listing something new that proactive
 * mode notices or keeps, so nobody is watched for more than they agreed to. 2: how often
 * you copy. 3: how you react to nudges, kept past a lid close. 4: whether the window in front
 * is a dialog, and pausing in a form-like web page after typing,
 * and (only with the Clipboard group on) a copied tracking number, date, address or error line.
 * 5 (D76): the site's name in a browser tab and how long since the last scroll (`WEB_FACTS`).
 * 6 (D83): how many unread messages a messaging site's tab title or a messaging app's Dock icon shows (`UNREAD_FACTS`).
 */
export const PACT_VERSION = 6

/**
 * The oldest accepted pact that keeps proactive mode on after an update. An acceptance from 4 on
 * keeps working on the facts it named, and the facts added since stay off until the user accepts
 * the new pact; anything older turns proactive mode off until then.
 */
export const PACT_KEEPS_FROM = 4

/** The pact version that names `WEB_FACTS`. The sensor reads them only once this one is accepted. */
export const WEB_FACTS_VERSION = 5

/** The two facts pact 5 adds, in the pact's own words. Memory only, wiped like titles. */
export const WEB_FACTS: readonly string[] = ['The site’s name, like medium.com. Never the address or the page.', 'How long since you last scrolled.']
export const WEB_FACTS_KEPT = 'Kept in memory only, and forgotten with the rest.'

/** The pact version that names `UNREAD_FACTS`. Before it is accepted, no count is read from a title or the Dock. */
export const UNREAD_FACTS_VERSION = 6

/** What pact 6 adds, in the pact's own words. */
export const UNREAD_FACTS: readonly string[] = ['How many unread messages Gmail, Instagram, Messenger or LinkedIn shows in its tab, and the number on a messaging app’s Dock icon (Slack, Messages, Mail, Discord, WhatsApp, Teams). Only the number, never who wrote or what they said.']

/** The accepted pact names unread counts. */
export function unreadFactsAllowed(s: Pick<ProactiveSettings, 'pactAcceptedAt' | 'pactVersion'>): boolean {
  return s.pactAcceptedAt !== null && s.pactVersion >= UNREAD_FACTS_VERSION
}

/** The facts an update adds since the accepted version, and what they are for, for the "Now also" sheet. */
export function factsSince(version: number): Array<{ fact: string; forWhat: string }> {
  return [
    ...(version < WEB_FACTS_VERSION ? WEB_FACTS.map((fact) => ({ fact, forWhat: 'Doomscroll and TL;DR' })) : []),
    ...(version < UNREAD_FACTS_VERSION ? UNREAD_FACTS.map((fact) => ({ fact, forWhat: 'Catch up on messages' })) : []),
  ]
}

/** The accepted pact names the site's name and scroll timing. */
export function webFactsAllowed(s: Pick<ProactiveSettings, 'pactAcceptedAt' | 'pactVersion'>): boolean {
  return s.pactAcceptedAt !== null && s.pactVersion >= WEB_FACTS_VERSION
}

const CATEGORIES = ['work', 'comms', 'distracting', 'meeting', 'agent', 'other'] as const
const BUNDLE_RE = /^[A-Za-z0-9][A-Za-z0-9.-]{0,127}$/

/** Settings from storage or IPC: unknown or bad fields fall back to the defaults. */
export function parseProactiveSettings(v: unknown, base: ProactiveSettings = DEFAULT_PROACTIVE): ProactiveSettings {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const out = { ...base }
  if (typeof o.on === 'boolean') out.on = o.on
  if (o.helperId === null || (typeof o.helperId === 'string' && o.helperId.length <= 64)) out.helperId = o.helperId as string | null
  if (typeof o.perDay === 'number' && Number.isInteger(o.perDay) && o.perDay >= 0 && o.perDay <= 10) out.perDay = o.perDay
  if (o.quietHours === null) out.quietHours = null
  else if (o.quietHours && typeof o.quietHours === 'object') {
    const q = o.quietHours as Record<string, unknown>
    if (typeof q.start === 'string' && typeof q.end === 'string' && hhmm(q.start) !== null && hhmm(q.end) !== null) out.quietHours = { start: q.start, end: q.end }
  }
  if (o.pausedUntil === null || (typeof o.pausedUntil === 'number' && Number.isFinite(o.pausedUntil))) out.pausedUntil = o.pausedUntil as number | null
  if (typeof o.calendar === 'boolean') out.calendar = o.calendar
  if (o.groups && typeof o.groups === 'object') out.groups = parseGroups(o.groups, base.groups)
  if (typeof o.wander === 'string' && (WANDER_LEVELS as readonly string[]).includes(o.wander)) out.wander = o.wander as Wander
  // The old skipDetails switch is ignored: the box now opens only for someone who turns this on.
  if (typeof o.askDetails === 'boolean') out.askDetails = o.askDetails
  if (o.studyUntil === null || (typeof o.studyUntil === 'number' && Number.isFinite(o.studyUntil))) out.studyUntil = o.studyUntil as number | null
  if (Array.isArray(o.studyTerms) && o.studyTerms.length <= MAX_STUDY_TERMS && o.studyTerms.every((t) => typeof t === 'string' && t.trim().length >= 2 && t.length <= 32)) {
    out.studyTerms = [...new Set(o.studyTerms.map((t) => (t as string).trim().toLowerCase()))]
  }
  if (o.pactAcceptedAt === null || (typeof o.pactAcceptedAt === 'number' && Number.isFinite(o.pactAcceptedAt))) out.pactAcceptedAt = o.pactAcceptedAt as number | null
  if (typeof o.pactVersion === 'number' && Number.isInteger(o.pactVersion) && o.pactVersion >= 0) out.pactVersion = o.pactVersion
  if (Array.isArray(o.rules)) {
    out.rules = o.rules
      .slice(0, 50)
      .filter((r): r is Record<string, unknown> => Boolean(r) && typeof r === 'object')
      .flatMap((r) => {
        if (typeof r.bundleId !== 'string' || !BUNDLE_RE.test(r.bundleId) || !CATEGORIES.includes(r.category as (typeof CATEGORIES)[number])) return []
        const rule: CategoryRule = { bundleId: r.bundleId, category: r.category as CategoryRule['category'] }
        if (typeof r.titleContains === 'string') {
          const t = r.titleContains.trim().toLowerCase()
          if (t.length < 2 || t.length > 64) return []
          rule.titleContains = t
        }
        // A site of the user's own, like news.ycombinator.com: a bare host only, for browsers only.
        if (r.domain !== undefined) {
          const d = normaliseHost(r.domain)
          if (d === null || d !== String(r.domain).trim().toLowerCase().replace(/\.+$/, '') || !BROWSERS.includes(r.bundleId)) return []
          rule.domain = d
        }
        return [rule]
      })
  }
  return out
}

/** `later` is "Not now": a soft no. `dismissed` is "Less often". */
export type Outcome = 'shown' | 'tapped' | 'later' | 'dismissed' | 'ignored' | 'ran' | 'failed' | 'blocked'

/** In memory only. Wiped with the rest of the context. No titles, no content. */
export interface LedgerEntry {
  at: number
  recipeId: string
  trigger: Trigger['on']
  outcome: Outcome
  choice?: number
}

/** Today's count. It survives a wipe, so closing the lid never refills the budget. */
export interface DurableCounters {
  date: string
  shown: number
  /** Health tips shown today: their own budget, apart from `shown` (D74). Missing: none. */
  health?: number
}

export const EMPTY_COUNTERS: DurableCounters = { date: '', shown: 0, health: 0 }

/**
 * Health tips (a break) have their own small daily limit, so looking after yourself doesn't use
 * up the tips for your work. "How often" at 0 still means none at all.
 */
export const HEALTH_PER_DAY = 4

export function healthCap(perDay: number): number {
  return perDay <= 0 ? 0 : HEALTH_PER_DAY
}

/** Health tips shown today, if the counters belong to today. */
export function healthToday(c: DurableCounters, localDate: string): number {
  return c.date === localDate ? (c.health ?? 0) : 0
}

/** Whether a tip draws from the health budget instead of the user's own. */
export function usesHealthBudget(recipeId: string): boolean {
  return groupOf(recipeId) === 'health'
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export function parseCounters(v: unknown): DurableCounters {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const count = (x: unknown) => (typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= 1000 ? x : 0)
  return {
    date: typeof o.date === 'string' && DATE_RE.test(o.date) ? o.date : '',
    shown: count(o.shown),
    health: count(o.health),
  }
}

/** After a dismissal, and after the Mac wakes, guesses stay quiet for a while. */
export const DISMISS_GRACE_MS = 30 * 60_000
export const WAKE_GRACE_MS = 5 * 60_000

export interface NudgeContext {
  now: number
  localDate: string
  localMinutes: number
  state: ActivityState
  fullScreen: boolean
  /** Any helper holds the desktop lease. */
  desktopHeld: boolean
  /** The proactive helper has a task. */
  helperBusy: boolean
  bubbleShowing: boolean
  /** The mic or a camera is on. Either one alone is enough. */
  inCall: boolean
  /** Guesses stay quiet until this time, after the Mac wakes or unlocks. */
  graceUntil: number
  /** A focus session is running. */
  focusActive?: boolean
  /** The front window's title names a study term. */
  studyTitle?: boolean
  /** An agent is waiting on the user: a break or a welcome back gives way to it. */
  agentWaiting?: boolean
  /**
   * The event is the user's own Claude Code or Codex reporting `stop` or `waiting` (not a Klip helper).
   * The user asked to be told, so its facts skip the rules for guesses (agent-signal-reliability).
   */
  agentSignal?: boolean
}

/** An external agent's stop or waiting, for a routine that reports exactly that. */
export function isAgentFact(r: Recipe, ctx: Pick<NudgeContext, 'agentSignal'>): boolean {
  return ctx.agentSignal === true && r.when.on === 'agent' && signalOf(r) === 'fact'
}

/** Shown today, if the counters belong to today. */
export function shownToday(c: DurableCounters, localDate: string): number {
  return c.date === localDate ? c.shown : 0
}

/**
 * Whether a recipe may run now, most absolute check first. Recipes that show a bubble count
 * against the daily budget; ambient ones and silent ones (a mood, a timer, or an open or
 * Shortcut the user marked "without asking") don't, but still never run while off, paused,
 * away, stale, or busy.
 *
 * Verified facts may still arrive in quiet hours or after a dismissal. Guesses and comments
 * can't: that's what makes the two different.
 *
 * Full screen blocks everything but a routine about distracting sites, which the user has
 * to turn on: watching one full screen is exactly the moment it's for.
 */
export function allowNudge(r: Recipe, ledger: readonly LedgerEntry[], counters: DurableCounters, prefs: PrefsMemory, s: ProactiveSettings, ctx: NudgeContext): { ok: true } | { ok: false; why: string } {
  const attention = attentionOf(r)
  // A routine file is something the user wrote and scheduled: it isn't a tip, so the tip budget, the groups,
  // quiet-day and wrong-time learning don't apply. Everything about whether the Mac is free still does.
  const mine = r.origin === 'file'
  const loud = showsBubble(r) && attention !== 'silent'
  const bubble = loud && attention === 'bubble'
  // "My agent finished" is a fact the user subscribed to: it isn't a tip, so the budget, wrong-time
  // learning and the cooldown don't apply, and it needs no screen sample. Off, Pause, study, focus,
  // the Agents group, a retired routine, a meeting and a busy moment still do.
  const agentFact = isAgentFact(r, ctx)
  if (!s.on || s.helperId === null) return { ok: false, why: 'off' }
  if (s.pausedUntil !== null && s.pausedUntil > ctx.now) return { ok: false, why: 'paused' }
  // Study mode wins over everything after off and paused, ambient cues included (requirement 4.5).
  // The one exception: help with the coursework itself (D84), which is what study time is for.
  if (((s.studyUntil !== null && s.studyUntil > ctx.now) || ctx.studyTitle) && r.when.on !== 'assignment') return { ok: false, why: 'study' }
  // A focus session holds every bubble but its own; the drift comment exists only during one.
  if (r.id === FOCUS_DRIFT_ID ? !ctx.focusActive : ctx.focusActive && bubble && groupOf(r.id) !== 'focus') return { ok: false, why: ctx.focusActive ? 'focus_session' : 'no_session' }
  if (r.id !== FOCUS_DRIFT_ID && !mine && !groupAllows(r.id, s.groups)) return { ok: false, why: 'group_off' }
  if (isResting(prefs, r.id, ctx.localDate)) return { ok: false, why: 'snoozed' }
  if (ctx.state === 'meeting' || ctx.state === 'away') return { ok: false, why: ctx.state }
  if (ctx.state === 'unknown' && r.when.on !== 'time' && !agentFact) return { ok: false, why: 'unknown' }
  // A comment about the distraction itself may show over a full-screen feed or video: that is where it is (D76: the feed trigger too).
  const aboutDistraction = (ctx.state === 'distracted' && r.when.on === 'state' && r.when.state === 'distracted') || r.when.on === 'feed'
  // An agent that needs the user comes first: a break or a welcome back waits (D74).
  if (bubble && ctx.agentWaiting && (usesHealthBudget(r.id) || r.when.on === 'break_due' || r.when.on === 'returned')) return { ok: false, why: 'busy' }
  if ((ctx.fullScreen && !aboutDistraction) || ctx.desktopHeld || ctx.helperBusy || (loud && ctx.inCall) || (bubble && ctx.bubbleShowing)) return { ok: false, why: 'busy' }
  if (loud && !mine && signalOf(r) !== 'fact') {
    if (inQuietHours(ctx.localMinutes, s.quietHours)) return { ok: false, why: 'quiet_hours' }
    if (ctx.now < ctx.graceUntil) return { ok: false, why: 'grace' }
    if (isQuietDay(prefs, ctx.localDate)) return { ok: false, why: 'quiet_day' }
    if (ledger.some((e) => (e.outcome === 'later' || e.outcome === 'dismissed') && ctx.now - e.at < DISMISS_GRACE_MS)) return { ok: false, why: 'grace' }
  }
  if (agentFact) return { ok: true }
  if (loud && !mine && isWrongTime(prefs, r.id, ctx.localMinutes)) return { ok: false, why: 'wrong_time' }
  if (bubble && !mine && (usesHealthBudget(r.id) ? healthToday(counters, ctx.localDate) >= healthCap(s.perDay) : shownToday(counters, ctx.localDate) >= dailyCap(s.perDay, prefs))) return { ok: false, why: 'budget' }
  const last = [...ledger].reverse().find((e) => e.recipeId === r.id && (e.outcome === 'shown' || e.outcome === 'ran'))
  if (last && ctx.now - last.at < r.cooldownMin * 60_000) return { ok: false, why: 'cooldown' }
  return { ok: true }
}

/** A pause: no keys for this long, and no input of any kind for that long. */
export const PAUSE_KEY_S = 4
export const PAUSE_INPUT_S = 2
/** Nobody at the keyboard past this: a guess would land in an empty room, unless they're watching something. */
export const PAUSE_MAX_IDLE_S = 300
export const HOLD_MS = 120_000
/** An agent fact waits this long for a pause or a free moment before it is dropped (agent-signal-reliability). */
export const AGENT_HOLD_MS = 10 * 60_000

/** The rank a held nudge gives way to: a fact replaces a guess, never the reverse. */
export function signalRank(s: SignalClass): number {
  return s === 'fact' ? 2 : s === 'inference' ? 1 : 0
}

/**
 * Whether a bubble may appear now. It never appears mid-typing or mid-scroll, so it waits
 * for a pause, and a nudge that waited too long has missed its moment.
 */
export function pauseGate(heldAt: number, signal: SignalClass, s: { keyIdleS: number; idleS: number; now: number; watching: boolean }, holdMs: number = HOLD_MS): 'show' | 'hold' | 'drop' {
  if (s.now - heldAt >= holdMs) return 'drop'
  if (s.keyIdleS < PAUSE_KEY_S || s.idleS < PAUSE_INPUT_S) return 'hold'
  return signal !== 'fact' && !s.watching && s.idleS > PAUSE_MAX_IDLE_S ? 'hold' : 'show'
}

/** The ledger and counters after an outcome. */
export function recordOutcome(ledger: readonly LedgerEntry[], counters: DurableCounters, entry: LedgerEntry, localDate: string): { ledger: LedgerEntry[]; counters: DurableCounters } {
  const nextLedger = [...ledger, entry].slice(-500)
  if (entry.outcome !== 'shown') return { ledger: nextLedger, counters }
  const today = counters.date === localDate ? { date: localDate, shown: counters.shown, health: counters.health ?? 0 } : { date: localDate, shown: 0, health: 0 }
  return { ledger: nextLedger, counters: usesHealthBudget(entry.recipeId) ? { ...today, health: today.health + 1 } : { ...today, shown: today.shown + 1 } }
}

/**
 * "Tip 2 of 3 today", under a routine's bubble, so the daily budget is visible where it
 * matters. Timers and previews don't count against it, so they show nothing.
 */
export function tipCount(recipeId: string, shown: number, perDay: number): string | null {
  if (recipeId === 'timer' || recipeId === 'preview' || perDay <= 0 || shown <= 0) return null
  return `Tip ${Math.min(shown, perDay)} of ${perDay} today`
}
