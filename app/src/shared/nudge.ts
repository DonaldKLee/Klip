/**
 * Proactive mode's settings and nudge budget (docs/10-proactive-mode-lld.md, section 6).
 * Pure. The ledger is memory only and wiped with the rest of the proactive context; the
 * durable counters hold only today's count and per-recipe snoozes (HLD P12).
 */

import { hhmm, inQuietHours, type ActivityState, type CategoryRule, type QuietHours } from './activity'
import { showsBubble, type Recipe, type Trigger } from './recipes'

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
}

export const DEFAULT_PROACTIVE: ProactiveSettings = { on: false, helperId: null, perDay: 3, quietHours: { start: '22:00', end: '08:00' }, pausedUntil: null, pactAcceptedAt: null, pactVersion: 0, rules: [], calendar: false }

/**
 * The pact's wording. Raise it whenever the pact starts listing something new that proactive
 * mode notices, so nobody is watched for more than they agreed to. 2: how often you copy.
 */
export const PACT_VERSION = 2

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
        return [rule]
      })
  }
  return out
}

export type Outcome = 'shown' | 'tapped' | 'dismissed' | 'ignored' | 'ran' | 'failed' | 'blocked'

/** In memory only. Wiped with the rest of the context. No titles, no content. */
export interface LedgerEntry {
  at: number
  recipeId: string
  trigger: Trigger['on']
  outcome: Outcome
  choice?: number
}

/** The only proactive data that survives a wipe: today's count and per-recipe snoozes. */
export interface DurableCounters {
  date: string
  shown: number
  recipes: Record<string, { dismissStreak: 0 | 1; snoozedUntil: string | null }>
}

export const EMPTY_COUNTERS: DurableCounters = { date: '', shown: 0, recipes: {} }

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/

export function parseCounters(v: unknown): DurableCounters {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const recipes: DurableCounters['recipes'] = {}
  const raw = o.recipes && typeof o.recipes === 'object' ? (o.recipes as Record<string, unknown>) : {}
  for (const [id, r] of Object.entries(raw).slice(0, 200)) {
    if (!ID_RE.test(id) || !r || typeof r !== 'object') continue
    const x = r as Record<string, unknown>
    recipes[id] = { dismissStreak: x.dismissStreak === 1 ? 1 : 0, snoozedUntil: typeof x.snoozedUntil === 'string' && DATE_RE.test(x.snoozedUntil) ? x.snoozedUntil : null }
  }
  return {
    date: typeof o.date === 'string' && DATE_RE.test(o.date) ? o.date : '',
    shown: typeof o.shown === 'number' && Number.isInteger(o.shown) && o.shown >= 0 && o.shown <= 1000 ? o.shown : 0,
    recipes,
  }
}

/** "2026-11-01" plus n days. */
export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number)
  const t = new Date(Date.UTC(y!, m! - 1, d! + n))
  return t.toISOString().slice(0, 10)
}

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
}

export function isSnoozed(r: Pick<Recipe, 'id'>, c: DurableCounters, localDate: string): boolean {
  const until = c.recipes[r.id]?.snoozedUntil
  return Boolean(until && until >= localDate)
}

/** Shown today, if the counters belong to today. */
export function shownToday(c: DurableCounters, localDate: string): number {
  return c.date === localDate ? c.shown : 0
}

/**
 * Whether a recipe may run now. Recipes that show a bubble count against the daily budget;
 * silent ones (mood, timer, or open/shortcut the user marked "without asking") don't, but
 * still never run while off, paused, away, stale, or busy.
 *
 * Full screen normally blocks a nudge (don't interrupt a film, a game or a presentation),
 * with one exception: a `distracted` routine, since watching a distracting site full
 * screen is exactly the moment it's for. A fullscreen app that isn't distracting (a work
 * tool, a video call) still blocks.
 */
export function allowNudge(r: Recipe, ledger: readonly LedgerEntry[], counters: DurableCounters, s: ProactiveSettings, ctx: NudgeContext): { ok: true } | { ok: false; why: string } {
  const bubble = showsBubble(r)
  if (!s.on || s.helperId === null) return { ok: false, why: 'off' }
  if (s.pausedUntil !== null && s.pausedUntil > ctx.now) return { ok: false, why: 'paused' }
  if (ctx.state === 'meeting' || ctx.state === 'away') return { ok: false, why: ctx.state }
  if (ctx.state === 'unknown' && r.when.on !== 'time') return { ok: false, why: 'unknown' }
  const fullScreenBlocks = ctx.fullScreen && ctx.state !== 'distracted'
  if (fullScreenBlocks || ctx.desktopHeld || ctx.helperBusy || (bubble && ctx.bubbleShowing)) return { ok: false, why: 'busy' }
  if (bubble && inQuietHours(ctx.localMinutes, s.quietHours) && !(r.when.on === 'state' && r.when.state === 'winding_down')) return { ok: false, why: 'quiet_hours' }
  if (bubble && shownToday(counters, ctx.localDate) >= s.perDay) return { ok: false, why: 'budget' }
  const last = [...ledger].reverse().find((e) => e.recipeId === r.id && (e.outcome === 'shown' || e.outcome === 'ran'))
  if (last && ctx.now - last.at < r.cooldownMin * 60_000) return { ok: false, why: 'cooldown' }
  if (isSnoozed(r, counters, ctx.localDate)) return { ok: false, why: 'snoozed' }
  return { ok: true }
}

/** The ledger and counters after an outcome. Two dismissals in a row snooze the recipe for 7 days. */
export function recordOutcome(ledger: readonly LedgerEntry[], counters: DurableCounters, entry: LedgerEntry, localDate: string): { ledger: LedgerEntry[]; counters: DurableCounters } {
  const nextLedger = [...ledger, entry].slice(-500)
  let c: DurableCounters = { ...counters, recipes: { ...counters.recipes } }
  const rec = c.recipes[entry.recipeId] ?? { dismissStreak: 0, snoozedUntil: null }
  if (entry.outcome === 'shown') c = c.date === localDate ? { ...c, shown: c.shown + 1 } : { ...c, date: localDate, shown: 1 }
  else if (entry.outcome === 'dismissed') c.recipes[entry.recipeId] = rec.dismissStreak === 1 ? { dismissStreak: 0, snoozedUntil: addDays(localDate, 7) } : { ...rec, dismissStreak: 1 }
  else if (entry.outcome === 'tapped' || entry.outcome === 'ran') c.recipes[entry.recipeId] = { ...rec, dismissStreak: 0 }
  return { ledger: nextLedger, counters: c }
}

/**
 * "Tip 2 of 3 today", under a routine's bubble, so the daily budget is visible where it
 * matters. Timers and previews don't count against it, so they show nothing.
 */
export function tipCount(recipeId: string, shown: number, perDay: number): string | null {
  if (recipeId === 'timer' || recipeId === 'preview' || perDay <= 0 || shown <= 0) return null
  return `Tip ${Math.min(shown, perDay)} of ${perDay} today`
}
