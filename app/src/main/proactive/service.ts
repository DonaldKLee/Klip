/**
 * Proactive mode (docs/10-proactive-mode-lld.md, section 8.1): the sensor helper's samples
 * go through the classifier, become trigger events, match routines, and pass the nudge
 * budget; a routine then sets the helper's mood, starts a timer, shows one bubble, or
 * runs a step `evaluateStep` allows without a tap.
 *
 * Triggers come from samples (state, app, title, time), meetings (mic or camera on and
 * off), the calendar (minutes before an event, only if the user turned it on), agent
 * signals from the user's own Claude Code and Codex sessions, and Klip's own helpers.
 *
 * A tapped choice runs through `evaluateStep` with `tapped: true`. Thinking and looking
 * choices go to an off-the-record chat (section 8.7), as normal helper tasks with the
 * usual lease, policy and approvals, but saved nowhere.
 *
 * A routine that passes takes its loudness from its attention level: an ambient one is a
 * dot on the helper, and a bubble waits for a pause (one held at a time).
 *
 * Privacy (HLD P10): everything this class notices lives in memory and is dropped by
 * `wipe()`. Only the user's settings, routines, today's count and preference memory (how
 * they reacted, never what they were doing) are written to the store. No Electron imports,
 * so it runs under test with fakes.
 */

import { randomUUID } from 'node:crypto'
import { BROWSERS, DEFAULT_RULES, EMPTY_CLASSIFIER, STALE_MS, WATCHED_APPS, categorize, classify, localClock, type ActivityState, type CalendarEvent, type ClassifierState, type Sample, type SensorSample } from '@shared/activity'
import { BUILTIN_RECIPES, FOCUS_DRIFT, RETIRED_IDS, RETIRED_TEXT, attentionOf, signalOf } from '@shared/builtin-recipes'
import type { ChatMessage, CueView, DetailsRequest, HabitAnswer, HabitOfferView, LearnedView, NudgeNo, NudgeView, ProactiveView, RecentNudge, RecipeCardView, RoutineFileView, RoutineView } from '@shared/ipc'
import { GROUP_IDS, STARTER_TIPS, groupOf, groupsFromEnabled, type GroupId } from '@shared/groups'
import { PACT_KEEPS_FROM, PACT_VERSION, WAKE_GRACE_MS, allowNudge, unreadFactsAllowed, webFactsAllowed, studyActive, parseCounters, parseProactiveSettings, pauseGate, recordOutcome, isAgentFact, AGENT_HOLD_MS, HOLD_MS, shownToday, signalRank, type DurableCounters, type LedgerEntry, type Outcome, type ProactiveSettings } from '@shared/nudge'
import { EMPTY_PREFS, dailyCap, isResting, learnedLine, parsePrefs, prefsFromSnoozes, recordReaction, type PrefsMemory, type Reaction } from '@shared/prefs-memory'
import { DEFAULT_POLICY, evaluateStep } from '@shared/policy'
import { showPrompt, teachPrompt } from '@shared/show'
import { EMPTY_ABOUT, aboutBlock, type AboutMe } from '@shared/about-me'
import { formatAccelerator } from '@shared/accelerator'
import { EVENT_OF, NO_USE, recordUse, shouldTeach, type How, type ShortcutUse, type Teach } from '@shared/shortcut-tips'
import { restartsAfter, type WipeReason } from '@shared/privacy'
import { PREVIOUS_APP, RECIPE_LIMITS, describeRecipe, describeStep, describeTrigger, matchRecipes, parseRecipe, renderSay, showsBubble, titleEdges, type ChoiceStep, type ProactiveMood, type Proposal, type Recipe, type Step, type TriggerEvent } from '@shared/recipes'
import type { AgentSignal } from '@shared/signals'
import type { SensorConfig, SensorSource } from './sensor-host'
import type { SignalSource } from './signals'
import { EMPTY_COPY_LOOP, showName, stepCopyLoop, type CopyLoop, type CopyLoopState } from '@shared/repetition'
import type { RunWhy } from '@shared/habits'
import type { NudgeVerdict } from '@shared/habits-offers'
import { recipeIdOf } from '@shared/routine-file'
import type { HabitBubble, HabitGate } from '../habits/service'
import { siteOf } from '../habits/sites'
import { UNREAD_DOCK_NAMES, UNREAD_START, stepUnread, unreadNow, unreadWords, type UnreadState } from '@shared/unread'
import { assignmentSite } from '@shared/domains'
import { NO_ASSIGNMENT, stepAssignment, type AssignmentState } from '@shared/assignment'
import { fillClip } from '@shared/clip'
import { errorKindOf } from '@shared/error-kind'
import { worthSaying, type HeldBack, type HeldWhy } from '@shared/assistant-status'
import { EMPTY_DIALOG, EMPTY_FORM, stepDialog, stepForm, type DialogState, type FormState } from '@shared/offers'
import { markTldr, pageKey, readingState, tldrPage } from '@shared/reading'
import { EMPTY_WELLBEING, breakMinutes, markBreakOffered, returnShown, returnedNow, snoozeBreak, stepWellbeing, tookBreak, type WellbeingState } from '@shared/wellbeing'

/** How long a bubble stays up. Long enough to notice from across the screen (D73); then it goes to Lately. */
export const NUDGE_MS = 45_000
/** After a bubble is answered, a click on its helper for this long is part of the same gesture, not a request for the chat. */
export const ANSWER_SETTLE_MS = 700
/** How often a held agent fact checks again when no sensor sample comes to release it. */
const HELD_RETRY_MS = 5_000
/** Reasons an agent fact waits instead of being dropped. */
const WAIT_FOR: ReadonlySet<string> = new Set(['busy', 'away'])
/** The same event from the same agent session this soon after is one event (Claude Code can send a notification twice). */
const SIGNAL_DEDUPE_MS = 10_000
const BLOCKED: ReadonlySet<string> = new Set(DEFAULT_POLICY.blockedApps)
const BROWSER_SET: ReadonlySet<string> = new Set(BROWSERS)
/** A page still being read gets another try at its TL;DR this often (the bubble may have waited for a pause or a cooldown). */
const TLDR_RETRY_MS = 60_000
export const MOOD_MS = 10 * 60_000
const MAX_RECENT = 20
/** After a lid-close wipe the sensor is stopped; try again this often (it wipes again while the lid stays closed). */
export const LID_RETRY_MS = 30_000

/** The store, as far as proactive mode uses it. */
export interface ProactiveStore {
  get<T>(key: string, fallback: T): T
  set(key: string, value: unknown): void
  recipeBodies(): unknown[]
  saveRecipe(id: string, body: unknown): void
  deleteRecipe(id: string): void
}

/** Runs steps that reach outside Klip (StepRunner in the app). */
export interface StepPort {
  run(step: Extract<ChoiceStep, { do: 'open' | 'shortcut' }>, eventLink: string | null): Promise<string>
  knownShortcuts(): string[]
  homeDir: string
}

/** Routine files (RoutineFiles in main/routine-files.ts): the recipes of the approved ones, and the text to run. */
export interface RoutineFilesPort {
  readonly dir: string
  recipes(): Recipe[]
  mayOffer(recipeId: string, date: string): boolean
  markOffered(recipeId: string, date: string): void
  prompt(id: string, answers: string, today: string): { display: string; prompt: string; glance: boolean } | null
  has(id: string): boolean
  views(date: string): RoutineFileView[]
  reloadIfStale(): void
}

/** Off-the-record chats (OffRecordChats, wired through the controller). `run` marks a Routine or Scheduled run for habit memory. */
export interface OffRecordPort {
  available(helperId: string): boolean
  /** `marks`: the answer is drawn on the screen (Show me), so the chat must not open over it. Opening the
   * panel takes the front from the app the marks are on, and marks go away when another app comes forward. */
  start(helperId: string, display: string, prompt: string, opts: { glance: boolean; show?: boolean; marks?: boolean; run?: { routine: string; why: RunWhy } }): boolean
  all(): Record<string, ChatMessage[]>
  wipe(): void
}

/**
 * Habit memory (HabitService in main/habits/service.ts, D68). The proactive path feeds it facts
 * (the front app, a watch-list site label worked out here from the title, copy loops) and asks it
 * for an offer, which then goes through this service's own `allowNudge`, budget, ladder and pause
 * gate like any tip. The title never leaves this file.
 */
export interface HabitsPort {
  onSample(front: { bundleId: string; name: string; site: string | null } | null, at: number): void
  onCopyLoop(loop: CopyLoop): void
  offer(gate: HabitGate): HabitBubble | null
  shown(key: string): void
  answer(key: string, answer: HabitAnswer | 'ignored'): { ok: true } | { ok: false; error: string }
  dropMemory(): void
}

export interface ProactiveDeps {
  store: ProactiveStore
  habits?: HabitsPort | null
  /** The user said yes to a habit offer (for Style unlocks). */
  onHabitAccepted?: () => void
  sensors: SensorSource
  signals?: SignalSource | null
  steps?: StepPort | null
  offRecord?: OffRecordPort | null
  routineFiles?: RoutineFilesPort | null
  /** The box for the user's direction, in the quick bar: open it, and put it away. */
  details?: { open(): void; close(): void } | null
  /** The global shortcuts that work, as Electron accelerators (null: taken by another app, so it can't be taught). */
  shortcuts?: () => { panel: string | null; hideAll: string | null; stopAll: string | null }
  /** Pending "Save this routine?" cards and agent hook status, for the view. */
  cards?: () => RecipeCardView[]
  hooks?: () => ProactiveView['hooks']
  now(): number
  emit(): void
  /** Klip's helpers, for picking the proactive helper and the busy checks. */
  helpers(): readonly { id: string; busy: boolean }[]
  desktopHeld(): boolean
  /** Klip helpers with a task. External agents come from `signals`. */
  helperTasksRunning(): number
  /** Seconds since any input, and whether the screen is locked (Electron powerMonitor in the app). */
  system(): { idleS: number; locked: boolean }
  excludePids(): number[]
  /** What Klip knows about the user (About you), quoted into the form-fill prompt only. */
  aboutMe?: () => AboutMe
  /** Error codes only; never a sample, a title or a nudge. */
  log(code: string): void
  setTimer(fn: () => void, ms: number): unknown
  clearTimer(handle: unknown): void
}

type Ok = { ok: true } | { ok: false; error: string }
type Runnable = Extract<ChoiceStep, { do: 'open' | 'shortcut' }>
type Offer = { label: string; then: ChoiceStep | null }

const NO_HOOKS: ProactiveView['hooks'] = { claude: 'unknown', codex: 'unknown' }
const MEETING_SOON = 'builtin-meeting-soon'
/** How long a "Take over" waits for the user's direction before it counts as Not now. */
export const DETAILS_MS = 120_000
const MAX_DETAILS_CHARS = 1000
const AGENT_NAMES = { claude: 'Claude Code', codex: 'Codex', helper: 'Your agent' } as const
/** An agent that has waited this long, with the user in another app, earns a bubble (requirement 7.2). */
export const WAITING_BUBBLE_MS = 2 * 60_000

export class ProactiveService {
  private settings: ProactiveSettings
  private counters: DurableCounters
  private prefs: PrefsMemory
  private recipes: Recipe[]
  // ---- the proactive context: memory only, dropped by wipe() ----
  private classifier: ClassifierState = EMPTY_CLASSIFIER
  private last: Sample | null = null
  private events: CalendarEvent[] = []
  private inCall: boolean | null = null
  private calendarFired = new Set<string>()
  /** Recent copies and app switches, for spotting copy-and-switch loops. */
  private copyLoop: CopyLoopState = EMPTY_COPY_LOOP
  /** A dialog left open, and a form left half-filled (shared/offers.ts). Memory only. */
  private dialog: DialogState = EMPTY_DIALOG
  /** The last suggestion held back, and why, so Settings can say why Klip is quiet. Memory only. */
  private heldBack: HeldBack | null = null
  private form: FormState = EMPTY_FORM
  /** Continuous use and the last app before an idle, for Break and Welcome back (shared/wellbeing.ts). Memory only. */
  private wellbeing: WellbeingState = EMPTY_WELLBEING
  /** The minute of continuous use a break event last went out for, so it goes out once a minute. */
  private breakMin = -1
  /** The last work or agent app in front, for Doomscroll's "Back to …". Memory only. */
  private workApp: { bundleId: string; name: string } | null = null
  /** When steady scrolling on a feed began, and the minute a feed event last went out for (D76). Memory only. */
  private feedSince: number | null = null
  /** Unread counts last noticed per app, and the coursework clock (D83, D84). Memory only, wiped with the rest. */
  private unread: UnreadState = UNREAD_START
  private assignment: AssignmentState & { leftAt?: number } = NO_ASSIGNMENT
  private feedMin = -1
  /** Pages already offered a TL;DR, and the last try (shared/reading.ts). Domain and title, memory only. */
  private tldrOffered: string[] = []
  private tldrTry: { page: string; at: number } | null = null
  /** The page being read now, if any, so a TL;DR held for a pause still fits when it shows. */
  private readingPage: string | null = null
  private titles = new Set<string>()
  private forMin = 0
  private minute = ''
  private ledger: LedgerEntry[] = []
  private nudge: NudgeView | null = null
  private nudgeChoices: Offer[] = []
  private nudgeTimer: unknown = null
  /** When the last bubble was answered, and whose it was (nudge-dismiss-opens-chat). */
  private answered: { helperId: string; at: number } | null = null
  private heldTimer: unknown = null
  /** The last event from each external agent session, for SIGNAL_DEDUPE_MS. */
  private lastSignal = new Map<number, { event: string; at: number }>()
  /** Agents waiting on the user, by process id. Memory only: no prompts, replies or tool input, just who and since when. */
  private waiting = new Map<number, { agent: 'claude' | 'codex'; since: number; bubbled: boolean }>()
  /** A bubble waiting for a pause, and what fired it. */
  private held: { recipe: Recipe; event: TriggerEvent; at: number } | null = null
  /** A tip the user accepted, waiting for their direction. Memory only. */
  private details: { req: DetailsRequest; recipeId: string; then: Extract<ChoiceStep, { do: 'task' | 'glance' | 'routine' }>; choice: number; timer: unknown } | null = null
  /** A focus session: memory only, gone with the lid. */
  private focus: { endsAt: number; minutes: number; timer: unknown } | null = null
  /** How Klip's own windows got opened and stopped, for shortcut tips. Counts only, memory only. */
  private uses: ShortcutUse = NO_USE
  private cue: CueView | null = null
  private cueTimer: unknown = null
  private recent: RecentNudge[] = []
  private mood: { mood: ProactiveMood; until: number } | null = null
  private moodTimer: unknown = null
  private timer: { endsAt: number; minutes: number; handle: unknown } | null = null
  // ---- not context ----
  private lastWipe: { at: number; reason: WipeReason } | null = null
  private wipeProblem: string | null = null
  /** Consecutive samples reporting Accessibility off. The sensor can only read the front window, titles, dialogs and Dock badges with it, so most triggers go dark without it (proactive-health 5.1). */
  private a11yOff = 0
  private retryTimer: unknown = null
  /** Guesses stay quiet until this time, after the Mac wakes or unlocks. */
  private graceUntil = 0
  /** Sensing is held off after a wipe until the next resume, unlock or lid open. */
  private suspended = false

  constructor(private deps: ProactiveDeps) {
    const stored = deps.store.get<unknown>('proactive', null)
    this.settings = parseProactiveSettings(stored)
    const counters = deps.store.get<{ recipes?: unknown } | null>('proactiveCounters', null)
    this.counters = parseCounters(counters)
    const prefs = deps.store.get<unknown>('proactivePrefs', null)
    this.prefs = prefs === null ? prefsFromSnoozes(counters?.recipes) : parsePrefs(prefs)
    this.recipes = loadRecipes(deps.store.recipeBodies(), deps.log)
    // Saved before groups existed: a group is on exactly when one of its tips is, so what can fire doesn't change.
    if (stored && typeof stored === 'object' && !('groups' in stored)) this.save({ ...this.settings, groups: groupsFromEnabled(this.recipes.filter((r) => r.enabled).map((r) => r.id)) })
    // A helper that was closed while Klip was not running can't be the proactive helper.
    if (this.settings.helperId && !deps.helpers().some((h) => h.id === this.settings.helperId)) this.save({ ...this.settings, on: false, helperId: null })
    // The pact now lists more than the user accepted: off until they read it and accept again.
    // A pact from PACT_KEEPS_FROM on keeps working on what it named; the newer facts wait for the new one (sensorConfig, D76).
    if (this.settings.pactAcceptedAt !== null && this.settings.pactVersion < PACT_KEEPS_FROM) this.save({ ...this.settings, on: false, pactAcceptedAt: null })
  }

  /** Begin sensing if the user turned proactive mode on. Call once setup has found the desktop tools. */
  start(): void {
    if (!this.active()) return
    this.deps.sensors.start(this.sensorConfig())
    this.deps.signals?.start()
  }

  dispose(): void {
    this.wipe('quit')
  }

  // ---- settings ------------------------------------------------------------------

  /** The user accepted the pact as it reads now: first time, or after an update that added facts (then the sensor starts reading them). */
  acceptPact(): void {
    const s = this.settings
    if (s.pactAcceptedAt !== null && s.pactVersion >= PACT_VERSION) return
    this.save({ ...s, pactAcceptedAt: this.deps.now(), pactVersion: PACT_VERSION })
    this.reconfigure()
    this.deps.emit()
  }

  /** Validates in main. Turning off wipes synchronously, before this returns (PNFR-4). */
  setSettings(patch: unknown): Ok {
    // Accepting the pact goes through acceptPact only, never through a settings patch.
    const parsed = { ...parseProactiveSettings(patch, this.settings), pactAcceptedAt: this.settings.pactAcceptedAt, pactVersion: this.settings.pactVersion }
    // Nobody picked: the first agent, the one already on the desktop.
    const next = parsed.on && parsed.helperId === null ? { ...parsed, helperId: this.deps.helpers()[0]?.id ?? null } : parsed
    if (next.helperId !== null && !this.deps.helpers().some((h) => h.id === next.helperId)) return { ok: false, error: 'That agent is gone.' }
    if (next.on && next.pactAcceptedAt === null) return { ok: false, error: 'Read and accept what proactive mode watches first.' }
    if (next.on && next.helperId === null) return { ok: false, error: 'Pick which agent nudges you.' }
    const wasOn = this.settings.on
    const calendarOn = next.calendar && !this.settings.calendar
    const before = this.settings.groups
    this.save(next)
    // A group switched on with none of its tips on starts with its starter set.
    for (const g of GROUP_IDS) if (next.groups[g] && !before[g]) this.startGroup(g)
    // The calendar is on for this routine, unless the user already decided about it.
    const meeting = this.recipes.find((r) => r.id === MEETING_SOON)
    if (calendarOn && meeting && BUILTIN_RECIPES.includes(meeting)) this.putRecipe({ ...meeting, enabled: true })
    if (wasOn && !next.on) this.wipe('off')
    else if (!wasOn && next.on) {
      this.suspended = false
      this.start()
    } else if (next.on) this.deps.sensors.configure(this.sensorConfig())
    this.deps.emit()
    return { ok: true }
  }

  private startGroup(g: GroupId): void {
    const members = this.recipes.filter((r) => groupOf(r.id) === g)
    if (members.some((r) => r.enabled)) return
    for (const id of STARTER_TIPS[g]) {
      const r = members.find((m) => m.id === id)
      if (r) this.putRecipe({ ...r, enabled: true })
    }
  }

  /** A focus session (docs/12, section 3.4): other groups' bubbles wait, and drifting off gets a nudge sooner. */
  startFocus(minutes: unknown): Ok {
    if (typeof minutes !== 'number' || !Number.isInteger(minutes) || minutes < 1 || minutes > 240) return { ok: false, error: 'Pick 1 to 240 minutes.' }
    if (!this.active()) return { ok: false, error: 'Turn the assistant on first.' }
    this.endFocus(false)
    // Whatever was waiting for a pause gives way to the session; a bubble already up stays until it goes.
    this.held = null
    const timer = this.deps.setTimer(() => {
      this.endFocus(false)
      this.showCue(`Focus session done. ${minutes} minutes.`)
      this.deps.emit()
    }, minutes * 60_000)
    this.focus = { endsAt: this.deps.now() + minutes * 60_000, minutes, timer }
    this.deps.emit()
    return { ok: true }
  }

  endFocus(emit = true): void {
    const f = this.focus
    if (!f) return
    this.focus = null
    this.deps.clearTimer(f.timer)
    if (emit) this.deps.emit()
  }

  /** One routine's reactions, or everything. Only ever the user's own choice. */
  forgetReactions(id?: unknown): void {
    if (typeof id === 'string') {
      const { [id]: _gone, ...routines } = this.prefs.routines
      this.savePrefs({ ...this.prefs, routines })
    } else this.savePrefs(EMPTY_PREFS)
    this.deps.emit()
  }

  /** ⌃⌥P: quiet until pressed again. Unlike turning off, nothing is wiped. */
  togglePause(): void {
    if (!this.settings.on) return
    const paused = this.settings.pausedUntil !== null && this.settings.pausedUntil > this.deps.now()
    this.setSettings({ pausedUntil: paused ? null : Number.MAX_SAFE_INTEGER })
  }

  private savePrefs(p: PrefsMemory): void {
    this.prefs = p
    this.deps.store.set('proactivePrefs', p)
  }

  /** The proactive helper was closed. */
  helperClosed(id: string): void {
    if (this.settings.helperId === id) this.setSettings({ on: false, helperId: null })
  }

  private save(s: ProactiveSettings): void {
    this.settings = s
    this.deps.store.set('proactive', s)
  }

  private active(): boolean {
    return this.settings.on && this.settings.helperId !== null && this.settings.pactAcceptedAt !== null && !this.suspended
  }

  /** The user accepted the pact at some point, so routines may be proposed (RECIPES_OFF otherwise). */
  enabledOnce(): boolean {
    return this.settings.pactAcceptedAt !== null
  }

  private sensorConfig(): SensorConfig {
    // The pact names these: browsers, Mail and Calendar.
    // The clipboard is looked at only with its group on and a tip that uses it switched on (D58); the sensor checks again.
    const clipboard = this.settings.groups.clipboard && this.recipes.some((r) => r.enabled && r.when.on === 'clip')
    // The site's name and scroll timing only once the pact that names them is accepted (D76).
    const web = webFactsAllowed(this.settings)
    // Dock badges only once the pact that names them is accepted, with the Messages group and its tip on (D83).
    const dock = this.unreadWanted() ? UNREAD_DOCK_NAMES : []
    return { watch: WATCHED_APPS, excludePids: this.deps.excludePids(), calendar: this.settings.calendar, clipboard, battery: this.onBattery, scroll: web, domain: web, dock }
  }

  private onBattery = false

  /** Unread counts may be read: the pact that names them, and a tip that uses them switched on. */
  private unreadWanted(): boolean {
    return unreadFactsAllowed(this.settings) && this.settings.groups.messages && this.recipes.some((r) => r.enabled && r.when.on === 'unread')
  }

  /** The power source changed: the sensor samples less often on battery while the user is idle. */
  setOnBattery(on: boolean): void {
    if (on === this.onBattery) return
    this.onBattery = on
    this.reconfigure()
  }

  /** Tell the sensor what it may look at now, after a switch changed. */
  private reconfigure(): void {
    if (this.active()) this.deps.sensors.configure(this.sensorConfig())
  }

  // ---- routines --------------------------------------------------------------------

  /** From the form or Routines: checked by parseRecipe. Built-ins keep their id and origin. */
  saveRecipe(raw: unknown): Ok {
    let r: Recipe
    try {
      const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
      const existing = typeof o.id === 'string' ? this.recipes.find((x) => x.id === o.id) : undefined
      r = parseRecipe({ enabled: true, auto: false, ...o, id: existing?.id ?? randomUUID(), origin: existing?.origin ?? 'form', createdAt: existing?.createdAt ?? this.deps.now() })
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'That routine isn’t valid.' }
    }
    this.putRecipe(r)
    return { ok: true }
  }

  /** A proposal the user approved on its card. Only the card's tick sets `auto`. */
  addProposal(p: Proposal, auto: boolean): void {
    this.putRecipe({ ...p, id: randomUUID(), enabled: true, auto, origin: 'taught', createdAt: this.deps.now() })
  }

  setRecipeEnabled(id: unknown, on: unknown): void {
    const r = this.recipes.find((x) => x.id === id)
    if (!r || typeof on !== 'boolean') return
    this.putRecipe({ ...r, enabled: on })
    // Choosing a tip means wanting its group: switching one on brings its group on with it.
    const g = groupOf(r.id)
    if (on && g && !this.settings.groups[g]) {
      this.save({ ...this.settings, groups: { ...this.settings.groups, [g]: true } })
      this.deps.emit()
    }
    this.reconfigure()
  }

  /** Taught and form routines go; a built-in goes back to how it ships. */
  deleteRecipe(id: unknown): void {
    const r = this.recipes.find((x) => x.id === id)
    if (!r) return
    this.deps.store.deleteRecipe(r.id)
    const builtin = BUILTIN_RECIPES.find((b) => b.id === r.id)
    this.recipes = builtin ? this.recipes.map((x) => (x.id === r.id ? builtin : x)) : this.recipes.filter((x) => x.id !== r.id)
    this.reconfigure()
    this.deps.emit()
  }

  private putRecipe(r: Recipe): void {
    this.deps.store.saveRecipe(r.id, r)
    this.recipes = this.recipes.some((x) => x.id === r.id) ? this.recipes.map((x) => (x.id === r.id ? r : x)) : [...this.recipes, r]
    this.deps.emit()
  }

  // ---- samples -----------------------------------------------------------------

  onSample(raw: SensorSample): void {
    if (raw.lidClosed === true) {
      this.wipe('lid_closed')
      return
    }
    if (!this.active()) return
    // Accessibility off means the sensor can't see the front window, so most triggers never fire and the
    // helper just looks quiet. Count consecutive off samples and surface a fixable problem after two, so a
    // flicker doesn't flap the message (proactive-health 5.1).
    this.a11yOff = raw.accessibility === false ? this.a11yOff + 1 : 0
    this.deps.routineFiles?.reloadIfStale()
    const now = this.deps.now()
    const sys = this.deps.system()
    this.events = raw.events ?? []
    // Checked again here: without the pact that names them, the site and scroll timing are dropped unread.
    const web = webFactsAllowed(this.settings)
    const sample: Sample = {
      at: now,
      app: raw.app ? { bundleId: raw.app.bundleId, name: raw.app.name } : null,
      title: raw.title,
      fullScreen: raw.fullScreen,
      keyIdleS: raw.keyIdleS,
      idleS: Math.min(raw.keyIdleS, sys.idleS),
      locked: sys.locked,
      mic: raw.mic ?? null,
      camera: raw.camera ?? null,
      eventNow: raw.events ? raw.events.some((e) => e.startAt <= now && now < e.endAt) : null,
      agentsWorking: this.agentsWorking(),
      scrollIdleS: web ? (raw.scrollIdleS ?? null) : null,
      domain: web && raw.app && BROWSER_SET.has(raw.app.bundleId) ? (raw.domain ?? null) : null,
    }
    const clock = localClock(now)
    const prev = this.classifier
    const prevApp = this.last?.app?.bundleId ?? null
    const rules = [...this.settings.rules, ...DEFAULT_RULES]
    this.classifier = classify(prev, sample, { rules, quietHours: this.settings.quietHours }, clock.minutes)
    this.last = sample
    const state = this.classifier.state
    // Habit memory gets the app and, for a browser, a watch-list label: never the title.
    this.deps.habits?.onSample(sample.app && !BLOCKED.has(sample.app.bundleId) ? { bundleId: sample.app.bundleId, name: sample.app.name, site: siteOf(sample.app.bundleId, sample.title) } : null, now)

    const events: TriggerEvent[] = []
    let distracted5 = false
    if (state !== prev.state) {
      this.forMin = 0
      events.push({ type: 'state', state, prev: prev.state, forMin: 0 })
    } else {
      const minutes = Math.floor((now - this.classifier.since) / 60_000)
      if (minutes > this.forMin) {
        this.forMin = minutes
        events.push({ type: 'state', state, prev: prev.state, forMin: minutes })
        distracted5 = state === 'distracted' && minutes === 5
      }
    }
    // Continuous use and coming back (D74). Only the front app and idle time; a blocked app is never remembered.
    const cat = categorize(sample, rules)
    const wellApp = sample.app && !BLOCKED.has(sample.app.bundleId) ? sample.app : null
    if (wellApp && (cat === 'work' || cat === 'agent')) this.workApp = wellApp
    // Feeds and long reads (D76), from timing, the site's name and the title already here. No page text.
    const feeds = this.settings.rules.flatMap((r) => (r.category === 'distracting' && r.domain ? [r.domain] : []))
    const reading = readingState(this.classifier.history, { feeds, isDistracting: (x) => categorize(x, rules) === 'distracting' })
    let feedMin: number | null = null
    if (reading === 'feed') {
      this.feedSince ??= now
      feedMin = Math.floor((now - this.feedSince) / 60_000)
    } else this.feedSince = null
    // Five minutes on a distracting site, or each new minute of steady scrolling on a feed: the cooldown keeps it to one an hour.
    if (distracted5 || (feedMin !== null && feedMin !== this.feedMin)) events.push({ type: 'feed', app: this.workApp ? showName(this.workApp.name) : null, bundleId: this.workApp?.bundleId ?? null })
    this.feedMin = feedMin ?? -1
    this.readingPage = reading === 'reading' && sample.domain !== null ? pageKey(sample.domain, sample.title) : null
    const page = tldrPage({ state: reading, domain: sample.domain, title: sample.title, webFacts: web, feeds }, this.tldrOffered)
    if (page && (this.tldrTry?.page !== page || now - this.tldrTry.at >= TLDR_RETRY_MS)) {
      this.tldrTry = { page, at: now }
      events.push({ type: 'reading', page })
    }
    // Unread messages (D83): a count from a messaging site's tab title, or a messaging app's Dock badge. Only the number.
    if (this.unreadWanted()) {
      const found = unreadNow({ domain: sample.domain ?? null, title: sample.domain ? sample.title : null, dock: raw.dock ?? null })
      const step = stepUnread(this.unread, now, found)
      this.unread = step.state
      if (step.offer) events.push({ type: 'unread', app: step.offer.source.label, count: step.offer.count, bundleId: step.offer.source.bundleId ?? null })
    }
    // Coursework in front (D84): the site's name from its domain, and a clock.
    const course = stepAssignment(this.assignment, now, web ? assignmentSite(sample.domain) : null)
    this.assignment = course.state
    if (course.event) events.push({ type: 'assignment', site: course.event.site, forMin: course.event.forMin })
    this.wellbeing = stepWellbeing(this.wellbeing, { at: now, idleS: sample.idleS, locked: sample.locked, app: wellApp, work: cat === 'work' || cat === 'agent' || state === 'focused' })
    const breakAt = breakMinutes(this.wellbeing, now)
    if (breakAt !== null && breakAt >= 1 && breakAt !== this.breakMin) events.push({ type: 'break_due', minutes: breakAt, offered: this.wellbeing.offered })
    this.breakMin = breakAt ?? -1
    const back = returnedNow(this.wellbeing, now)
    if (back) events.push({ type: 'returned', app: showName(back.name), bundleId: back.bundleId, awayMin: back.awayMin })
    if (sample.app && sample.app.bundleId !== prevApp) events.push({ type: 'app', bundleId: sample.app.bundleId })
    const edges = titleEdges(this.recipes, this.titles, sample.app, sample.title)
    this.titles = edges.now
    if (edges.started.length) events.push({ type: 'title', recipeIds: edges.started })
    if (clock.hhmm !== this.minute) {
      if (this.minute !== '') events.push({ type: 'time', hhmm: clock.hhmm, day: clock.day })
      this.minute = clock.hhmm
    }
    // A call starts or ends: the mic or a camera turns on or off (unknown readings change nothing).
    if (sample.mic !== null || sample.camera !== null) {
      const call = sample.mic === true || sample.camera === true
      if (this.inCall !== null && call !== this.inCall) events.push({ type: 'meeting', edge: call ? 'start' : 'end' })
      this.inCall = call
    }
    // Copying in one app and switching to another, over and over. Blocked apps never count.
    const looped = stepCopyLoop(this.copyLoop, { at: now, app: sample.app, copies: raw.copies ?? null }, BLOCKED)
    this.copyLoop = looped.state
    if (looped.loop) {
      events.push({ type: 'copyLoop', from: showName(looped.loop.from.name), to: showName(looped.loop.to.name), rounds: looped.loop.rounds })
      this.deps.habits?.onCopyLoop(looped.loop)
    }
    // A dialog nobody has answered, and a form that was being filled in and stopped. Blocked apps never count.
    const front = sample.app && !BLOCKED.has(sample.app.bundleId) ? sample.app.bundleId : null
    const dialogStep = stepDialog(this.dialog, { at: now, app: front, dialog: raw.dialog ?? null })
    this.dialog = dialogStep.state
    if (dialogStep.forMin !== null) events.push({ type: 'dialog', forMin: dialogStep.forMin })
    const formStep = stepForm(this.form, { at: now, app: front, title: sample.title, keyIdleS: raw.keyIdleS })
    this.form = formStep.state
    if (formStep.offer) events.push({ type: 'form' })
    // A copy that looks like a tracking number, date, address or error. Ignored unless the clipboard is on here too.
    if (raw.clip && front && this.sensorConfig().clipboard) events.push({ type: 'clip', kind: raw.clip.kind, text: raw.clip.text })
    // N minutes before an event: once per event and minute mark.
    for (const e of this.events) {
      const m = Math.ceil((e.startAt - now) / 60_000)
      if (m < 1 || m > 60) continue
      const key = `${e.startAt}:${m}`
      if (this.calendarFired.has(key)) continue
      this.calendarFired.add(key)
      events.push({ type: 'calendar', minutesBefore: m })
    }

    // Klip took the bubble away, so that says nothing about whether the user wanted it.
    if (this.nudge && (state === 'meeting' || this.helperBusy())) this.closeNudge('ignored', undefined, false)
    for (const e of events) this.fire(e)
    this.escalateWaiting(now)
    this.releaseHeld()
    this.habitOffer()
    this.deps.emit()
  }

  // ---- habit offers (D68) ---------------------------------------------------------

  /**
   * A habit offer, after the tips had their turn: only with no bubble up, in a natural pause, and
   * through `allowNudge` for the offer's own key, so the budget, quiet hours, the ladder, cooldown,
   * Pause, meetings and full screen all hold.
   */
  private habitOffer(): void {
    const h = this.deps.habits
    if (!h || this.nudge || this.details || !this.settings.helperId || !this.active()) return
    if (pauseGate(this.deps.now(), 'inference', { keyIdleS: this.last?.keyIdleS ?? 0, idleS: this.last?.idleS ?? 0, now: this.deps.now(), watching: false }) !== 'show') return
    const b = h.offer({ verdict: (key) => this.verdict(habitRecipe(key)), budget: dailyCap(this.settings.perDay, this.prefs) })
    if (b) this.showHabit(b)
  }

  private showHabit(b: HabitBubble): void {
    const now = this.deps.now()
    this.heldBack = null
    this.nudge = { id: `${b.key}:${now}`, recipeId: b.key, helperId: this.settings.helperId!, text: b.text, choices: [...b.choices], expiresAt: now + NUDGE_MS, why: b.view.whyLine, habit: b.view }
    this.nudgeChoices = []
    this.addRecent(this.nudge.id, b.text)
    this.outcome(b.key, 'shown')
    this.habitReact(b.key, 'shown')
    this.deps.habits?.shown(b.key)
    this.nudgeTimer = this.deps.setTimer(() => this.closeNudge('ignored'), NUDGE_MS)
  }

  private habitReact(key: string, reaction: Reaction): void {
    this.savePrefs(recordReaction(this.prefs, key, 'inference', reaction, localClock(this.deps.now())))
  }

  /**
   * The user's answer to the habit offer in the bubble `nudgeId`, from its buttons or the panel.
   * Run now and Make a Routine are taps; Never here also adds a Rules line; every answer feeds
   * preference memory's ladder (Never here as "Less often": the Rules line already keeps that place quiet).
   */
  answerHabitOffer(nudgeId: unknown, answer: unknown): Ok {
    const n = this.nudge
    if (!n?.habit || n.id !== nudgeId) return { ok: false, error: 'That offer has gone.' }
    this.markAnswered(n)
    if (answer !== 'accept' && answer !== 'later' && answer !== 'never' && answer !== 'dismiss') return { ok: false, error: 'Unknown answer.' }
    this.dropNudge()
    this.outcome(n.recipeId, answer === 'accept' ? 'tapped' : answer === 'later' ? 'later' : 'dismissed')
    this.habitReact(n.recipeId, answer === 'accept' ? 'tapped' : answer === 'later' ? 'later' : 'dismissed')
    const r = this.deps.habits?.answer(n.recipeId, answer) ?? { ok: false as const, error: 'Habit memory is off.' }
    if (answer === 'accept' && r.ok) this.deps.onHabitAccepted?.()
    this.deps.emit()
    return r
  }

  /** The menu-bar Pause (an hour, or until pressed again) is on. Habit memory logs nothing then. */
  isPaused(): boolean {
    return this.settings.pausedUntil !== null && this.settings.pausedUntil > this.deps.now()
  }

  /** The agent that nudges, or null. */
  helper(): string | null {
    return this.settings.helperId
  }

  /** A Klip helper finished a task: the `helper` agent trigger. */
  onHelperTaskEnded(helperId: string): void {
    if (!this.active() || !this.deps.helpers().some((h) => h.id === helperId)) return
    this.fire({ type: 'agent', agent: 'helper', event: 'stop' })
    this.deps.emit()
  }

  /** A signal from the user's own Claude Code or Codex session (phase C). */
  onSignal(s: AgentSignal): void {
    if (!this.active()) return
    const now = this.deps.now()
    const prior = this.lastSignal.get(s.pid)
    if (prior && prior.event === s.event && now - prior.at < SIGNAL_DEDUPE_MS) return
    if (s.event === 'session_end') this.lastSignal.delete(s.pid)
    else this.lastSignal.set(s.pid, { event: s.event, at: now })
    // Only a session that is waiting right now counts. Anything else it does (working, stopping, ending) means it isn't.
    if (s.event === 'waiting') {
      if (!this.waiting.has(s.pid)) this.waiting.set(s.pid, { agent: s.agent, since: this.deps.now(), bubbled: false })
    } else this.waiting.delete(s.pid)
    if (s.event === 'stop' || s.event === 'waiting') this.fire({ type: 'agent', agent: s.agent, event: s.event })
    this.deps.emit()
  }

  /**
   * Two minutes on, with the user in another app: one bubble for every agent that waits, not
   * one each (requirement 7.2 and 7.4). In a terminal or editor the user may be looking at the
   * agent already, so the bubble waits.
   */
  private escalateWaiting(now: number): void {
    const due = [...this.waiting.values()].some((w) => !w.bubbled && now - w.since >= WAITING_BUBBLE_MS)
    if (!due) return
    const front = this.last?.app?.bundleId
    if (front && (DEFAULT_POLICY.editorApps.includes(front) || DEFAULT_POLICY.blockedApps.includes(front))) return
    const all = [...this.waiting.values()]
    for (const w of all) w.bubbled = true
    this.fire({ type: 'agent', agent: all[0]!.agent, event: 'waiting', waitedMin: 2, count: all.length })
  }

  private agentsWorking(): number {
    return this.deps.helperTasksRunning() + (this.deps.signals?.working(this.deps.now()) ?? 0)
  }

  /** What an idle ghost needs to know before it strolls (shared/ambient.ts). Without a fresh read, it isn't sensing. */
  ambientFacts(): { level: ProactiveSettings['wander']; tipping: boolean; sensing: boolean; state: ActivityState; fullScreen: boolean; inCall: boolean; idleS: number } {
    const state = this.currentState()
    const sensing = this.active() && state !== 'unknown' && this.last !== null
    return { level: this.settings.wander, tipping: this.nudge !== null || this.details !== null, sensing, state, fullScreen: this.last?.fullScreen ?? false, inCall: this.inCall === true, idleS: sensing ? Math.min(this.last!.keyIdleS, this.deps.system().idleS) : 0 }
  }

  private helperBusy(): boolean {
    return this.deps.helpers().some((h) => h.id === this.settings.helperId && h.busy)
  }

  private currentState(): ActivityState {
    // No fresh sample: unknown, which nothing but time triggers may act on (fail closed).
    if (!this.last || this.deps.now() - this.last.at > STALE_MS) return 'unknown'
    return this.classifier.state
  }

  /** The next event under way or coming up, for {nextEventIn} and event links. Never its title. */
  private nextEvent(): CalendarEvent | null {
    const now = this.deps.now()
    return [...this.events].filter((e) => e.endAt > now).sort((a, b) => a.startAt - b.startAt)[0] ?? null
  }

  private matches(rs: readonly Recipe[], e: TriggerEvent): Recipe[] {
    const clock = localClock(this.deps.now())
    return matchRecipes(rs, e, { state: this.currentState(), localMinutes: clock.minutes, day: clock.day, dayOfMonth: Number(clock.date.slice(8, 10)), idleS: this.last?.idleS ?? 0, agentsWorking: this.agentsWorking() })
  }

  private allowed(r: Recipe, e?: TriggerEvent): boolean {
    return this.check(r, e).ok
  }

  private check(r: Recipe, e?: TriggerEvent): NudgeVerdict {
    const now = this.deps.now()
    // A routine file shows at most once a day (a wake can happen many times).
    if (r.origin === 'file' && this.deps.routineFiles && !this.deps.routineFiles.mayOffer(r.id, localClock(now).date)) return { ok: false, why: 'cooldown' }
    const verdict = this.verdict(r, e)
    if (!verdict.ok && worthSaying(verdict.why)) this.heldBack = { name: r.name, why: verdict.why, at: now }
    return verdict
  }

  /** The user's own Claude Code or Codex said it stopped or is waiting (agent-signal-reliability). */
  private agentFact(r: Recipe, e?: TriggerEvent): boolean {
    return isAgentFact(r, { agentSignal: e?.type === 'agent' && e.agent !== 'helper' })
  }

  private verdict(r: Recipe, e?: TriggerEvent): NudgeVerdict {
    const now = this.deps.now()
    const clock = localClock(now)
    return allowNudge(r, this.ledger, this.counters, this.prefs, this.settings, {
      now,
      localDate: clock.date,
      localMinutes: clock.minutes,
      state: this.currentState(),
      fullScreen: this.last?.fullScreen ?? false,
      desktopHeld: this.deps.desktopHeld(),
      helperBusy: this.helperBusy(),
      bubbleShowing: this.nudge !== null,
      inCall: this.inCall === true,
      graceUntil: this.graceUntil,
      focusActive: this.focus !== null,
      studyTitle: studyActive({ studyUntil: null, studyTerms: this.settings.studyTerms }, now, this.last?.title ?? null),
      agentWaiting: this.waiting.size > 0,
      agentSignal: e?.type === 'agent' && e.agent !== 'helper',
    })
  }

  private gate(heldAt: number, r: Recipe, e?: TriggerEvent): 'show' | 'hold' | 'drop' {
    const fact = this.agentFact(r, e)
    // Without a fresh sample Klip can't tell whether the user is typing: an agent fact shows rather than wait forever.
    if (fact && this.currentState() === 'unknown') return this.deps.now() - heldAt >= AGENT_HOLD_MS ? 'drop' : 'show'
    return pauseGate(heldAt, signalOf(r), { keyIdleS: this.last?.keyIdleS ?? 0, idleS: this.last?.idleS ?? 0, now: this.deps.now(), watching: this.classifier.state === 'distracted' }, fact ? AGENT_HOLD_MS : HOLD_MS)
  }

  /** Keep `r` for later: a fact replaces a guess, never the reverse. */
  private hold(r: Recipe, e: TriggerEvent, why: HeldWhy): void {
    const now = this.deps.now()
    this.heldBack = { name: r.name, why, at: now }
    if (!this.held || signalRank(signalOf(r)) > signalRank(signalOf(this.held.recipe))) this.held = { recipe: r, event: e, at: now }
    // An agent fact may arrive with no sensor running, so it can't count on the next sample to release it.
    if (this.agentFact(this.held.recipe, this.held.event) && this.heldTimer === null) this.heldTimer = this.deps.setTimer(() => this.retryHeld(), HELD_RETRY_MS)
  }

  private retryHeld(): void {
    this.heldTimer = null
    if (!this.held || !this.active()) return
    this.releaseHeld()
    if (this.held && this.heldTimer === null) this.heldTimer = this.deps.setTimer(() => this.retryHeld(), HELD_RETRY_MS)
    this.deps.emit()
  }

  private fire(e: TriggerEvent): void {
    const mine = [...this.recipes, ...(this.deps.routineFiles?.recipes() ?? [])]
    for (const r of this.matches(this.focus ? [...mine, FOCUS_DRIFT] : mine, e)) {
      const v = this.check(r, e)
      if (!v.ok) {
        // A busy moment or a short absence delays "your agent finished"; it doesn't lose it.
        if (this.agentFact(r, e) && WAIT_FOR.has(v.why) && worthSaying(v.why)) this.hold(r, e, v.why)
        continue
      }
      if (showsBubble(r) && attentionOf(r) === 'bubble' && this.gate(this.deps.now(), r, e) !== 'show') {
        this.hold(r, e, 'typing')
        continue
      }
      this.runRecipe(r, e)
    }
  }

  /** Show the held bubble if a pause has come and its reason still stands. */
  private releaseHeld(): void {
    const h = this.held
    if (!h) return
    const decision = this.gate(h.at, h.recipe, h.event)
    if (decision === 'hold') return
    const e = h.event
    if (decision === 'show' && this.agentFact(h.recipe, e)) {
      // Still busy or away: keep waiting, up to AGENT_HOLD_MS (the gate drops it after that).
      const v = this.check(h.recipe, e)
      if (!v.ok && WAIT_FOR.has(v.why)) return
      this.held = null
      if (v.ok) this.runRecipe(h.recipe, e)
      return
    }
    this.held = null
    // Still on the same long read, still scrolling the feed: otherwise the moment has passed.
    const still = e.type === 'state' ? e.state === this.currentState() : e.type === 'reading' ? this.readingPage === e.page : e.type === 'feed' ? this.feedSince !== null || this.currentState() === 'distracted' : true
    const standing = still && this.matches([h.recipe], e).length > 0
    if (decision === 'show' && standing && this.allowed(h.recipe, e)) this.runRecipe(h.recipe, h.event)
  }

  private stepContext(tapped: boolean, r: Pick<Recipe, 'auto'>) {
    return { tapped, recipeAuto: r.auto, homeDir: this.deps.steps?.homeDir ?? '/nonexistent', knownShortcuts: this.deps.steps?.knownShortcuts() ?? [], eventLink: this.nextEvent()?.link ?? null }
  }

  /** Whether a choice can be offered at all: never one that would be refused on tap. */
  private offerable(then: ChoiceStep | null): boolean {
    if (then === null || then.do === 'mood' || then.do === 'timer') return true
    if (then.do === 'task' || then.do === 'glance' || then.do === 'show') return Boolean(this.settings.helperId && this.deps.offRecord?.available(this.settings.helperId))
    if (then.do === 'routine') return Boolean(this.settings.helperId && this.deps.offRecord?.available(this.settings.helperId) && this.deps.routineFiles?.has(then.id))
    if (!this.deps.steps) return false
    return evaluateStep(then, DEFAULT_POLICY, this.stepContext(true, { auto: false })).decision !== 'deny'
  }

  private runRecipe(r: Recipe, e: TriggerEvent): void {
    let say: { text: string; choices: Offer[] } | null = null
    const asks: Offer[] = []
    const now: Exclude<Step, { do: 'say' }>[] = []
    let blocked = false
    for (const raw of r.steps) {
      if (raw.do === 'say') {
        say = { text: raw.text, choices: (raw.choices ?? []).flatMap((c) => (c.then === null ? [c] : withPrevious(c.then, e).map((then) => ({ label: c.label, then })))).filter((c) => this.offerable(c.then)) }
        continue
      }
      const filled = withPrevious(raw, e)[0]
      if (!filled) continue
      const step = filled as Exclude<Step, { do: 'say' }>
      const v = evaluateStep(step, DEFAULT_POLICY, this.stepContext(false, r))
      if (v.decision === 'deny') blocked = true
      else if (v.decision === 'ask') {
        if (this.offerable(step)) asks.push({ label: choiceLabel(step), then: step })
      } else now.push(step)
    }
    // A routine that names an error says which one, or says nothing (error-nudge-names-the-error).
    // The kind comes from Klip's fixed list; the title and the clip never reach the bubble.
    const naming = say !== null && say.text.includes('{error}')
    const kind = naming ? errorKindOf(e.type === 'clip' ? e.text : e.type === 'title' ? (this.last?.title ?? null) : null) : null
    if (naming && !kind) return
    const attention = attentionOf(r)
    // A hidden helper still nudges: it pops up in the corner for the bubble, like the paperclip did.
    const bubble = Boolean(say || asks.length) && attention === 'bubble'
    for (const step of now) this.runStep(step)
    if (blocked) this.outcome(r.id, 'blocked')
    const loop = e.type === 'copyLoop' ? { from: e.from, to: e.to, rounds: e.rounds } : {}
    const agentName = e.type === 'agent' ? (e.count !== undefined && e.count > 1 ? `${e.count} agents` : AGENT_NAMES[e.agent]) : undefined
    const working = this.agentsWorking()
    const back = e.type === 'returned' ? { app: e.app, working: working > 0 ? `, with ${working === 1 ? 'an agent' : `${working} agents`} working` : '' } : e.type === 'feed' && e.app !== null ? { app: e.app } : e.type === 'unread' ? { app: e.app, count: unreadWords(e.count) } : e.type === 'assignment' ? { site: e.site } : {}
    const vars = { agent: agentName, nextEventIn: this.nextEventIn(), shortcut: e.type === 'klip' ? this.shortcutFor(e.event) : undefined, minutes: e.type === 'break_due' ? e.minutes : undefined, error: kind?.words, ...loop, ...back }
    const text = say ? renderSay(say.text, vars) : r.name
    // {clip} in a prompt becomes what was copied, quoted as data; without a clip it is removed.
    // {app} and {site} name a messaging app or coursework site from Klip's own lists (D83, D84), never from the page.
    const clip = e.type === 'clip' ? { kind: e.kind, text: e.text } : null
    const named = (p: string) => (e.type === 'unread' || e.type === 'assignment' ? renderSay(p, { app: e.type === 'unread' ? e.app : undefined, site: e.type === 'assignment' ? e.site : undefined }) : p)
    // {about} becomes what Klip knows about you (About you), but ONLY in the form-fill recipe's
    // prompt; no other task's prompt ever carries it (about-you requirement 4.2).
    const about = r.id === 'builtin-unfinished-form' ? aboutBlock(this.deps.aboutMe?.() ?? EMPTY_ABOUT) : ''
    // The stored prompt holds " {about}" (no line break, so it passes recipe validation); on fill,
    // a non-empty block is set off with blank lines, and an empty one leaves no dangling marker.
    const withAbout = (p: string) => p.split(' {about}').join(about ? `\n\n${about}` : '').split('{about}').join(about ? `\n\n${about}` : '')
    const withClip = (o: Offer): Offer => (o.then?.do === 'task' ? { ...o, then: { ...o.then, prompt: withAbout(named(fillClip(o.then.prompt, clip))) } } : o.then?.do === 'glance' ? { ...o, then: { ...o.then, question: named(fillClip(o.then.question, clip)) } } : o)
    // A label may name the app too ("Back to Code"); one that grows too long says "Go back".
    const label = (o: Offer): Offer => {
      const l = renderSay(o.label, vars)
      return { ...o, label: l.length <= RECIPE_LIMITS.choiceLabel && !/\{\w+\}/.test(l) ? l : 'Go back' }
    }
    if (bubble) this.showNudge(r, text, [...asks, ...(say?.choices ?? [])].slice(0, 3).map(withClip).map(label), e)
    else if (!blocked) {
      if (say && attention === 'ambient') this.showCue(text)
      this.outcome(r.id, 'ran')
    }
  }

  /** Klip's own windows opened or stopped, the long way or by shortcut. Counts only; the third time the long way, a tip may follow. */
  onKlipUse(teach: Teach, how: How): void {
    if (!this.active()) return
    this.uses = recordUse(this.uses, teach, how)
    if (how === 'long' && shouldTeach(this.uses, teach) && this.shortcutFor(EVENT_OF[teach])) this.fire({ type: 'klip', event: EVENT_OF[teach] })
    this.deps.emit()
  }

  /** The shortcut a tip names, as macOS writes it; undefined if it isn't registered, so nothing is taught that doesn't work. */
  private shortcutFor(event: Extract<TriggerEvent, { type: 'klip' }>['event']): string | undefined {
    const s = this.deps.shortcuts?.()
    const key = event === 'panel_clicks' ? s?.panel : event === 'hide_menu' ? s?.hideAll : s?.stopAll
    return key ? formatAccelerator(key) : undefined
  }

  private nextEventIn(): string | undefined {
    const n = this.nextEvent()
    if (!n) return undefined
    const m = Math.max(0, Math.ceil((n.startAt - this.deps.now()) / 60_000))
    return m === 0 ? 'now' : `${m} minute${m === 1 ? '' : 's'}`
  }

  /** Run an allowed step. Steps outside Klip run in the background; failures are logged as codes. */
  private runStep(step: Exclude<Step, { do: 'say' }>): void {
    if (step.do === 'mood') this.setMood(step.mood)
    else if (step.do === 'timer') this.startTimer(step.minutes)
    else if ((step.do === 'open' || step.do === 'shortcut') && this.deps.steps) {
      void this.deps.steps.run(step as Runnable, this.nextEvent()?.link ?? null).catch(() => this.deps.log('step_failed'))
    }
  }

  // ---- the bubble ----------------------------------------------------------------

  private showNudge(r: Recipe, text: string, choices: Offer[], e?: TriggerEvent): void {
    const now = this.deps.now()
    this.heldBack = null
    // Once per page, whatever the answer.
    if (e?.type === 'reading') this.tldrOffered = markTldr(this.tldrOffered, e.page)
    if (r.when.on === 'form') this.form = { ...this.form, offered: true }
    if (r.when.on === 'break_due') this.wellbeing = markBreakOffered(this.wellbeing, r.id)
    if (r.when.on === 'returned') this.wellbeing = returnShown(this.wellbeing)
    this.nudge = { id: `${r.id}:${now}`, recipeId: r.id, helperId: this.settings.helperId!, text, choices: choices.map((c) => c.label), expiresAt: now + NUDGE_MS, why: describeTrigger(r.when) }
    this.nudgeChoices = choices
    this.addRecent(this.nudge.id, text)
    if (r.origin === 'file') this.deps.routineFiles?.markOffered(r.id, localClock(now).date)
    this.outcome(r.id, 'shown')
    this.nudgeTimer = this.deps.setTimer(() => this.closeNudge('ignored'), NUDGE_MS)
  }

  private showCue(text: string): void {
    const now = this.deps.now()
    if (this.cueTimer !== null) this.deps.clearTimer(this.cueTimer)
    this.cue = { helperId: this.settings.helperId!, text }
    this.addRecent(`cue:${now}`, text)
    this.cueTimer = this.deps.setTimer(() => {
      this.cue = null
      this.cueTimer = null
      this.deps.emit()
    }, MOOD_MS)
  }

  private addRecent(id: string, text: string): void {
    this.recent = [{ id, at: this.deps.now(), text }, ...this.recent].slice(0, MAX_RECENT)
  }

  /** Development aid only (KIROGO_CAPTURE_NUDGE): show a bubble as if a routine fired. Not counted. */
  previewNudge(text: string, habit?: HabitOfferView, labels?: readonly string[]): void {
    const helperId = this.settings.helperId ?? this.deps.helpers()[0]?.id ?? null
    if (!helperId) return
    const now = this.deps.now()
    // A habit bubble's look, for the dev capture: its buttons go nowhere (the offer isn't the current one).
    const choices = habit ? ['Run now', 'Not now', 'Never here'] : labels?.length ? labels.slice(0, 3) : ['Not now']
    this.nudge = { id: `preview:${now}`, recipeId: 'preview', helperId, text, choices, expiresAt: now + NUDGE_MS, why: habit?.whyLine ?? '', ...(habit ? { habit } : {}) }
    this.nudgeChoices = choices.map((label) => ({ label, then: null }))
    this.deps.emit()
  }

  choose(nudgeId: unknown, index: unknown): void {
    const n = this.nudge
    if (n && n.id === nudgeId) this.markAnswered(n)
    if (n?.habit && n.id === nudgeId) {
      if (index === 0 || index === 1 || index === 2) this.answerHabitOffer(nudgeId, (['accept', 'later', 'never'] as const)[index])
      return
    }
    if (!n || n.id !== nudgeId || typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= this.nudgeChoices.length) return
    const then = this.nudgeChoices[index]!.then
    if (this.asksFirst(then)) {
      this.dropNudge()
      this.openDetails(n, then, index)
      this.deps.emit()
      return
    }
    // A choice that only closes the bubble (a stored "Not now") isn't a yes. On a break, Done (a mood) is.
    const isBreak = this.recipes.find((x) => x.id === n.recipeId)?.when.on === 'break_due'
    this.closeNudge(then && (then.do !== 'mood' || isBreak) ? 'tapped' : 'later', index)
    if (then && isBreak && then.do === 'timer') {
      // "In 10 min": the same offer comes back, not a timer bubble.
      this.wellbeing = snoozeBreak(this.wellbeing, n.recipeId, this.deps.now(), then.minutes)
      this.outcome(n.recipeId, 'ran')
    } else if (then) {
      if (isBreak && then.do === 'mood') this.wellbeing = tookBreak(this.wellbeing, this.deps.now())
      this.tapped(n.recipeId, n.helperId, then)
    }
    this.deps.emit()
  }

  /** A task that waits for the user's direction first: it has a placeholder, they haven't skipped the box, and it would be allowed. */
  private asksFirst(then: ChoiceStep | null): then is Extract<ChoiceStep, { do: 'task' | 'glance' | 'routine' }> {
    if (!then || (then.do !== 'task' && then.do !== 'glance' && then.do !== 'routine') || then.ask === undefined) return false
    // A routine file's blanks are its own questions, so they're always asked. A tip's "anything I should know?" only when the user wants it.
    if ((then.do !== 'routine' && !this.settings.askDetails) || !this.deps.details) return false
    return evaluateStep(then, DEFAULT_POLICY, this.stepContext(true, { auto: false })).decision === 'allow'
  }

  private openDetails(n: NudgeView, then: Extract<ChoiceStep, { do: 'task' | 'glance' | 'routine' }>, choice: number): void {
    this.dropDetails(false)
    const now = this.deps.now()
    const req: DetailsRequest = { id: `details:${n.id}`, helperId: n.helperId, context: n.text, placeholder: then.ask!, expiresAt: now + DETAILS_MS }
    this.details = { req, recipeId: n.recipeId, then, choice, timer: this.deps.setTimer(() => this.cancelDetails(req.id), DETAILS_MS) }
    this.deps.details?.open()
  }

  /**
   * "Run it now" on a routine file, from the panel. The user's click is the tap; the file must be
   * the exact text they approved. It works with the proactive assistant off, on any agent that can run unsaved.
   */
  runRoutineFile(id: unknown, answers: unknown): Ok & { helperId?: string } {
    if (typeof id !== 'string') return { ok: false, error: 'Unknown scheduled routine.' }
    const text = typeof answers === 'string' ? answers.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/g, '').slice(0, MAX_DETAILS_CHARS) : ''
    const run = this.deps.routineFiles?.prompt(id, text, localClock(this.deps.now()).date) ?? null
    if (!run) return { ok: false, error: 'Review and approve this scheduled routine first.' }
    const helperId = this.settings.helperId ?? this.deps.helpers()[0]?.id ?? null
    if (!helperId || !this.deps.offRecord?.available(helperId)) return { ok: false, error: 'This agent’s AI app can’t run a scheduled routine without saving the chat. Pick another in Settings → Agent.' }
    if (this.deps.helpers().some((h) => h.id === helperId && h.busy)) return { ok: false, error: 'The agent is busy. Try again when it finishes.' }
    const started = this.deps.offRecord.start(helperId, run.display, run.prompt, { glance: run.glance, show: true, run: { routine: recipeIdOf(id), why: 'manual' } })
    return started ? { ok: true, helperId } : { ok: false, error: 'Klip couldn’t start the scheduled routine. Check that Klip is set up, and that it can see your screen (Settings → This Mac) if it looks at it.' }
  }

  /** The user's direction. Empty is fine: the tip starts as it is. Checked here, never trusted from the renderer. */
  submitDetails(id: unknown, text: unknown): Ok {
    const d = this.details
    if (!d || d.req.id !== id) return { ok: false, error: 'That offer has expired.' }
    if (typeof text !== 'string' || text.length > MAX_DETAILS_CHARS) return { ok: false, error: `Keep it under ${MAX_DETAILS_CHARS} characters.` }
    // eslint-disable-next-line no-control-regex
    const direction = text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u2028\u2029]/g, '').trim()
    this.dropDetails(true)
    this.outcome(d.recipeId, 'tapped', d.choice)
    this.tapped(d.recipeId, d.req.helperId, d.then, direction)
    this.deps.emit()
    return { ok: true }
  }

  /** Esc, a click elsewhere or time running out: the same as Not now. */
  cancelDetails(id?: unknown): void {
    const d = this.details
    if (!d || (id !== undefined && d.req.id !== id)) return
    this.dropDetails(true)
    this.outcome(d.recipeId, 'later', d.choice)
    this.deps.emit()
  }

  /** Forget the pending offer; `close` also puts the box away. */
  private dropDetails(close: boolean): void {
    const d = this.details
    if (!d) return
    this.details = null
    if (d.timer !== null) this.deps.clearTimer(d.timer)
    if (close) this.deps.details?.close()
  }

  private tapped(recipeId: string, helperId: string, then: ChoiceStep, direction = ''): void {
    const v = evaluateStep(then, DEFAULT_POLICY, this.stepContext(true, { auto: false }))
    if (v.decision !== 'allow') {
      this.outcome(recipeId, 'blocked')
      return
    }
    if (then.do === 'routine') {
      const run = this.deps.routineFiles?.prompt(then.id, direction, localClock(this.deps.now()).date) ?? null
      const started = run ? (this.deps.offRecord?.start(helperId, run.display, run.prompt, { glance: run.glance, show: true, run: { routine: recipeIdOf(then.id), why: 'schedule' } }) ?? false) : false
      this.outcome(recipeId, started ? 'ran' : 'failed')
      return
    }
    if (then.do === 'show') {
      const study = groupOf(recipeId) === 'study' || studyActive({ studyUntil: null, studyTerms: this.settings.studyTerms }, this.deps.now(), this.last?.title ?? null)
      const prompt = study ? teachPrompt(then.topic) : showPrompt(then.topic)
      const started = this.deps.offRecord?.start(helperId, `Show me: ${then.topic}`, prompt, { glance: true, show: true, marks: true }) ?? false
      this.outcome(recipeId, started ? 'ran' : 'failed')
      return
    }
    if (then.do === 'task' || then.do === 'glance') {
      const glance = then.do === 'glance'
      const note = direction ? `\n\nWhat I'd like: ${direction}` : ''
      const display = glance ? `About my screen: ${then.question}${direction ? ` (${direction})` : ''}` : `${then.prompt}${direction ? ` (${direction})` : ''}`
      const prompt = glance ? `Glance: look at the screen once with observe_screen(include_screenshot=true), then answer in one to three short sentences from what you see. Don’t say there’s an error or a problem unless you can quote it from the screen. Glance only looks.\n\nQuestion: ${then.question}${note}` : `${then.prompt}${note}`
      const started = this.deps.offRecord?.start(helperId, display, prompt, { glance }) ?? false
      this.outcome(recipeId, started ? 'ran' : 'failed')
      return
    }
    this.runStep(then)
    this.outcome(recipeId, 'ran')
  }

  dismiss(nudgeId: unknown, how?: unknown): void {
    const n = this.nudge
    if (!n || n.id !== nudgeId) return
    this.markAnswered(n)
    if (n.habit) {
      this.answerHabitOffer(nudgeId, how === 'never' ? 'never' : how === 'less' ? 'dismiss' : 'later')
      return
    }
    const never = how === 'never'
    this.closeNudge(never || how === 'less' ? 'dismissed' : 'later', undefined, !never)
    if (never) this.react(n.recipeId, 'never')
    this.deps.emit()
  }

  private markAnswered(n: NudgeView): void {
    this.answered = { helperId: n.helperId, at: this.deps.now() }
  }

  /** The user answered this helper's bubble a moment ago: a click on the helper now is the tail of that answer. */
  justAnswered(helperId: string): boolean {
    const a = this.answered
    return a !== null && a.helperId === helperId && this.deps.now() - a.at < ANSWER_SETTLE_MS
  }

  /** Take the bubble down without recording how it ended (its outcome comes later). */
  private dropNudge(): void {
    this.nudge = null
    this.nudgeChoices = []
    if (this.nudgeTimer !== null) this.deps.clearTimer(this.nudgeTimer)
    this.nudgeTimer = null
  }

  private closeNudge(outcome: Outcome, choice?: number, counts = true): void {
    const n = this.nudge
    if (!n) return
    this.nudge = null
    this.nudgeChoices = []
    if (this.nudgeTimer !== null) this.deps.clearTimer(this.nudgeTimer)
    this.nudgeTimer = null
    this.outcome(n.recipeId, outcome, choice, counts)
    // A habit offer left to time out is the user's "ignored"; one Klip took away says nothing.
    if (n.habit && outcome === 'ignored' && counts) {
      this.habitReact(n.recipeId, 'ignored')
      this.deps.habits?.answer(n.recipeId, 'ignored')
    }
    this.deps.emit()
  }

  private setMood(mood: ProactiveMood): void {
    if (this.moodTimer !== null) this.deps.clearTimer(this.moodTimer)
    this.mood = { mood, until: this.deps.now() + MOOD_MS }
    this.moodTimer = this.deps.setTimer(() => {
      this.mood = null
      this.moodTimer = null
      this.deps.emit()
    }, MOOD_MS)
  }

  private startTimer(minutes: number): void {
    if (this.timer) this.deps.clearTimer(this.timer.handle)
    const handle = this.deps.setTimer(() => {
      this.timer = null
      // The user asked for it, so it shows outside the daily budget, but not over another bubble or in a call.
      if (!this.nudge && this.currentState() !== 'meeting' && this.settings.helperId) {
        const now = this.deps.now()
        this.nudge = { id: `timer:${now}`, recipeId: 'timer', helperId: this.settings.helperId, text: `${minutes} minutes are up.`, choices: [], expiresAt: now + NUDGE_MS, why: 'You started this timer.' }
        this.nudgeChoices = []
        this.nudgeTimer = this.deps.setTimer(() => this.closeNudge('ignored'), NUDGE_MS)
      }
      this.deps.emit()
    }, minutes * 60_000)
    this.timer = { endsAt: this.deps.now() + minutes * 60_000, minutes, handle }
  }

  /** A reaction goes in preference memory. Timers and previews aren't routines, so they don't count. */
  private react(recipeId: string, reaction: Reaction): void {
    const r = this.recipes.find((x) => x.id === recipeId)
    if (r) this.savePrefs(recordReaction(this.prefs, r.id, signalOf(r), reaction, localClock(this.deps.now())))
  }

  private outcome(recipeId: string, outcome: Outcome, choice?: number, counts = true): void {
    const now = this.deps.now()
    const trigger = this.recipes.find((x) => x.id === recipeId)?.when.on ?? 'time'
    const r = recordOutcome(this.ledger, this.counters, { at: now, recipeId, trigger, outcome, ...(choice !== undefined ? { choice } : {}) }, localClock(now).date)
    this.ledger = r.ledger
    if (JSON.stringify(r.counters) !== JSON.stringify(this.counters)) {
      this.counters = r.counters
      this.deps.store.set('proactiveCounters', this.counters)
    }
    if (counts && (outcome === 'shown' || outcome === 'tapped' || outcome === 'later' || outcome === 'dismissed' || outcome === 'ignored')) this.react(recipeId, outcome)
  }

  // ---- the wipe (section 8.6) ----------------------------------------------------

  /**
   * Synchronous. Drops every piece of proactive context. Each step runs in its own try,
   * so one failure never skips the next; if any fails, proactive mode turns off.
   */
  wipe(reason: WipeReason): void {
    let failed = false
    const step = (fn: () => void) => {
      try {
        fn()
      } catch {
        failed = true
      }
    }
    // 1. The bubble, its timer, the mood and the routine timer.
    step(() => {
      for (const h of [this.nudgeTimer, this.moodTimer, this.cueTimer, this.timer?.handle]) if (h !== null && h !== undefined) this.deps.clearTimer(h)
      this.nudge = null
      this.nudgeChoices = []
      this.nudgeTimer = null
      this.dropDetails(true)
      this.endFocus(false)
      this.held = null
      if (this.heldTimer !== null) this.deps.clearTimer(this.heldTimer)
      this.heldTimer = null
      this.lastSignal = new Map()
      this.waiting = new Map()
      this.cue = null
      this.cueTimer = null
      this.recent = []
      this.mood = null
      this.moodTimer = null
      this.timer = null
    })
    // 2. Off-the-record chats: cancel, end the CLI, drop messages, delete the folder.
    step(() => this.deps.offRecord?.wipe())
    // 2b. Habit memory's own memory (the front app, the switch trail, pending signals). Its log is not context and stays.
    step(() => this.deps.habits?.dropMemory())
    // 3. Classifier state, the last sample, calendar and call memory, title memory and the ledger.
    step(() => {
      this.classifier = EMPTY_CLASSIFIER
      this.last = null
      this.events = []
      this.inCall = null
      this.calendarFired = new Set()
      this.copyLoop = EMPTY_COPY_LOOP
      this.dialog = EMPTY_DIALOG
      this.form = EMPTY_FORM
      this.wellbeing = EMPTY_WELLBEING
      this.breakMin = -1
      this.workApp = null
      this.feedSince = null
      this.feedMin = -1
      this.unread = UNREAD_START
      this.assignment = NO_ASSIGNMENT
      this.tldrOffered = []
      this.tldrTry = null
      this.readingPage = null
      this.heldBack = null
      this.uses = NO_USE
      this.titles = new Set()
      this.forMin = 0
      this.minute = ''
      this.ledger = []
    })
    // 4. The sensor helper, so it holds no sample either; agent signals and their spool files.
    step(() => this.deps.sensors.stop())
    step(() => {
      this.deps.signals?.stop()
      this.deps.signals?.wipe()
    })
    // 5. Remember when, and tell the renderers so they drop their copies.
    step(() => {
      if (this.retryTimer !== null) this.deps.clearTimer(this.retryTimer)
      this.retryTimer = null
      this.lastWipe = { at: this.deps.now(), reason }
      // "Wipe now" forgets and carries on; the others wait for unlock, wake or lid open.
      this.suspended = reason !== 'user' && restartsAfter(reason)
      if (reason === 'lid_closed' && this.settings.on) this.retryTimer = this.deps.setTimer(() => this.resume(), LID_RETRY_MS)
    })
    if (failed) {
      this.wipeProblem = 'Klip couldn’t finish wiping, so proactive mode turned off.'
      this.deps.log('wipe_failed')
      if (this.settings.on) this.save({ ...this.settings, on: false })
    } else if (reason === 'user') this.start()
    this.deps.emit()
  }

  /** After resume, unlock or lid open: sense again, starting from nothing. */
  resume(): void {
    if (this.retryTimer !== null) this.deps.clearTimer(this.retryTimer)
    this.retryTimer = null
    if (!this.suspended) return
    this.suspended = false
    this.graceUntil = this.deps.now() + WAKE_GRACE_MS
    this.start()
    this.deps.emit()
  }

  // ---- view ----------------------------------------------------------------------

  view(): ProactiveView {
    const now = this.deps.now()
    const date = localClock(now).date
    const helperId = this.settings.helperId
    return {
      settings: this.settings,
      state: this.currentState(),
      lastSampleAt: this.last?.at ?? null,
      heldBack: this.heldBack,
      nudge: this.nudge,
      cue: this.cue,
      recent: this.recent,
      learned: this.learned(date),
      dailyCap: dailyCap(this.settings.perDay, this.prefs),
      capDrop: this.prefs.capDrop,
      mood: this.mood && this.mood.until > now ? this.mood.mood : null,
      recipes: this.recipes.map((r) => this.routineView(r, date)),
      timer: this.timer ? { endsAt: this.timer.endsAt, minutes: this.timer.minutes } : null,
      offRecord: this.deps.offRecord?.all() ?? {},
      offRecordAvailable: Boolean(helperId && this.deps.offRecord?.available(helperId)),
      cards: this.deps.cards?.() ?? [],
      hooks: this.deps.hooks?.() ?? NO_HOOKS,
      agentsWorking: this.deps.signals?.working(now) ?? 0,
      lastWipe: this.lastWipe,
      problem: this.wipeProblem ?? (this.a11yOff >= 2 ? 'Proactive can’t see which window you’re in: Klip needs Accessibility.' : null) ?? this.deps.sensors.problem(),
      sensing: this.deps.sensors.running(),
      shownToday: shownToday(this.counters, date),
      details: this.details?.req ?? null,
      focus: this.focus ? { endsAt: this.focus.endsAt, minutes: this.focus.minutes } : null,
      routineFiles: this.deps.routineFiles?.views(date) ?? [],
      routineFilesDir: this.deps.routineFiles?.dir ?? null,
    }
  }

  private learned(date: string): LearnedView[] {
    return this.recipes.flatMap((r) => {
      const line = learnedLine(this.prefs, r.id, date)
      const p = this.prefs.routines[r.id]
      return line && p ? [{ id: r.id, name: r.name, line, tapRate: p.shown > 0 ? Math.round((p.tapped / p.shown) * 100) : null }] : []
    })
  }

  private routineView(r: Recipe, date: string): RoutineView {
    const mine = this.ledger.filter((e) => e.recipeId === r.id)
    const fired = mine.filter((e) => e.outcome === 'shown' || e.outcome === 'ran').at(-1)
    const count = (o: Outcome) => mine.filter((e) => e.outcome === o).length
    // A step that can never run: a Shortcut that isn't on this Mac, or a blocked app. Event links depend on the calendar, so they don't count.
    const steps = r.steps.flatMap((s) => (s.do === 'say' ? (s.choices ?? []).flatMap((c) => (c.then ? [c.then] : [])) : [s]))
    const ctx = this.stepContext(true, r)
    const bad = this.deps.steps ? steps.find((s) => !(s.do === 'open' && s.target.kind === 'eventLink') && evaluateStep(s, DEFAULT_POLICY, ctx).decision === 'deny') : undefined
    return {
      recipe: r,
      lines: describeRecipe(r),
      lastFired: fired?.at ?? null,
      snoozed: isResting(this.prefs, r.id, date),
      rest: isResting(this.prefs, r.id, date) ? learnedLine(this.prefs, r.id, date) : null,
      problem: bad ? `${describeStep(bad, r)}: can’t run on this Mac.` : null,
      sinceWipe: { shown: count('shown'), tapped: count('tapped'), dismissed: count('dismissed') },
    }
  }
}

/**
 * A step with the "previous app" stand-in, filled from a welcome back or a feed's last work app.
 * Anywhere else, or with no such app, the step is dropped. Other steps pass through.
 */
function withPrevious<S extends ChoiceStep>(s: S, e: TriggerEvent): S[] {
  if (s.do !== 'open' || s.target.kind !== 'app' || s.target.bundleId !== PREVIOUS_APP) return [s]
  const bundleId = e.type === 'returned' ? e.bundleId : e.type === 'feed' ? e.bundleId : null
  return bundleId ? [{ ...s, target: { kind: 'app', bundleId } }] : []
}

/** The button for a step that needs a tap. */
function choiceLabel(s: ChoiceStep): string {
  switch (s.do) {
    case 'open':
      return s.target.kind === 'eventLink' ? 'Join' : 'Open'
    case 'shortcut':
      return 'Run it'
    case 'task':
      return 'Ask'
    case 'glance':
      return 'Look'
    case 'routine':
      return 'Run it'
    default:
      return 'OK'
  }
}

/** A stored built-in keeps the user's switch, but not words that have since been rewritten. */
function withCurrentWords(r: Recipe): Recipe {
  const fresh = BUILTIN_RECIPES.find((b) => b.id === r.id)
  // The trigger and cooldown come too: Doomscroll moved from a state to the feed trigger (D76).
  return fresh && r.origin === 'builtin' && r.steps.some((s) => s.do === 'say' && RETIRED_TEXT.has(s.text)) ? { ...r, when: fresh.when, conditions: fresh.conditions, steps: fresh.steps, cooldownMin: fresh.cooldownMin } : r
}

/** Built-in routines, with any the user stored replacing or adding to them. Bad rows are skipped. */
function loadRecipes(bodies: unknown[], log: (code: string) => void): Recipe[] {
  const byId = new Map(BUILTIN_RECIPES.map((r) => [r.id, r]))
  for (const b of bodies) {
    try {
      const r = parseRecipe(b)
      if (RETIRED_IDS.has(r.id)) continue
      byId.set(r.id, withCurrentWords(r))
    } catch {
      log('recipe_invalid')
    }
  }
  return [...byId.values()]
}

/**
 * The recipe a habit offer is judged as by `allowNudge`: a bubble, an inference, no group, so the
 * daily budget, quiet hours, grace, the ladder and wrong-time learning apply to it by its own key.
 */
function habitRecipe(key: string): Recipe {
  return { id: key, name: 'Routine offer', enabled: true, when: { on: 'app', bundleId: '' }, conditions: [], steps: [{ do: 'say', text: '' }], cooldownMin: 60, auto: false, origin: 'builtin', createdAt: 0 }
}
