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
 * Privacy (HLD P10): everything this class notices lives in memory and is dropped by
 * `wipe()`. Only the user's settings, routines, and the durable counters (today's count,
 * snoozes) are written to the store. No Electron imports, so it runs under test with fakes.
 */

import { randomUUID } from 'node:crypto'
import { DEFAULT_RULES, EMPTY_CLASSIFIER, STALE_MS, WATCHED_APPS, classify, localClock, type ActivityState, type CalendarEvent, type ClassifierState, type Sample, type SensorSample } from '@shared/activity'
import { BUILTIN_RECIPES } from '@shared/builtin-recipes'
import type { ChatMessage, NudgeView, ProactiveView, RecipeCardView, RoutineView } from '@shared/ipc'
import { PACT_VERSION, allowNudge, isSnoozed, parseCounters, parseProactiveSettings, recordOutcome, shownToday, type DurableCounters, type LedgerEntry, type Outcome, type ProactiveSettings } from '@shared/nudge'
import { DEFAULT_POLICY, evaluateStep } from '@shared/policy'
import { restartsAfter, type WipeReason } from '@shared/privacy'
import { describeRecipe, describeStep, matchRecipes, parseRecipe, renderSay, titleEdges, type ChoiceStep, type ProactiveMood, type Proposal, type Recipe, type Step, type TriggerEvent } from '@shared/recipes'
import type { AgentSignal } from '@shared/signals'
import type { SensorConfig, SensorSource } from './sensor-host'
import type { SignalSource } from './signals'
import { EMPTY_COPY_LOOP, showName, stepCopyLoop, type CopyLoopState } from '@shared/repetition'

export const NUDGE_MS = 20_000
const BLOCKED: ReadonlySet<string> = new Set(DEFAULT_POLICY.blockedApps)
export const MOOD_MS = 10 * 60_000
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

/** Off-the-record chats (OffRecordChats, wired through the controller). */
export interface OffRecordPort {
  available(helperId: string): boolean
  start(helperId: string, display: string, prompt: string, opts: { glance: boolean }): boolean
  all(): Record<string, ChatMessage[]>
  wipe(): void
}

export interface ProactiveDeps {
  store: ProactiveStore
  sensors: SensorSource
  signals?: SignalSource | null
  steps?: StepPort | null
  offRecord?: OffRecordPort | null
  /** Pending "Save this routine?" cards and agent hook status, for the view. */
  cards?: () => RecipeCardView[]
  hooks?: () => ProactiveView['hooks']
  now(): number
  emit(): void
  /** Klip's helpers, for picking the proactive helper and the busy checks. `hidden`: not shown on the desktop. */
  helpers(): readonly { id: string; busy: boolean; hidden?: boolean }[]
  desktopHeld(): boolean
  /** Klip helpers with a task. External agents come from `signals`. */
  helperTasksRunning(): number
  /** Seconds since any input, and whether the screen is locked (Electron powerMonitor in the app). */
  system(): { idleS: number; locked: boolean }
  excludePids(): number[]
  /** Error codes only; never a sample, a title or a nudge. */
  log(code: string): void
  setTimer(fn: () => void, ms: number): unknown
  clearTimer(handle: unknown): void
}

type Ok = { ok: true } | { ok: false; error: string }
type Runnable = Extract<ChoiceStep, { do: 'open' | 'shortcut' }>
type Offer = { label: string; then: ChoiceStep | null }

const NO_HOOKS: ProactiveView['hooks'] = { claude: 'unknown', codex: 'unknown' }
const AGENT_NAMES = { claude: 'Claude Code', codex: 'Codex', helper: 'Your agent' } as const

export class ProactiveService {
  private settings: ProactiveSettings
  private counters: DurableCounters
  private recipes: Recipe[]
  // ---- the proactive context: memory only, dropped by wipe() ----
  private classifier: ClassifierState = EMPTY_CLASSIFIER
  private last: Sample | null = null
  private events: CalendarEvent[] = []
  private inCall: boolean | null = null
  private calendarFired = new Set<string>()
  /** Recent copies and app switches, for spotting copy-and-switch loops. */
  private copyLoop: CopyLoopState = EMPTY_COPY_LOOP
  private titles = new Set<string>()
  private forMin = 0
  private minute = ''
  private ledger: LedgerEntry[] = []
  private nudge: NudgeView | null = null
  private nudgeChoices: Offer[] = []
  private nudgeTimer: unknown = null
  private mood: { mood: ProactiveMood; until: number } | null = null
  private moodTimer: unknown = null
  private timer: { endsAt: number; minutes: number; handle: unknown } | null = null
  // ---- not context ----
  private lastWipe: { at: number; reason: WipeReason } | null = null
  private wipeProblem: string | null = null
  private retryTimer: unknown = null
  /** Sensing is held off after a wipe until the next resume, unlock or lid open. */
  private suspended = false

  constructor(private deps: ProactiveDeps) {
    this.settings = parseProactiveSettings(deps.store.get('proactive', null))
    this.counters = parseCounters(deps.store.get('proactiveCounters', null))
    this.recipes = loadRecipes(deps.store.recipeBodies(), deps.log)
    // A helper that was closed while Klip was not running can't be the proactive helper.
    if (this.settings.helperId && !deps.helpers().some((h) => h.id === this.settings.helperId)) this.save({ ...this.settings, on: false, helperId: null })
    // The pact now lists more than the user accepted: off until they read it and accept again.
    if (this.settings.pactAcceptedAt !== null && this.settings.pactVersion < PACT_VERSION) this.save({ ...this.settings, on: false, pactAcceptedAt: null })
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

  acceptPact(): void {
    if (this.settings.pactAcceptedAt === null) this.save({ ...this.settings, pactAcceptedAt: this.deps.now(), pactVersion: PACT_VERSION })
  }

  /** Validates in main. Turning off wipes synchronously, before this returns (PNFR-4). */
  setSettings(patch: unknown): Ok {
    // Accepting the pact goes through acceptPact only, never through a settings patch.
    const next = { ...parseProactiveSettings(patch, this.settings), pactAcceptedAt: this.settings.pactAcceptedAt, pactVersion: this.settings.pactVersion }
    if (next.helperId !== null && !this.deps.helpers().some((h) => h.id === next.helperId)) return { ok: false, error: 'That agent is gone.' }
    if (next.on && next.pactAcceptedAt === null) return { ok: false, error: 'Read and accept what proactive mode watches first.' }
    if (next.on && next.helperId === null) return { ok: false, error: 'Pick which agent nudges you.' }
    const wasOn = this.settings.on
    this.save(next)
    if (wasOn && !next.on) this.wipe('off')
    else if (!wasOn && next.on) {
      this.suspended = false
      this.start()
    } else if (next.on) this.deps.sensors.configure(this.sensorConfig())
    this.deps.emit()
    return { ok: true }
  }

  clearSnoozes(): void {
    this.counters = { ...this.counters, recipes: Object.fromEntries(Object.entries(this.counters.recipes).map(([id, r]) => [id, { dismissStreak: 0, snoozedUntil: null }])) }
    this.deps.store.set('proactiveCounters', this.counters)
    this.deps.emit()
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
    return { watch: WATCHED_APPS, excludePids: this.deps.excludePids(), calendar: this.settings.calendar }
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
    if (r && typeof on === 'boolean') this.putRecipe({ ...r, enabled: on })
  }

  /** Taught and form routines go; a built-in goes back to how it ships. */
  deleteRecipe(id: unknown): void {
    const r = this.recipes.find((x) => x.id === id)
    if (!r) return
    this.deps.store.deleteRecipe(r.id)
    const builtin = BUILTIN_RECIPES.find((b) => b.id === r.id)
    this.recipes = builtin ? this.recipes.map((x) => (x.id === r.id ? builtin : x)) : this.recipes.filter((x) => x.id !== r.id)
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
    const now = this.deps.now()
    const sys = this.deps.system()
    this.events = raw.events ?? []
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
    }
    const clock = localClock(now)
    const prev = this.classifier
    const prevApp = this.last?.app?.bundleId ?? null
    this.classifier = classify(prev, sample, { rules: [...this.settings.rules, ...DEFAULT_RULES], quietHours: this.settings.quietHours }, clock.minutes)
    this.last = sample
    const state = this.classifier.state

    const events: TriggerEvent[] = []
    if (state !== prev.state) {
      this.forMin = 0
      events.push({ type: 'state', state, prev: prev.state, forMin: 0 })
    } else {
      const minutes = Math.floor((now - this.classifier.since) / 60_000)
      if (minutes > this.forMin) {
        this.forMin = minutes
        events.push({ type: 'state', state, prev: prev.state, forMin: minutes })
      }
    }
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
    if (looped.loop) events.push({ type: 'copyLoop', from: showName(looped.loop.from.name), to: showName(looped.loop.to.name), rounds: looped.loop.rounds })
    // N minutes before an event: once per event and minute mark.
    for (const e of this.events) {
      const m = Math.ceil((e.startAt - now) / 60_000)
      if (m < 1 || m > 60) continue
      const key = `${e.startAt}:${m}`
      if (this.calendarFired.has(key)) continue
      this.calendarFired.add(key)
      events.push({ type: 'calendar', minutesBefore: m })
    }

    if (this.nudge && (state === 'meeting' || this.helperBusy())) this.closeNudge('ignored')
    for (const e of events) this.fire(e)
    this.deps.emit()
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
    if (s.event === 'stop' || s.event === 'waiting') this.fire({ type: 'agent', agent: s.agent, event: s.event })
    this.deps.emit()
  }

  private agentsWorking(): number {
    return this.deps.helperTasksRunning() + (this.deps.signals?.working(this.deps.now()) ?? 0)
  }

  private helperBusy(): boolean {
    return this.deps.helpers().some((h) => h.id === this.settings.helperId && h.busy)
  }

  private helperHidden(): boolean {
    return this.deps.helpers().some((h) => h.id === this.settings.helperId && h.hidden)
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

  private fire(e: TriggerEvent): void {
    const now = this.deps.now()
    const clock = localClock(now)
    const state = this.currentState()
    const matched = matchRecipes(this.recipes, e, { state, localMinutes: clock.minutes, day: clock.day, idleS: this.last?.idleS ?? 0, agentsWorking: this.agentsWorking() })
    for (const r of matched) {
      const ok = allowNudge(r, this.ledger, this.counters, this.settings, {
        now,
        localDate: clock.date,
        localMinutes: clock.minutes,
        state,
        fullScreen: this.last?.fullScreen ?? false,
        desktopHeld: this.deps.desktopHeld(),
        helperBusy: this.helperBusy(),
        bubbleShowing: this.nudge !== null,
      })
      if (!ok.ok) continue
      this.runRecipe(r, e)
    }
  }

  private stepContext(tapped: boolean, r: Pick<Recipe, 'auto'>) {
    return { tapped, recipeAuto: r.auto, homeDir: this.deps.steps?.homeDir ?? '/nonexistent', knownShortcuts: this.deps.steps?.knownShortcuts() ?? [], eventLink: this.nextEvent()?.link ?? null }
  }

  /** Whether a choice can be offered at all: never one that would be refused on tap. */
  private offerable(then: ChoiceStep | null): boolean {
    if (then === null || then.do === 'mood' || then.do === 'timer') return true
    if (then.do === 'task' || then.do === 'glance') return Boolean(this.settings.helperId && this.deps.offRecord?.available(this.settings.helperId))
    if (!this.deps.steps) return false
    return evaluateStep(then, DEFAULT_POLICY, this.stepContext(true, { auto: false })).decision !== 'deny'
  }

  private runRecipe(r: Recipe, e: TriggerEvent): void {
    let say: { text: string; choices: Offer[] } | null = null
    const asks: Offer[] = []
    const now: Exclude<Step, { do: 'say' }>[] = []
    let blocked = false
    for (const step of r.steps) {
      if (step.do === 'say') {
        say = { text: step.text, choices: (step.choices ?? []).filter((c) => this.offerable(c.then)) }
        continue
      }
      const v = evaluateStep(step, DEFAULT_POLICY, this.stepContext(false, r))
      if (v.decision === 'deny') blocked = true
      else if (v.decision === 'ask') {
        if (this.offerable(step)) asks.push({ label: choiceLabel(step), then: step })
      } else now.push(step)
    }
    const bubble = Boolean(say || asks.length)
    // A hidden helper can't show a bubble, so it doesn't spend a nudge on one.
    if (bubble && this.helperHidden()) return
    for (const step of now) this.runStep(step)
    if (blocked) this.outcome(r.id, 'blocked')
    if (bubble) {
      const loop = e.type === 'copyLoop' ? { from: e.from, to: e.to, rounds: e.rounds } : {}
      const vars = { agent: e.type === 'agent' ? AGENT_NAMES[e.agent] : undefined, nextEventIn: this.nextEventIn(), ...loop }
      this.showNudge(r.id, say ? renderSay(say.text, vars) : r.name, [...asks, ...(say?.choices ?? [])].slice(0, 3))
    } else if (!blocked) this.outcome(r.id, 'ran')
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

  private showNudge(recipeId: string, text: string, choices: Offer[]): void {
    const now = this.deps.now()
    this.nudge = { id: `${recipeId}:${now}`, recipeId, helperId: this.settings.helperId!, text, choices: choices.map((c) => c.label), expiresAt: now + NUDGE_MS }
    this.nudgeChoices = choices
    this.outcome(recipeId, 'shown')
    this.nudgeTimer = this.deps.setTimer(() => this.closeNudge('ignored'), NUDGE_MS)
  }

  /** Development aid only (KIROGO_CAPTURE_NUDGE): show a bubble as if a routine fired. Not counted. */
  previewNudge(text: string): void {
    if (!this.settings.helperId) return
    const now = this.deps.now()
    this.nudge = { id: `preview:${now}`, recipeId: 'preview', helperId: this.settings.helperId, text, choices: ['Not now'], expiresAt: now + NUDGE_MS }
    this.nudgeChoices = [{ label: 'Not now', then: null }]
    this.deps.emit()
  }

  choose(nudgeId: unknown, index: unknown): void {
    const n = this.nudge
    if (!n || n.id !== nudgeId || typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= this.nudgeChoices.length) return
    const then = this.nudgeChoices[index]!.then
    this.closeNudge('tapped', index)
    if (then) this.tapped(n.recipeId, n.helperId, then)
    this.deps.emit()
  }

  private tapped(recipeId: string, helperId: string, then: ChoiceStep): void {
    const v = evaluateStep(then, DEFAULT_POLICY, this.stepContext(true, { auto: false }))
    if (v.decision !== 'allow') {
      this.outcome(recipeId, 'blocked')
      return
    }
    if (then.do === 'task' || then.do === 'glance') {
      const glance = then.do === 'glance'
      const display = glance ? `About my screen: ${then.question}` : then.prompt
      const prompt = glance ? `Glance: look at the screen once with observe_screen, then answer in one to three short sentences from what you see. Glance only looks.\n\nQuestion: ${then.question}` : then.prompt
      const started = this.deps.offRecord?.start(helperId, display, prompt, { glance }) ?? false
      this.outcome(recipeId, started ? 'ran' : 'failed')
      return
    }
    this.runStep(then)
    this.outcome(recipeId, 'ran')
  }

  dismiss(nudgeId: unknown): void {
    if (this.nudge && this.nudge.id === nudgeId) {
      this.closeNudge('dismissed')
      this.deps.emit()
    }
  }

  private closeNudge(outcome: Outcome, choice?: number): void {
    const n = this.nudge
    if (!n) return
    this.nudge = null
    this.nudgeChoices = []
    if (this.nudgeTimer !== null) this.deps.clearTimer(this.nudgeTimer)
    this.nudgeTimer = null
    this.outcome(n.recipeId, outcome, choice)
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
        this.nudge = { id: `timer:${now}`, recipeId: 'timer', helperId: this.settings.helperId, text: `${minutes} minutes are up.`, choices: [], expiresAt: now + NUDGE_MS }
        this.nudgeChoices = []
        this.nudgeTimer = this.deps.setTimer(() => this.closeNudge('ignored'), NUDGE_MS)
      }
      this.deps.emit()
    }, minutes * 60_000)
    this.timer = { endsAt: this.deps.now() + minutes * 60_000, minutes, handle }
  }

  private outcome(recipeId: string, outcome: Outcome, choice?: number): void {
    const now = this.deps.now()
    const trigger = this.recipes.find((x) => x.id === recipeId)?.when.on ?? 'time'
    const r = recordOutcome(this.ledger, this.counters, { at: now, recipeId, trigger, outcome, ...(choice !== undefined ? { choice } : {}) }, localClock(now).date)
    this.ledger = r.ledger
    if (JSON.stringify(r.counters) !== JSON.stringify(this.counters)) {
      this.counters = r.counters
      this.deps.store.set('proactiveCounters', this.counters)
    }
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
      for (const h of [this.nudgeTimer, this.moodTimer, this.timer?.handle]) if (h !== null && h !== undefined) this.deps.clearTimer(h)
      this.nudge = null
      this.nudgeChoices = []
      this.nudgeTimer = null
      this.mood = null
      this.moodTimer = null
      this.timer = null
    })
    // 2. Off-the-record chats: cancel, end the CLI, drop messages, delete the folder.
    step(() => this.deps.offRecord?.wipe())
    // 3. Classifier state, the last sample, calendar and call memory, title memory and the ledger.
    step(() => {
      this.classifier = EMPTY_CLASSIFIER
      this.last = null
      this.events = []
      this.inCall = null
      this.calendarFired = new Set()
      this.copyLoop = EMPTY_COPY_LOOP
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
      nudge: this.nudge,
      mood: this.mood && this.mood.until > now ? this.mood.mood : null,
      recipes: this.recipes.map((r) => this.routineView(r, date)),
      timer: this.timer ? { endsAt: this.timer.endsAt, minutes: this.timer.minutes } : null,
      offRecord: this.deps.offRecord?.all() ?? {},
      offRecordAvailable: Boolean(helperId && this.deps.offRecord?.available(helperId)),
      cards: this.deps.cards?.() ?? [],
      hooks: this.deps.hooks?.() ?? NO_HOOKS,
      agentsWorking: this.deps.signals?.working(now) ?? 0,
      lastWipe: this.lastWipe,
      problem: this.wipeProblem ?? this.deps.sensors.problem(),
      sensing: this.deps.sensors.running(),
      shownToday: shownToday(this.counters, date),
    }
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
      snoozed: isSnoozed(r, this.counters, date),
      problem: bad ? `${describeStep(bad, r)}: can’t run on this Mac.` : null,
      sinceWipe: { shown: count('shown'), tapped: count('tapped'), dismissed: count('dismissed') },
    }
  }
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
    default:
      return 'OK'
  }
}

/** Built-in routines, with any the user stored replacing or adding to them. Bad rows are skipped. */
function loadRecipes(bodies: unknown[], log: (code: string) => void): Recipe[] {
  const byId = new Map(BUILTIN_RECIPES.map((r) => [r.id, r]))
  for (const b of bodies) {
    try {
      const r = parseRecipe(b)
      byId.set(r.id, r)
    } catch {
      log('recipe_invalid')
    }
  }
  return [...byId.values()]
}
