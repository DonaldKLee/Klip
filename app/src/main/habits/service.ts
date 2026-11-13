/**
 * Habit memory, the main-process side (docs/20-habit-memory.md, D68). This class does the I/O
 * around the pure logic in shared/habits*.ts: it records Routine runs, offers and answers in the
 * log, keeps habits.md in step, and picks the habit offer (Run X now? / Make it a Routine?) the
 * proactive service may show. Decisions are the pure functions'; nothing here calls a model to
 * detect, decide or word anything.
 *
 * Exactly two things can start a model task, and both need a tap (HM-10): Run now on a run offer
 * (`answer('accept')` on a run offer runs the Routine) and Write it for me (`writeRoutine`).
 *
 * Off (the default) means nothing is logged, no offer is made and no `habits/` folder exists
 * (HM-2). Pause (the menu bar's hour, the same one proactive mode uses) stops logging and offers.
 * What this class holds in memory (the front app, a short trail of app switches, a pending copy
 * loop or repeated request) is facts and ids only, and goes with the proactive wipe.
 *
 * Only the user's clicks reach the public methods, over panel IPC that main checks; nothing on the
 * bridge or the agent CLI side does (security rules 1, 3 and 6). habits.md and the log never go in
 * a prompt.
 */

import { DEFAULT_POLICY } from '@shared/policy'
import { HABIT_CONSTANTS, dayNumber, habitDay, isBundleId, localStamp, minutesOf, partOfDay, summarize, whereFor, type HabitRecord, type LocalTime, type RunOutcome, type RunWhy, type Where } from '@shared/habits'
import { makeRoutineOffer, runRoutineOffer, similarRequest, whyLine, type HabitOffer, type MakeOffer, type NudgeVerdict, type SimilarResult } from '@shared/habits-offers'
import type { HabitAnswer, HabitDraft, HabitOfferView, HabitsState } from '@shared/ipc'
import { showName, type CopyLoop } from '@shared/repetition'
import type { HabitDisk } from './disk'
import { HabitFiles, type FileResult, type HabitStore } from './files'
import { HabitLog } from './log'
import { HABITS_PACT, HABITS_PACT_VERSION } from './pact'
import { SITE_LABELS } from './sites'
import { MAKE_CHOICES, RUN_CHOICES, bundleName, draftText, lastRunLine, offerText, placeWords, writePrompt } from './words'

export const HABITS_KEY = 'habits'
/** A copy loop or a repeated request is offered for this long after it happened, then forgotten. */
export const SIGNAL_MS = 5 * 60_000
export const SIMILAR_MS = 30 * 60_000
/** Make a Routine's draft can be handed to Write it for me for this long. */
export const DRAFT_MS = 30 * 60_000
/** Offers are worked out again at least this often, and whenever the front place or a signal changes. */
export const RECHECK_MS = 60_000
/** A front app reading older than this is no place at all. */
const FRONT_MS = 10_000
const MAX_APPS = 200
/** Terminals never take part (requirement 3.5), with blocked apps such as password managers. */
const TERMINALS = ['com.apple.Terminal', 'com.googlecode.iterm2', 'com.mitchellh.ghostty', 'dev.warp.Warp-Stable', 'net.kovidgoyal.kitty', 'io.alacritty']

interface Settings {
  on: boolean
  pactAcceptedAt: number | null
  pactVersion: number
}

const OFF: Settings = { on: false, pactAcceptedAt: null, pactVersion: 0 }

function parseSettings(v: unknown): Settings {
  if (!v || typeof v !== 'object') return OFF
  const o = v as Record<string, unknown>
  const at = typeof o.pactAcceptedAt === 'number' && Number.isFinite(o.pactAcceptedAt) ? o.pactAcceptedAt : null
  const version = typeof o.pactVersion === 'number' && Number.isInteger(o.pactVersion) && o.pactVersion >= 0 ? o.pactVersion : 0
  return { on: o.on === true && at !== null, pactAcceptedAt: at, pactVersion: version }
}

export interface HabitServiceDeps {
  store: HabitStore
  disk: HabitDisk
  /** `<userData>/habits`. */
  dir: string
  now(): number
  /** The menu-bar Pause (proactive `pausedUntil`) is on. */
  paused(): boolean
  /** Routines that can run with Run now (approved action files), and the name of every Routine and Scheduled file (`file-<id>`). */
  routines(): { runnable: ReadonlyArray<{ id: string }>; names: ReadonlyMap<string, string> }
  /** The user's own chat messages since then, from the store, for "same request, again". Read in memory, never kept. */
  chatHistory(sinceMs: number): ReadonlyArray<{ chatId: string; at: number; text: string }>
  /** One of the user's messages, for a draft: the one in `chatId` closest to `atMs`. */
  chatMessage(chatId: string, atMs: number): string | null
  /** Run a Routine because the user tapped Run now on an offer. A model task. */
  runRoutine(routineId: string): { ok: true } | { ok: false; error: string }
  /** Write it for me: one agent task that drafts the file. A model task. */
  draftTask(display: string, prompt: string): { ok: true } | { ok: false; error: string }
  /** Make a Routine was tapped: the panel opens the Routine editor with this. */
  showDraft(draft: HabitDraft): void
  emit(): void
  /** Error codes only. */
  log?(code: string): void
}

/** What the proactive service needs to show a habit offer. */
export interface HabitBubble {
  /** The offer's key: its preference-memory id and the bubble's recipe id. */
  key: string
  text: string
  choices: readonly string[]
  view: HabitOfferView
}

export interface HabitGate {
  /** `allowNudge` for a habit offer with this key (budget, quiet hours, ladder, pause, meetings, full screen). */
  verdict(key: string): NudgeVerdict
  /** The day's nudge budget. */
  budget: number
}

type Ok = { ok: true } | { ok: false; error: string }
type Stay = { app: string; firstAt: number; lastAt: number }

export class HabitService {
  private settings: Settings
  readonly log: HabitLog
  readonly files: HabitFiles
  // ---- memory only: facts and ids, dropped by dropMemory() ----
  private front: { bundleId: string; site: string | null; at: number } | null = null
  /** Shown names of apps seen in front, for sentences and bubbles. */
  private apps = new Map<string, string>()
  /** The last three front-app stays, for a back-and-forth. */
  private trail: Stay[] = []
  private copyLoop: { loop: CopyLoop; at: number } | null = null
  private similar: { result: SimilarResult; chatId: string; atMs: number } | null = null
  private runs = new Map<string, { routine: string; why: RunWhy; startedAt: number; where: Where | null }>()
  private current: { key: string; offer: HabitOffer; where: Where | null } | null = null
  private drafts = new Map<string, { offer: MakeOffer; chatId: string | null; atMs: number | null; used: boolean; until: number }>()
  private checked: { at: number; sig: string } | null = null
  private day = ''
  private seed: (() => HabitRecord[]) | null = null

  constructor(private deps: HabitServiceDeps) {
    let s = parseSettings(deps.store.get<unknown>(HABITS_KEY, null))
    // The pact now lists more than the user accepted: off until they read it and accept again.
    if (s.pactAcceptedAt !== null && s.pactVersion < HABITS_PACT_VERSION) s = OFF
    this.settings = s
    deps.store.set(HABITS_KEY, s)
    this.log = new HabitLog({ disk: deps.disk, dir: deps.dir, now: deps.now, labels: () => SITE_LABELS, mayWrite: () => this.mayLog(), log: deps.log })
    this.files = new HabitFiles({ disk: deps.disk, dir: deps.dir, store: deps.store, now: deps.now, names: () => this.docNames(), mayWrite: () => this.enabled(), log: deps.log })
    // Off means no habits/ folder at all (HM-2): a leftover from a wipe that didn't finish goes now.
    if (!this.enabled()) this.removeAll()
  }

  /** Habit memory is on and its current pact is accepted. */
  enabled(): boolean {
    return this.settings.on && this.settings.pactAcceptedAt !== null && this.settings.pactVersion >= HABITS_PACT_VERSION
  }

  /** On, and the menu-bar Pause is off: the only time anything is logged or offered. */
  mayLog(): boolean {
    return this.enabled() && !this.deps.paused()
  }

  /** Call once at start: habits.md in step with the log, and a dev seed if one is waiting. */
  start(): void {
    if (!this.enabled()) return
    this.loadSeed()
    this.refresh()
  }

  // ---- on, off and forgetting ----------------------------------------------------------

  /**
   * `on` true: the user accepted the pact shown from `state().pact`. `on` false wipes everything,
   * so it is refused with `confirm` until the user has confirmed (`confirmed` true).
   */
  setOn(on: unknown, confirmed?: unknown): { ok: true; state: HabitsState } | { ok: false; error: string; confirm?: true } {
    if (typeof on !== 'boolean') return { ok: false, error: 'Unknown setting.' }
    if (on) {
      if (!this.enabled()) {
        this.save({ on: true, pactAcceptedAt: this.deps.now(), pactVersion: HABITS_PACT_VERSION })
        this.log.load()
        this.loadSeed()
        this.refresh()
      }
      this.deps.emit()
      return { ok: true, state: this.state() }
    }
    if (confirmed !== true) return { ok: false, error: 'Turning habit memory off deletes everything Klip noticed: the log, habits.md and the lines you deleted. Turn it off?', confirm: true }
    this.wipe()
    this.save(OFF)
    this.deps.emit()
    return { ok: true, state: this.state() }
  }

  /** Forget everything (HM-9): the log, habits.md and the tombstones, synchronously. Habit memory stays as it was. */
  forgetEverything(): { ok: true; state: HabitsState } {
    this.wipe()
    this.deps.emit()
    return { ok: true, state: this.state() }
  }

  private wipe(): void {
    this.log.wipe()
    this.files.wipe()
    this.removeAll()
    this.dropMemory()
    this.runs.clear()
    this.drafts.clear()
  }

  private removeAll(): void {
    try {
      this.deps.disk.removeDir(this.deps.dir)
    } catch {
      this.deps.log?.('habits_wipe_failed')
    }
  }

  /** Forget the forgotten: deleted lines may be noticed again. */
  forgetTheForgotten(): FileResult {
    const r = this.files.forgetTheForgotten(this.log.all())
    this.deps.emit()
    return r
  }

  /** The proactive wipe (lid close, lock, sleep, off): the in-memory context goes. The log stays. */
  dropMemory(): void {
    this.front = null
    this.apps = new Map()
    this.trail = []
    this.copyLoop = null
    this.similar = null
    this.current = null
    this.checked = null
  }

  private save(s: Settings): void {
    this.settings = s
    this.deps.store.set(HABITS_KEY, s)
  }

  // ---- the file -----------------------------------------------------------------------

  read(): { ok: true; text: string; path: string } | { ok: false; error: string; line: number | null } {
    if (!this.enabled()) return { ok: false, error: 'Turn habit memory on first.', line: null }
    const t = this.files.text()
    if (t !== null) return { ok: true, text: t, path: this.files.path }
    const r = this.files.regenerate(this.log.all())
    return r.ok ? { ok: true, text: r.text, path: this.files.path } : r
  }

  saveFile(text: unknown): FileResult {
    if (typeof text !== 'string') return { ok: false, error: 'That isn’t a habits file.', line: null }
    const r = this.files.save(text, this.log.all())
    this.checked = null
    this.deps.emit()
    return r
  }

  /** habits.md again from the log. A file that doesn't parse is left alone (its error is in the state). */
  private refresh(): void {
    if (this.enabled()) this.files.regenerate(this.log.all())
  }

  private docNames() {
    return { routines: this.deps.routines().names, apps: this.apps }
  }

  state(): HabitsState {
    const all = this.log.all()
    const on = this.enabled()
    const rules = on ? this.files.rules() : null
    return {
      on,
      pactAccepted: this.settings.pactAcceptedAt !== null,
      paused: this.deps.paused(),
      pact: HABITS_PACT,
      counts: {
        records: all.length,
        runs: all.filter((r) => r.kind === 'routine_run').length,
        offers: all.filter((r) => r.kind === 'offer_shown').length,
        habits: on ? summarize(all, localStamp(this.deps.now())).habits.length : 0,
        tombstones: this.files.tombstones().size,
        badLines: this.log.bad(),
      },
      lastUpdated: on ? this.files.updated() : null,
      filePath: this.files.path,
      folderPath: this.deps.dir,
      fileError: rules && !rules.ok ? rules.error : on ? this.files.error() : null,
    }
  }

  // ---- what happens ------------------------------------------------------------------

  /**
   * The front app after each proactive sample. `site` is a watch-list label worked out in memory
   * from the title (main/habits/sites.ts); the title itself never gets here. Blocked apps and
   * terminals never take part. A back-and-forth (A, B, A within 10 minutes, one part of day) is
   * logged as its three visits, at most once per ordered pair, part of day and day.
   */
  onSample(front: { bundleId: string; name: string; site: string | null } | null, at: number): void {
    if (!this.enabled()) return
    this.newDay()
    const id = front?.bundleId ?? null
    if (!id || !isBundleId(id) || DEFAULT_POLICY.blockedApps.includes(id) || TERMINALS.includes(id)) {
      this.front = null
      return
    }
    if (!this.apps.has(id) && this.apps.size >= MAX_APPS) this.apps.delete(this.apps.keys().next().value!)
    this.apps.set(id, showName(front!.name))
    this.front = { bundleId: id, site: front!.site && SITE_LABELS.includes(front!.site) ? front!.site : null, at }
    if (this.mayLog()) this.step(id, at)
  }

  private step(app: string, at: number): void {
    const last = this.trail[this.trail.length - 1]
    if (last?.app === app) {
      last.lastAt = at
      return
    }
    this.trail.push({ app, firstAt: at, lastAt: at })
    if (this.trail.length > 3) this.trail.shift()
    if (this.trail.length < 3) return
    const [a, b, c] = this.trail as [Stay, Stay, Stay]
    if (a.app !== c.app) return
    const start = localStamp(a.lastAt)
    const end = localStamp(c.firstAt)
    const gap = dayNumber(end) * 1440 + minutesOf(end) - (dayNumber(start) * 1440 + minutesOf(start))
    if (gap < 0 || gap > HABIT_CONSTANTS.pairGapMinutes || partOfDay(start) !== partOfDay(end)) return
    if (this.pairLogged(a.app, b.app, start)) return
    const mid = localStamp(b.firstAt)
    for (const [stamp, appId] of [[start, a.app], [mid, b.app], [end, a.app]] as const) this.log.append({ at: stamp, kind: 'visit', where: `app:${appId}` })
  }

  /** This ordered pair is already in the log for this part of this day. */
  private pairLogged(a: string, b: string, at: LocalTime): boolean {
    const day = habitDay(at)
    const part = partOfDay(at)
    const visits = this.log.all().filter((r) => r.kind === 'visit' && habitDay(r.at) === day && partOfDay(r.at) === part)
    for (let i = 0; i + 1 < visits.length; i++) if (visits[i]!.where === `app:${a}` && visits[i + 1]!.where === `app:${b}`) return true
    return false
  }

  /** A copy loop just completed (shared/repetition.ts): a "Make it a Routine?" signal for a few minutes. */
  onCopyLoop(loop: CopyLoop): void {
    if (!this.enabled()) return
    this.copyLoop = { loop, at: this.deps.now() }
    this.checked = null
  }

  /**
   * The user sent an agent a message. Word overlap with their earlier messages is worked out here,
   * in memory, from the chats Klip already stores; only chat ids and a count come out of it.
   */
  onUserMessage(chatId: unknown, text: unknown): void {
    if (!this.mayLog() || typeof chatId !== 'string' || typeof text !== 'string') return
    const atMs = this.deps.now()
    const since = atMs - HABIT_CONSTANTS.similarWindowDays * 86_400_000
    const history = this.deps
      .chatHistory(since)
      .filter((m) => m.at < atMs - 1000)
      .map((m) => ({ chatId: m.chatId, at: localStamp(m.at), text: m.text }))
    const result = similarRequest(history, { chatId, at: localStamp(atMs), text })
    if (result) {
      this.similar = { result, chatId, atMs }
      this.checked = null
    }
  }

  /** A Routine or Scheduled run started. `key` is the task's id; `routine` an action id or `file-<id>`. */
  startRun(key: string, routine: string, why: RunWhy): void {
    if (!this.enabled()) return
    this.runs.set(key, { routine, why, startedAt: this.deps.now(), where: this.where() })
  }

  /** The run ended: one routine_run line with when it started, why, where, how it ended and how long it took. */
  endRun(key: string, outcome: RunOutcome): void {
    const r = this.runs.get(key)
    if (!r) return
    this.runs.delete(key)
    const secs = Math.min(86_400, Math.max(0, Math.round((this.deps.now() - r.startedAt) / 1000)))
    const rec: HabitRecord = { at: localStamp(r.startedAt), kind: 'routine_run', routine: r.routine, why: r.why, outcome, secs, ...(r.where ? { where: r.where } : {}) }
    if (this.log.append(rec)) this.refresh()
    this.checked = null
    this.deps.emit()
  }

  private where(): Where | null {
    const f = this.front
    if (!f || this.deps.now() - f.at > FRONT_MS) return null
    return whereFor({ bundleId: f.bundleId, site: f.site }, SITE_LABELS)
  }

  private newDay(): void {
    const day = localStamp(this.deps.now()).slice(0, 10)
    if (day === this.day) return
    this.day = day
    this.log.pruneIfDue()
    this.refresh()
  }

  // ---- offers -----------------------------------------------------------------------

  /**
   * The habit offer to show now, or null. The proactive service calls this after a sample when no
   * bubble is up and the user has paused; `gate` is its own `allowNudge`, so the budget, quiet
   * hours, the ladder, Pause, meetings and full screen all apply. A habits.md that doesn't parse
   * stops every offer.
   */
  offer(gate: HabitGate): HabitBubble | null {
    if (!this.mayLog()) return null
    const nowMs = this.deps.now()
    const front = this.front && nowMs - this.front.at <= FRONT_MS ? this.front : null
    if (this.copyLoop && nowMs - this.copyLoop.at > SIGNAL_MS) this.copyLoop = null
    if (this.similar && nowMs - this.similar.atMs > SIMILAR_MS) this.similar = null
    const sig = `${front?.bundleId ?? ''}|${front?.site ?? ''}|${this.copyLoop?.at ?? ''}|${this.similar?.atMs ?? ''}`
    if (this.checked && this.checked.sig === sig && nowMs - this.checked.at < RECHECK_MS) return null
    this.checked = { at: nowMs, sig }
    const base = gate.verdict('habit-offer')
    if (!base.ok) return null
    const rules = this.files.rules()
    if (!rules.ok) return null
    const now = localStamp(nowMs)
    const log = this.log.all()
    const tombstones = this.files.tombstones()
    const place = front ? { bundleId: front.bundleId, site: front.site, appName: this.apps.get(front.bundleId) ?? null } : null
    const running = new Set([...this.runs.values()].map((r) => r.routine))
    const routines = this.deps.routines()
    const run = runRoutineOffer({ log, now, rules: rules.rules, tombstones, nudge: base, budget: gate.budget, front: place, routines: routines.runnable.map((r) => ({ id: r.id, running: running.has(r.id) })) })
    const offer: HabitOffer | null =
      run ??
      makeRoutineOffer({ log, now, rules: rules.rules, tombstones, nudge: base, budget: gate.budget, front: place, copyLoop: this.copyLoop?.loop ?? null, similar: this.similar?.result ?? null, apps: this.apps })
    if (!offer) return null
    const key = offer.kind === 'run' ? `habit-${offer.routine}` : `habit-${offer.id}`
    if (!gate.verdict(key).ok) return null
    const name = offer.kind === 'run' ? (routines.names.get(offer.routine) ?? null) : null
    const view: HabitOfferView = {
      offerId: key,
      kind: offer.kind,
      routineId: offer.kind === 'run' ? offer.routine : null,
      signal: offer.kind === 'make' ? offer.signal : null,
      whyLine: whyLine(offer, offer.kind === 'run' ? placeWords(offer.where, this.apps) : undefined),
      confidence: offer.kind === 'run' ? Math.round(offer.confidence * 100) / 100 : null,
    }
    this.current = { key, offer, where: offer.kind === 'run' ? offer.where : place ? whereFor(place, SITE_LABELS) : null }
    return { key, text: offerText(offer, name, this.apps), choices: offer.kind === 'run' ? RUN_CHOICES : MAKE_CHOICES, view }
  }

  /** The bubble went up: one offer_shown line, and the signal behind it is used up. */
  shown(key: string): void {
    const c = this.current
    if (!c || c.key !== key) return
    const routine = c.offer.kind === 'run' ? c.offer.routine : c.offer.id
    this.log.append({ at: localStamp(this.deps.now()), kind: 'offer_shown', routine, ...(c.where ? { where: c.where } : {}) })
    if (c.offer.kind === 'make' && c.offer.signal === 'copy_loop') this.copyLoop = null
    if (c.offer.kind === 'make' && c.offer.signal === 'similar_request') {
      // Kept for the draft: which chat and when, never the text.
      this.drafts.set(c.offer.id, { offer: c.offer, chatId: this.similar?.chatId ?? null, atMs: this.similar?.atMs ?? null, used: false, until: 0 })
      this.similar = null
    }
  }

  /**
   * How the user answered (or `ignored`, when it timed out). Logged; Never here adds a line to
   * Rules; Run now runs the Routine; Make a Routine opens the editor with a draft, without a model.
   */
  answer(key: string, answer: HabitAnswer | 'ignored'): Ok {
    const c = this.current
    if (!c || c.key !== key) return { ok: false, error: 'That offer has gone.' }
    this.current = null
    const logged = { accept: 'accepted', later: 'later', never: 'never', dismiss: 'dismissed', ignored: 'ignored' } as const
    const routine = c.offer.kind === 'run' ? c.offer.routine : c.offer.id
    this.log.append({ at: localStamp(this.deps.now()), kind: 'offer_answer', routine, answer: logged[answer], ...(c.where ? { where: c.where } : {}) })
    let result: Ok = { ok: true }
    if (answer === 'never' && c.where) {
      const r = this.files.addNever(this.neverName(c.where), this.log.all())
      if (!r.ok) result = { ok: false, error: r.error }
    }
    if (answer === 'accept') result = c.offer.kind === 'run' ? this.deps.runRoutine(c.offer.routine) : this.makeDraft(c.offer)
    if (answer !== 'accept' && c.offer.kind === 'make') this.drafts.delete(c.offer.id)
    this.refresh()
    this.checked = null
    this.deps.emit()
    return result
  }

  /** The name Never here writes: the site label, or the app's shown name (its bundle id if the name won't do). */
  private neverName(where: Where): string {
    if (where.startsWith('site:')) return where.slice(5)
    const id = where.slice(4)
    const name = this.apps.get(id) ?? bundleName(id)
    return /^[\p{L}\p{N}][\p{L}\p{N} .&'’+_-]*$/u.test(name) && name !== 'another app' ? name : id
  }

  private makeDraft(offer: MakeOffer): Ok {
    const kept = this.drafts.get(offer.id)
    const chatId = kept?.chatId ?? null
    const atMs = kept?.atMs ?? null
    const message = offer.signal === 'similar_request' && chatId && atMs !== null ? this.deps.chatMessage(chatId, atMs) : null
    this.drafts.set(offer.id, { offer, chatId, atMs, used: false, until: this.deps.now() + DRAFT_MS })
    this.deps.showDraft({ offerId: offer.id, text: draftText(offer, message), signal: offer.signal, canWrite: true })
    return { ok: true }
  }

  /**
   * Write it for me, in the editor Make a Routine opened: the one agent task that drafts the file.
   * Only after that tap, once per draft, and never with the log or habits.md in the prompt.
   */
  writeRoutine(offerId: unknown): Ok {
    const d = typeof offerId === 'string' ? this.drafts.get(offerId) : undefined
    if (!d || d.until === 0) return { ok: false, error: 'Press Make a Routine on an offer first.' }
    if (d.used) return { ok: false, error: 'Klip is already writing this one.' }
    if (this.deps.now() > d.until) {
      this.drafts.delete(offerId as string)
      return { ok: false, error: 'That draft has expired. Make a Routine again from the next offer.' }
    }
    const message = d.offer.signal === 'similar_request' && d.chatId && d.atMs !== null ? this.deps.chatMessage(d.chatId, d.atMs) : null
    const r = this.deps.draftTask('Write a Routine for me', writePrompt(d.offer, message, draftText(d.offer, null)))
    if (r.ok) d.used = true
    return r
  }

  /** "Last run Mon 9:04 from the quick bar, in Gmail.", or null. */
  lastRun(routineId: unknown): string | null {
    if (!this.enabled() || typeof routineId !== 'string') return null
    let last: Extract<HabitRecord, { kind: 'routine_run' }> | null = null
    for (const r of this.log.all()) if (r.kind === 'routine_run' && r.routine === routineId && (!last || r.at >= last.at)) last = r
    return last ? lastRunLine(last, localStamp(this.deps.now()), this.apps) : null
  }

  // ---- the dev seed (task 5.1) ---------------------------------------------------------

  /** A seeded history to load through the log's own append, once habit memory is on and the log is empty. */
  requestSeed(make: () => HabitRecord[]): void {
    this.seed = make
    if (this.enabled()) {
      this.loadSeed()
      this.refresh()
    }
  }

  private loadSeed(): void {
    if (!this.seed || !this.mayLog() || this.log.all().length > 0) return
    const make = this.seed
    this.seed = null
    for (const r of make()) this.log.append(r)
  }
}
