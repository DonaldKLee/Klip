/**
 * Recipes ("Routines" in the UI): when a trigger fires and the conditions hold, do some
 * steps (docs/10-proactive-mode-lld.md, section 5). Recipes are data, checked here before
 * they are stored or run. The model can propose one; only the user's tick on the card can
 * make a recipe run without asking (`auto`), and nothing that costs tokens ever runs
 * without a tap.
 *
 * Meeting and calendar triggers and the event-link target (phase D) need the sensor's mic,
 * camera and calendar readings; calendar ones fire only if the user turned the calendar on.
 */

import { CLIP_KINDS, type ClipKind } from './clip'
import { ACTIVITY_STATES, BROWSERS, WEEKDAYS, hhmm, inQuietHours, type ActivityState, type Weekday } from './activity'

export const RECIPE_LIMITS = { name: 60, say: 140, choiceLabel: 32, prompt: 600, steps: 5, choices: 3, conditions: 4, minCooldownMin: 5, maxCooldownMin: 7 * 24 * 60 } as const

/** How many minute marks after a dialog trigger's own minute it is still tried. */
export const DIALOG_RETRY_MIN = 5

/** `bundleId: 'browser'` in a title trigger matches any known browser. */
export const ANY_BROWSER = 'browser'

/**
 * `bundleId: 'previous'` in an open-app step: the app that was in front before a welcome back,
 * or the last work app before a feed (Doomscroll). Filled in by main from the event; anywhere
 * else, or with no such app, the choice is dropped. Real bundle ids have dots.
 */
export const PREVIOUS_APP = 'previous'

/**
 * The fewest minutes between two offers for the wellbeing triggers, the same as the built-ins (D74),
 * so a routine of the user's own can't make them come more often. A break also comes once per stretch.
 */
export const MIN_COOLDOWN_OF: Readonly<Partial<Record<Trigger['on'], number>>> = { break_due: 10, returned: 60, feed: 60, reading: 30 }

export const KLIP_EVENTS = ['panel_clicks', 'hide_menu', 'stop_button'] as const
export type KlipEvent = (typeof KLIP_EVENTS)[number]
export type AgentName = 'claude' | 'codex' | 'helper' | 'any'

export type Trigger =
  | { on: 'state'; state: Exclude<ActivityState, 'unknown'>; forMin?: number; from?: ActivityState[] }
  | { on: 'app'; bundleId: string }
  | { on: 'title'; bundleId: string; contains: string }
  /** `afterMin`: only once an agent has been waiting this long (a `waiting` event). Without it, the trigger fires the moment the event arrives. */
  | { on: 'agent'; agent: AgentName; event: 'stop' | 'waiting'; afterMin?: number }
  | { on: 'time'; at: string; days: Weekday[] }
  | { on: 'calendar'; minutesBefore: number }
  | { on: 'meeting'; edge: 'start' | 'end' }
  /** Copying in one app and switching to another, again and again (shared/repetition.ts). */
  | { on: 'copyLoop' }
  /** A dialog, alert or sheet has been open in front for this many minutes (shared/offers.ts). */
  | { on: 'dialog'; forMin: number }
  /** Typed into a form-looking page, then stopped (shared/offers.ts). */
  | { on: 'form' }
  /** Something just copied looks like a tracking number, a date, an address or an error (shared/clip.ts). */
  | { on: 'clip'; kind: ClipKind }
  /** Klip's own windows opened or stopped the long way (shared/shortcut-tips.ts). */
  | { on: 'klip'; event: KlipEvent }
  /** This many minutes of continuous use with no 5-minute break (shared/wellbeing.ts). Once per stretch. */
  | { on: 'break_due'; afterMin: number }
  /** The first input after 5 to 30 minutes away from mostly focused work (shared/wellbeing.ts). */
  | { on: 'returned' }
  /** Five minutes on a feed or distracting site: steady scrolling with almost no typing, or the site in front (shared/reading.ts, D76). */
  | { on: 'feed' }
  /** A long read: the same article-looking tab for 2+ minutes, scrolling, almost no typing. Once per page (shared/reading.ts, D76). */
  | { on: 'reading' }
  /** A messaging app or site with at least this many unread: a count from a tab title or a Dock badge, never what they say (D83). */
  | { on: 'unread'; atLeast: number }
  /** A coursework site (Canvas, Google Classroom…) in front this many minutes with little typing (D84). Works during study mode. */
  | { on: 'assignment'; forMin: number }

export type Condition =
  | { if: 'state'; is: ActivityState[] }
  | { if: 'notState'; is: ActivityState[] }
  | { if: 'between'; from: string; to: string }
  | { if: 'days'; days: Weekday[] }
  | { if: 'idleAtLeast'; seconds: number }
  | { if: 'agents'; working: boolean }
  /** Day of the month, 1 to 28 (monthly routine files). */
  | { if: 'dayOfMonth'; day: number }

/** `eventLink`: the next calendar event's video link, read when it runs and never stored. */
export type Target = { kind: 'url'; url: string } | { kind: 'file'; path: string } | { kind: 'app'; bundleId: string } | { kind: 'eventLink' }

export type ProactiveMood = 'glow' | 'droop' | 'sleepy' | 'cheer'

export type Step =
  | { do: 'say'; text: string; choices?: Choice[] }
  | { do: 'mood'; mood: ProactiveMood }
  | { do: 'timer'; minutes: number }
  | { do: 'open'; target: Target }
  | { do: 'shortcut'; name: string }
  /** `ask`: before it starts, a box for the user's own direction; this is its placeholder. */
  | { do: 'task'; prompt: string; ask?: string }
  | { do: 'glance'; question: string; ask?: string }
  /** `show`: a look-only task that answers by drawing on the screen (shared/show.ts). Never clicks or types. */
  | { do: 'show'; topic: string }
  /** Run a routine file (shared/routine-file.ts) by id. Main looks up its text; the recipe never carries it. `ask`: the box's placeholder when the file has blanks to fill in. */
  | { do: 'routine'; id: string; ask?: string }

export type ChoiceStep = Exclude<Step, { do: 'say' }>

export interface Choice {
  label: string
  /** null: just close the bubble ("Not now"). */
  then: ChoiceStep | null
}

export interface Recipe {
  id: string
  name: string
  enabled: boolean
  when: Trigger
  conditions: Condition[]
  steps: Step[]
  cooldownMin: number
  /** Set only by the user, on the recipe card or in the form. Never by a proposal. */
  auto: boolean
  origin: 'builtin' | 'taught' | 'form' | 'file'
  createdAt: number
}

/**
 * How sure Klip is. Fact: verified by a tool or a timestamp. Inference: a guess from
 * patterns. Wellbeing: a comment on the user's habits.
 */
export type SignalClass = 'fact' | 'inference' | 'wellbeing'

/** The loudest a routine may be. Ambient: a dot on the helper, never a bubble. */
export type Attention = 'silent' | 'ambient' | 'bubble'

export type Proposal = Omit<Recipe, 'id' | 'enabled' | 'auto' | 'origin' | 'createdAt'>

class Invalid extends Error {}
type Obj = Record<string, unknown>
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/

function obj(v: unknown, where: string): Obj {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new Invalid(`${where} must be an object`)
  return v as Obj
}

function text(o: Obj, key: string, max: number, min = 1): string {
  const v = o[key]
  if (typeof v !== 'string') throw new Invalid(`${key} must be text`)
  const t = v.trim()
  if (t.length < min || t.length > max) throw new Invalid(`${key} must be ${min} to ${max} characters`)
  if (CONTROL.test(t)) throw new Invalid(`${key} can't contain line breaks or control characters`)
  return t
}

function int(o: Obj, key: string, min: number, max: number): number {
  const v = o[key]
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) throw new Invalid(`${key} must be a whole number from ${min} to ${max}`)
  return v
}

function oneOf<T extends string>(v: unknown, key: string, options: readonly T[]): T {
  if (typeof v !== 'string' || !(options as readonly string[]).includes(v)) throw new Invalid(`${key} must be one of ${options.join(', ')}`)
  return v as T
}

function list<T>(v: unknown, key: string, max: number, each: (x: unknown) => T, min = 0): T[] {
  if (!Array.isArray(v) || v.length < min || v.length > max) throw new Invalid(`${key} must be a list of ${min} to ${max}`)
  return v.map(each)
}

function time(o: Obj, key: string): string {
  const v = o[key]
  if (typeof v !== 'string' || hhmm(v) === null) throw new Invalid(`${key} must be a time like 09:30`)
  return v
}

const BUNDLE_RE = /^[A-Za-z0-9][A-Za-z0-9.-]{0,127}$/
function bundle(o: Obj, key: string, allowBrowser = false): string {
  const v = o[key]
  if (allowBrowser && v === ANY_BROWSER) return v
  if (typeof v !== 'string' || !BUNDLE_RE.test(v)) throw new Invalid(`${key} must be an app's bundle id, like com.apple.Safari`)
  return v
}

const days = (v: unknown, key: string) => {
  const d = list(v, key, 7, (x) => oneOf(x, key, WEEKDAYS), 1)
  return WEEKDAYS.filter((w) => d.includes(w))
}
const states = (v: unknown, key: string) => [...new Set(list(v, key, ACTIVITY_STATES.length, (x) => oneOf(x, key, ACTIVITY_STATES), 1))]

function trigger(v: unknown): Trigger {
  const o = obj(v, 'when')
  switch (oneOf(o.on, 'when.on', ['state', 'app', 'title', 'agent', 'time', 'calendar', 'meeting', 'copyLoop', 'dialog', 'form', 'clip', 'klip', 'break_due', 'returned', 'feed', 'reading', 'unread', 'assignment'] as const)) {
    case 'state': {
      const t: Trigger = { on: 'state', state: oneOf(o.state, 'state', ACTIVITY_STATES.filter((s) => s !== 'unknown') as Exclude<ActivityState, 'unknown'>[]) }
      if (o.forMin !== undefined) t.forMin = int(o, 'forMin', 1, 240)
      if (o.from !== undefined) t.from = states(o.from, 'from')
      return t
    }
    case 'app':
      return { on: 'app', bundleId: bundle(o, 'bundleId') }
    case 'title': {
      const contains = text(o, 'contains', 64, 2).toLowerCase()
      return { on: 'title', bundleId: bundle(o, 'bundleId', true), contains }
    }
    case 'agent': {
      const t: Trigger = { on: 'agent', agent: oneOf(o.agent, 'agent', ['claude', 'codex', 'helper', 'any'] as const), event: oneOf(o.event, 'event', ['stop', 'waiting'] as const) }
      if (o.afterMin !== undefined) {
        if (t.event !== 'waiting') throw new Invalid('afterMin only goes with the waiting event')
        t.afterMin = int(o, 'afterMin', 1, 60)
      }
      return t
    }
    case 'time':
      return { on: 'time', at: time(o, 'at'), days: days(o.days, 'days') }
    case 'calendar':
      return { on: 'calendar', minutesBefore: int(o, 'minutesBefore', 1, 60) }
    case 'meeting':
      return { on: 'meeting', edge: oneOf(o.edge, 'edge', ['start', 'end'] as const) }
    case 'copyLoop':
      return { on: 'copyLoop' }
    case 'dialog':
      return { on: 'dialog', forMin: int(o, 'forMin', 1, 30) }
    case 'form':
      return { on: 'form' }
    case 'clip':
      return { on: 'clip', kind: oneOf(o.kind, 'kind', CLIP_KINDS) }
    case 'klip':
      return { on: 'klip', event: oneOf(o.event, 'event', KLIP_EVENTS) }
    case 'break_due':
      return { on: 'break_due', afterMin: int(o, 'afterMin', 20, 180) }
    case 'returned':
      return { on: 'returned' }
    case 'feed':
      return { on: 'feed' }
    case 'reading':
      return { on: 'reading' }
    case 'unread':
      return { on: 'unread', atLeast: int(o, 'atLeast', 3, 500) }
    case 'assignment':
      return { on: 'assignment', forMin: int(o, 'forMin', 2, 60) }
  }
}

function condition(v: unknown): Condition {
  const o = obj(v, 'condition')
  switch (oneOf(o.if, 'if', ['state', 'notState', 'between', 'days', 'idleAtLeast', 'agents', 'dayOfMonth'] as const)) {
    case 'state':
      return { if: 'state', is: states(o.is, 'is') }
    case 'notState':
      return { if: 'notState', is: states(o.is, 'is') }
    case 'between':
      return { if: 'between', from: time(o, 'from'), to: time(o, 'to') }
    case 'days':
      return { if: 'days', days: days(o.days, 'days') }
    case 'idleAtLeast':
      return { if: 'idleAtLeast', seconds: int(o, 'seconds', 10, 4 * 3600) }
    case 'agents':
      if (typeof o.working !== 'boolean') throw new Invalid('working must be true or false')
      return { if: 'agents', working: o.working }
    case 'dayOfMonth':
      return { if: 'dayOfMonth', day: int(o, 'day', 1, 28) }
  }
}

const SHORTCUT_RE = /^[^\u0000-\u001f\u007f/\\]{1,64}$/

function targetOf(v: unknown): Target {
  const o = obj(v, 'target')
  switch (oneOf(o.kind, 'target.kind', ['url', 'file', 'app', 'eventLink'] as const)) {
    case 'eventLink':
      return { kind: 'eventLink' }
    case 'url': {
      const url = text(o, 'url', 2048, 8)
      let u: URL
      try {
        u = new URL(url)
      } catch {
        throw new Invalid('url must be a full web address')
      }
      if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Invalid('url must start with https:// or http://')
      return { kind: 'url', url: u.toString() }
    }
    case 'file': {
      const path = text(o, 'path', 1024, 2)
      if (!path.startsWith('/') && !path.startsWith('~/')) throw new Invalid('path must be a full path, like ~/Documents/notes.txt')
      if (path.split('/').includes('..')) throw new Invalid('path can’t contain ..')
      return { kind: 'file', path }
    }
    case 'app':
      return { kind: 'app', bundleId: bundle(o, 'bundleId') }
  }
}

function choiceStep(v: unknown): ChoiceStep {
  const s = step(v, false)
  return s as ChoiceStep
}

function step(v: unknown, allowSay = true): Step {
  const o = obj(v, 'step')
  const kinds = allowSay ? (['say', 'mood', 'timer', 'open', 'shortcut', 'task', 'glance', 'show', 'routine'] as const) : (['mood', 'timer', 'open', 'shortcut', 'task', 'glance', 'show', 'routine'] as const)
  switch (oneOf(o.do, 'do', kinds)) {
    case 'say': {
      const s: Step = { do: 'say', text: text(o, 'text', RECIPE_LIMITS.say) }
      if (o.choices !== undefined) {
        s.choices = list(o.choices, 'choices', RECIPE_LIMITS.choices, (c) => {
          const co = obj(c, 'choice')
          return { label: text(co, 'label', RECIPE_LIMITS.choiceLabel), then: co.then === null || co.then === undefined ? null : choiceStep(co.then) }
        })
      }
      return s
    }
    case 'mood':
      return { do: 'mood', mood: oneOf(o.mood, 'mood', ['glow', 'droop', 'sleepy', 'cheer'] as const) }
    case 'timer':
      return { do: 'timer', minutes: int(o, 'minutes', 1, 120) }
    case 'open':
      return { do: 'open', target: targetOf(o.target) }
    case 'shortcut': {
      const name = text(o, 'name', 64)
      if (!SHORTCUT_RE.test(name)) throw new Invalid('name must be a Shortcut’s name')
      return { do: 'shortcut', name }
    }
    case 'task':
      return { do: 'task', prompt: text(o, 'prompt', RECIPE_LIMITS.prompt), ...askOf(o) }
    case 'glance':
      return { do: 'glance', question: text(o, 'question', RECIPE_LIMITS.prompt), ...askOf(o) }
    case 'show':
      return { do: 'show', topic: text(o, 'topic', RECIPE_LIMITS.prompt) }
    case 'routine': {
      const id = o.id
      if (typeof id !== 'string' || !ID_RE.test(id)) throw new Invalid('id is invalid')
      return { do: 'routine', id, ...askOf(o) }
    }
  }
}

/** The details box's placeholder, when a step has one. */
export const ASK_MAX = 80
function askOf(o: Obj): { ask?: string } {
  return o.ask === undefined ? {} : { ask: text(o, 'ask', ASK_MAX) }
}
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/

function body(o: Obj, defaultCooldown?: number): Proposal {
  const name = text(o, 'name', RECIPE_LIMITS.name)
  const when = trigger(o.when)
  const conditions = o.conditions === undefined ? [] : list(o.conditions, 'conditions', RECIPE_LIMITS.conditions, condition)
  const steps = list(o.steps, 'steps', RECIPE_LIMITS.steps, (s) => step(s), 1)
  if (steps.filter((s) => s.do === 'say').length > 1) throw new Invalid('a routine can say one thing')
  const floor = MIN_COOLDOWN_OF[when.on] ?? RECIPE_LIMITS.minCooldownMin
  const cooldownMin = o.cooldownMin === undefined && defaultCooldown !== undefined ? Math.max(floor, defaultCooldown) : int(o, 'cooldownMin', floor, RECIPE_LIMITS.maxCooldownMin)
  return { name, when, conditions, steps, cooldownMin }
}

/** A stored or form recipe. Throws on any invalid field; the result has checked fields only. */
export function parseRecipe(v: unknown): Recipe {
  const o = obj(v, 'recipe')
  const id = o.id
  if (typeof id !== 'string' || !ID_RE.test(id)) throw new Invalid('id is invalid')
  if (typeof o.enabled !== 'boolean' || typeof o.auto !== 'boolean') throw new Invalid('enabled and auto must be true or false')
  const createdAt = o.createdAt
  if (typeof createdAt !== 'number' || !Number.isFinite(createdAt) || createdAt < 0) throw new Invalid('createdAt is invalid')
  return { id, ...body(o), enabled: o.enabled, auto: o.auto, origin: oneOf(o.origin, 'origin', ['builtin', 'taught', 'form', 'file'] as const), createdAt }
}

/**
 * A recipe the model proposed with propose_recipe. Same checks, but `auto`, `id`,
 * `enabled`, `origin` and `createdAt` are ignored if present: only the user decides those.
 */
export function parseProposal(v: unknown): Proposal {
  return body(obj(v, 'recipe'), 30)
}

export function errorOf(err: unknown): string {
  return err instanceof Error ? err.message : 'invalid routine'
}

/** Steps that send a prompt to a model (and so cost tokens). */
export function costsTokens(s: Step | ChoiceStep | null): boolean {
  if (!s) return false
  if (s.do === 'task' || s.do === 'glance' || s.do === 'show' || s.do === 'routine') return true
  if (s.do === 'say') return (s.choices ?? []).some((c) => costsTokens(c.then))
  return false
}

/** Steps that affect something outside Klip. */
export function isExternal(s: Step | ChoiceStep | null): boolean {
  if (!s) return false
  if (s.do === 'open' || s.do === 'shortcut') return true
  if (s.do === 'say') return (s.choices ?? []).some((c) => isExternal(c.then))
  return false
}

/** Whether a step must wait for a tap. Token steps and event links always do; other external ones unless the user ticked "without asking". */
export function needsTap(s: Step | ChoiceStep, r: Pick<Recipe, 'auto'>): boolean {
  if (s.do === 'task' || s.do === 'glance' || s.do === 'show' || s.do === 'routine') return true
  if (s.do === 'open' && s.target.kind === 'eventLink') return true
  if (s.do === 'open' || s.do === 'shortcut') return !r.auto
  return false
}

/** A recipe shows a bubble: it says something, or a step needs a tap (the bubble asks for it). */
export function showsBubble(r: Recipe): boolean {
  return r.steps.some((s) => s.do === 'say' || needsTap(s, r))
}

// ---- matching -----------------------------------------------------------------------

export type TriggerEvent =
  | { type: 'state'; state: ActivityState; prev: ActivityState; forMin: number }
  | { type: 'app'; bundleId: string }
  | { type: 'title'; recipeIds: readonly string[] }
  /** `waitedMin`: whole minutes an agent has waited (0 = it just started). `count`: how many agents wait, when several are combined into this one event. */
  | { type: 'agent'; agent: 'claude' | 'codex' | 'helper'; event: 'stop' | 'waiting'; waitedMin?: number; count?: number }
  | { type: 'time'; hhmm: string; day: Weekday }
  | { type: 'calendar'; minutesBefore: number }
  | { type: 'meeting'; edge: 'start' | 'end' }
  /** App names cleaned for display (showName): for the bubble only, never for an agent. */
  | { type: 'copyLoop'; from: string; to: string; rounds: number }
  | { type: 'dialog'; forMin: number }
  | { type: 'form' }
  /** The text is for the prompt the user taps, never for a bubble or a log. */
  | { type: 'clip'; kind: ClipKind; text: string }
  | { type: 'klip'; event: KlipEvent }
  /** `minutes` of continuous use; `offered`: break routines already offered this stretch. */
  | { type: 'break_due'; minutes: number; offered: readonly string[] }
  /** `app` is cleaned for display (showName), for the bubble only; `bundleId` fills a "Go back" choice. */
  | { type: 'returned'; app: string; bundleId: string; awayMin: number }
  /** `app`/`bundleId`: the last work app before the feed (app cleaned by showName, for the bubble only), or null. */
  | { type: 'feed'; app: string | null; bundleId: string | null }
  /** `page` keys "once per page" (domain and title, memory only); never shown or logged. */
  | { type: 'reading'; page: string }
  /** `app` is the source's display name ("Gmail"); `count` is the only thing read from it. `bundleId` is set for a desktop app. */
  | { type: 'unread'; app: string; count: number; bundleId: string | null }
  /** `site` is the coursework site's display name ("Canvas"); `forMin`: whole minutes in front with little typing. */
  | { type: 'assignment'; site: string; forMin: number }

export interface MatchContext {
  state: ActivityState
  localMinutes: number
  day: Weekday
  /** 1 to 31. Without it a dayOfMonth condition never holds. */
  dayOfMonth?: number
  idleS: number
  agentsWorking: number
}

function triggerMatches(t: Trigger, e: TriggerEvent, id: string): boolean {
  switch (t.on) {
    case 'state':
      return e.type === 'state' && e.state === t.state && e.forMin === (t.forMin ?? 0) && (!t.from || t.from.includes(e.prev))
    case 'app':
      return e.type === 'app' && e.bundleId === t.bundleId
    case 'title':
      return e.type === 'title' && e.recipeIds.includes(id)
    case 'agent':
      return e.type === 'agent' && e.event === t.event && (t.agent === 'any' || t.agent === e.agent) && (t.afterMin ?? 0) === (e.waitedMin ?? 0)
    case 'time':
      return e.type === 'time' && e.hhmm === t.at && t.days.includes(e.day)
    case 'calendar':
      return e.type === 'calendar' && e.minutesBefore === t.minutesBefore
    case 'meeting':
      return e.type === 'meeting' && e.edge === t.edge
    case 'copyLoop':
      return e.type === 'copyLoop'
    case 'dialog':
      // Retried at each later minute mark for a few minutes, so a busy moment doesn't lose the offer for good; the cooldown stops repeats once shown.
      return e.type === 'dialog' && e.forMin >= t.forMin && e.forMin <= t.forMin + DIALOG_RETRY_MIN
    case 'form':
      return e.type === 'form'
    case 'clip':
      return e.type === 'clip' && e.kind === t.kind
    case 'klip':
      return e.type === 'klip' && e.event === t.event
    case 'break_due':
      return e.type === 'break_due' && e.minutes >= t.afterMin && !e.offered.includes(id)
    case 'returned':
      return e.type === 'returned'
    case 'feed':
      return e.type === 'feed'
    case 'reading':
      return e.type === 'reading'
    case 'unread':
      return e.type === 'unread' && e.count >= t.atLeast
    case 'assignment':
      return e.type === 'assignment' && e.forMin >= t.forMin
  }
}

function conditionHolds(c: Condition, ctx: MatchContext): boolean {
  switch (c.if) {
    case 'state':
      return c.is.includes(ctx.state)
    case 'notState':
      return !c.is.includes(ctx.state)
    case 'between':
      return inQuietHours(ctx.localMinutes, { start: c.from, end: c.to })
    case 'days':
      return c.days.includes(ctx.day)
    case 'idleAtLeast':
      return ctx.idleS >= c.seconds
    case 'agents':
      return ctx.agentsWorking > 0 === c.working
    case 'dayOfMonth':
      return ctx.dayOfMonth === c.day
  }
}

const ORIGIN_RANK = { taught: 0, form: 1, file: 2, builtin: 3 } as const

/** Enabled recipes whose trigger matches and whose conditions all hold, taught ones first. */
export function matchRecipes(recipes: readonly Recipe[], e: TriggerEvent, ctx: MatchContext): Recipe[] {
  return recipes
    .filter((r) => r.enabled && triggerMatches(r.when, e, r.id) && r.conditions.every((c) => conditionHolds(c, ctx)))
    .sort((a, b) => ORIGIN_RANK[a.origin] - ORIGIN_RANK[b.origin] || a.createdAt - b.createdAt)
}

/**
 * Title triggers fire on the edge: when a title starts matching, not on every sample
 * while it matches. Returns the recipes that started matching, and the set matching now.
 */
export function titleEdges(recipes: readonly Recipe[], before: ReadonlySet<string>, app: { bundleId: string } | null, title: string | null): { started: string[]; now: Set<string> } {
  const now = new Set<string>()
  const lower = title?.toLowerCase() ?? null
  if (app && lower !== null) {
    for (const r of recipes) {
      if (r.when.on !== 'title' || !r.enabled) continue
      const appOk = r.when.bundleId === ANY_BROWSER ? BROWSERS.includes(app.bundleId) : r.when.bundleId === app.bundleId
      if (appOk && lower.includes(r.when.contains)) now.add(r.id)
    }
  }
  return { started: [...now].filter((id) => !before.has(id)), now }
}

// ---- words --------------------------------------------------------------------------

const STATE_WORDS: Record<ActivityState, string> = {
  unknown: 'unknown',
  away: 'away',
  meeting: 'in a meeting',
  focused: 'focused',
  distracted: 'on a distracting app or site',
  waiting_on_agent: 'waiting on an agent',
  idle: 'idle',
  winding_down: 'up late',
  active: 'active',
}

const AGENT_WORDS: Record<AgentName, string> = { claude: 'Claude Code', codex: 'Codex', helper: 'an agent', any: 'an agent' }
const MOOD_WORDS: Record<ProactiveMood, string> = { glow: 'glow', droop: 'droop', sleepy: 'get sleepy', cheer: 'cheer' }
const DAY_WORDS: Record<Weekday, string> = { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' }

function dayList(d: readonly Weekday[]): string {
  if (d.length === 7) return 'every day'
  if (d.length === 5 && !d.includes('sat') && !d.includes('sun')) return 'on weekdays'
  return `on ${d.map((x) => DAY_WORDS[x]).join(', ')}`
}

function appWord(bundleId: string): string {
  if (bundleId === ANY_BROWSER) return 'a browser'
  if (bundleId === PREVIOUS_APP) return 'the app you were in'
  return bundleId.split('.').at(-1) ?? bundleId
}

export function describeTrigger(t: Trigger): string {
  switch (t.on) {
    case 'state':
      return `When you’ve been ${STATE_WORDS[t.state]}${t.forMin ? ` for ${t.forMin} minute${t.forMin === 1 ? '' : 's'}` : ''}${t.from ? ` (after being ${t.from.map((s) => STATE_WORDS[s]).join(' or ')})` : ''}`
    case 'app':
      return `When ${appWord(t.bundleId)} comes to the front`
    case 'title':
      return `When ${appWord(t.bundleId)} shows a page with “${t.contains}” in its title`
    case 'agent':
      return `When ${AGENT_WORDS[t.agent]} ${t.event === 'stop' ? 'finishes' : t.afterMin ? `has been waiting for you for ${t.afterMin} minute${t.afterMin === 1 ? '' : 's'}` : 'is waiting for you'}`
    case 'time':
      return `At ${t.at} ${dayList(t.days)}`
    case 'calendar':
      return `${t.minutesBefore} minute${t.minutesBefore === 1 ? '' : 's'} before a calendar event`
    case 'meeting':
      return t.edge === 'start' ? 'When a call starts (mic or camera on)' : 'When a call ends'
    case 'copyLoop':
      return 'When you copy from one app into another over and over'
    case 'dialog':
      return `When a dialog has been waiting for you for ${t.forMin} minute${t.forMin === 1 ? '' : 's'}`
    case 'form':
      return 'When you stop partway through filling in a form on a web page'
    case 'clip':
      return `When you copy ${{ tracking: 'a tracking number', date: 'a date or time', address: 'a street address', error: 'an error message' }[t.kind]}`
    case 'klip':
      return { panel_clicks: 'When you keep opening this by clicking an agent', hide_menu: 'When you keep hiding agents from the menu bar', stop_button: 'When you keep stopping an agent with its Stop button' }[t.event]
    case 'break_due':
      return `When you’ve used the Mac ${t.afterMin} minutes without a 5-minute break`
    case 'returned':
      return 'When you come back after 5 to 30 minutes away from focused work'
    case 'feed':
      return 'When you’ve scrolled a feed or a distracting site for 5 minutes'
    case 'reading':
      return 'When you’re reading a long article in your browser'
    case 'unread':
      return `When a messaging app shows ${t.atLeast} or more unread messages`
    case 'assignment':
      return `When you’ve been on a coursework site like Canvas for ${t.forMin} minutes without typing much`
  }
}

function describeCondition(c: Condition): string {
  switch (c.if) {
    case 'state':
      return `Only while you’re ${c.is.map((s) => STATE_WORDS[s]).join(' or ')}`
    case 'notState':
      return `Not while you’re ${c.is.map((s) => STATE_WORDS[s]).join(' or ')}`
    case 'between':
      return `Only between ${c.from} and ${c.to}`
    case 'days':
      return `Only ${dayList(c.days)}`
    case 'idleAtLeast':
      return `Only after you’ve been idle ${c.seconds >= 60 ? `${Math.round(c.seconds / 60)} minute${c.seconds >= 120 ? 's' : ''}` : `${c.seconds} seconds`}`
    case 'agents':
      return c.working ? 'Only while an agent is working' : 'Only when no agent is working'
    case 'dayOfMonth':
      return `Only on day ${c.day} of the month`
  }
}

/** A condition as a clause that follows "When …", like "you’ve been idle 30 seconds" (see routine-summary.ts). */
export function conditionClause(c: Condition): string {
  switch (c.if) {
    case 'state':
      return `you’re ${c.is.map((s) => STATE_WORDS[s]).join(' or ')}`
    case 'notState':
      return `you’re not ${c.is.map((s) => STATE_WORDS[s]).join(' or ')}`
    case 'between':
      return `it’s between ${c.from} and ${c.to}`
    case 'days':
      return `it’s ${dayList(c.days).replace(/^on /, '')}`
    case 'idleAtLeast':
      return `you’ve been idle ${c.seconds >= 60 ? `${Math.round(c.seconds / 60)} minute${c.seconds >= 120 ? 's' : ''}` : `${c.seconds} seconds`}`
    case 'agents':
      return c.working ? 'an agent is working' : 'no agent is working'
    case 'dayOfMonth':
      return `it’s day ${c.day} of the month`
  }
}
export function targetWord(t: Target): string {
  if (t.kind === 'eventLink') return 'the meeting link'
  if (t.kind === 'url') return new URL(t.url).host
  if (t.kind === 'file') return t.path.split('/').at(-1) ?? t.path
  return appWord(t.bundleId)
}

export function describeStep(s: Step | ChoiceStep, r: Pick<Recipe, 'auto'>): string {
  const ask = needsTap(s, r) ? ' (asks first)' : ''
  switch (s.do) {
    case 'say':
      return `Say: “${s.text}”${s.choices?.length ? `, with ${s.choices.map((c) => `“${c.label}”`).join(', ')}` : ''}`
    case 'mood':
      return `${MOOD_WORDS[s.mood].replace(/^./, (c) => c.toUpperCase())}`
    case 'timer':
      return `Start a ${s.minutes}-minute timer`
    case 'open':
      return `Open ${targetWord(s.target)}${ask}`
    case 'shortcut':
      return `Run the Shortcut “${s.name}”${ask}. Shortcuts can do anything their author built into them.`
    case 'task':
      return `Ask the helper: “${s.prompt}” (only when you tap; uses your AI app)`
    case 'glance':
      return `Look at your screen and answer: “${s.question}” (only when you tap; sends a screenshot to your AI app)`
    case 'show':
      return `Show you on the screen: “${s.topic}” (only when you tap; look-only, marks the screen)`
    case 'routine':
      return `Run the routine file “${s.id}” (only when you tap; uses your AI app)`
  }
}

/** Plain-language lines for the recipe card and Routines: trigger, conditions, steps, choices. */
export function describeRecipe(r: Pick<Recipe, 'when' | 'conditions' | 'steps' | 'auto' | 'cooldownMin'>): string[] {
  const lines = [describeTrigger(r.when), ...r.conditions.map(describeCondition)]
  for (const s of r.steps) {
    lines.push(describeStep(s, r))
    if (s.do === 'say')
      for (const c of s.choices ?? []) {
        if (!c.then) continue
        // In a break routine a timer choice is a snooze: the same offer comes back (D74).
        const what = r.when.on === 'break_due' && c.then.do === 'timer' ? `Ask again in ${c.then.minutes} minute${c.then.minutes === 1 ? '' : 's'}` : describeStep(c.then, { auto: false }).replace(/ \(asks first\)/, '')
        lines.push(`If you tap “${c.label}”: ${what}`)
      }
  }
  lines.push(`At most once every ${r.cooldownMin >= 1440 && r.cooldownMin % 1440 === 0 ? `${r.cooldownMin / 1440} day${r.cooldownMin === 1440 ? '' : 's'}` : `${r.cooldownMin} minutes`}`)
  return lines
}

/**
 * Variables Klip computes itself. Untrusted strings (titles, event names) never go in here
 * (HLD P9). App names are the one exception, cleaned by showName: they appear in the bubble
 * the user reads and never in a prompt or question an agent gets.
 */
export interface SayVars {
  minutes?: number
  /** "3 minutes", from the calendar; never the event's title. */
  nextEventIn?: string
  /** An agent's name, or "3 agents" when several wait at once. */
  agent?: string
  /** A copy loop's apps and how many rounds it took. */
  from?: string
  to?: string
  rounds?: number
  /** A Klip shortcut, as macOS writes it. */
  shortcut?: string
  /** Welcome back: the app that was in front; Doomscroll: the last work app. Cleaned by showName. */
  app?: string
  /** Welcome back: ", with an agent working", or "". */
  working?: string
  /** Catch up: "23 unread messages". Only the number was read (D83). */
  count?: string
  /** Study help: the coursework site's name, like "Canvas" (D84). */
  site?: string
  /** An error routine: which error, in Klip's own words from shared/error-kind.ts, never the page's. */
  error?: string
}

export function renderSay(text: string, vars: SayVars): string {
  return text.replace(/\{(minutes|agent|nextEventIn|from|to|rounds|shortcut|app|working|count|site|error)\}/g, (all, key: keyof SayVars) => (vars[key] !== undefined ? String(vars[key]) : all))
}

export const AGENT_DISPLAY: Record<'claude' | 'codex' | 'helper', NonNullable<SayVars['agent']>> = { claude: 'Claude Code', codex: 'Codex', helper: 'Your agent' }
