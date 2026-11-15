/**
 * The controller owns every ghost session and connects the pieces:
 * agent CLI (per ghost) -> ghost-hands -> bridge -> desktop lease, policy, approvals ->
 * ghost state -> windows.
 *
 * Desktop lease: at most one ghost holds the desktop (screen, mouse, keyboard). A ghost
 * takes it with its first desktop action when it is free, and gives it back when its task
 * ends. The policy engine denies every desktop action from any other ghost.
 */

import { randomUUID } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { homedir, totalmem } from 'node:os'
import { join } from 'node:path'
import { BrowserWindow, app, desktopCapturer, globalShortcut, powerMonitor, safeStorage, shell, systemPreferences } from 'electron'
import { execFile } from 'node:child_process'
import { chatAfterDelete, chatTitle } from '@shared/chats'
import { ambientAllowed } from '@shared/ambient'
import { afterTask, costume, hairstyle, item, newlyUnlocked, parseProgress, NO_PROGRESS, type ItemId, type Progress } from '@shared/achievements'
import { isPossessing, type GhostEvent } from '@shared/ghost-state'
import { anyScanning } from '@shared/scan'
import { KLIP_NAME, MAX_GHOSTS, withPrimary, withoutGuide, changeLook, isDock, isLook, isPeek, isPeekEdge, onDesktop, pickIdentity, rememberLooks, validateName, type Dock, type Peek, type RememberedLooks } from '@shared/ghosts'
import { delegationRefusal, helperPrompt, jobResult, leadPrompt, pickHelper } from '@shared/crew'
import type { ActivityItem, AppSnapshot, BackendId, ChatMessage, CrewJobView, Labs, Permissions, PromptOptions, Setup, WardrobeState } from '@shared/ipc'
import { parseModelChoice, resolveModel } from '@shared/models'
import { DEFAULT_POLICY, effectiveModeForTask, evaluate, formatKeys, isApprovalMode, isHelperAsk, isSendLike, type ApprovalMode } from '@shared/policy'
import { approvalPreview } from '@shared/approval-preview'
import { declinedNotice, retryMessageId } from '@shared/retry'
import { extractRemoteOffer, offerMessageId, remoteOfferInstruction } from '@shared/remote-offer'
import { liveSteps } from '@shared/steps'
import { breakdownPrompt, breakdownQuestion } from '@shared/breakdown'
import { isStudySeconds, studyPrompt } from '@shared/study'
import { newActivityItem } from './activity-item'
import { notePath, writeNote } from './notes'
import { playChime, showBanner } from './notify'
import { DEFAULT_NOTIFY, needsYouBanner, needsYouPlan, parseNotifyPrefs, type NotifyPrefs } from '@shared/notify'
import { parseRole, rolePrompt, template } from '@shared/templates'
import type { Action, InboundMessage, RecipeStatus } from '@shared/protocol'
import { errorOf, parseProposal } from '@shared/recipes'
import { MAX_ATTACHMENT_BYTES, attachmentPrompt, isImageName, parseAttachments, safeFileName, type Attachment, type SavedAttachment } from '@shared/attachments'
import { parsePersonality, personalityPrompt } from '@shared/traits'
import { skillCommand, splitSkillCall, type SkillInfo } from '@shared/skills'
import { findSkills } from './skills'
import { ClaudeBackend } from './backends/claude'
import { CodexBackend } from './backends/codex'
import { KiroBackend } from './backends/kiro'
import type { Backend } from './backends/types'
import { BridgeServer } from './bridge-server'
import { CH } from './channels'
import { DictationHost } from './dictation'
import { VoiceHost } from './voice'
import { HeyKlip } from './hey-klip'
import { showPrompt, NEXT_STEP_TEXT } from '@shared/show'
import { alive, describeHeldNotes, forCall, describeMarks, POINTER_TTL_MS, withoutDismissed, type Dismissed, type DoodleMessage } from '@shared/doodle'
import { OWN_ESCAPE_INFLIGHT_MS, OWN_ESCAPE_MS, isOwnEscape, pressesEscape } from './lease'
import { SaySpeaker, listVoices } from './speak'
import { locateUv, probe, serverSpec } from './ghost-hands'
import { Session, makeBackend, type SessionRecord, type Task } from './session'
import { Store, type ChatRecord } from './store'
import { ModelCatalogs } from './models'
import { AgentHooks, type HookAgent } from './proactive/hooks'
import { OffRecordChats } from './proactive/off-record'
import { RoutineFiles, realRoutineFs } from './routine-files'
import { ActionFiles } from './action-files'
import { scheduleAction } from './schedule-it'
import { McpServers, type Sealer } from './mcp-servers'
import { gateMcpCall, type GateAnswer, type McpCall, type McpGateHost } from './mcp-gate'
import { argsLength, launchServers, parseClaudeToolName } from '@shared/mcp-connections'
import { localClock } from '@shared/activity'
import { RecipeCards } from './proactive/recipe-cards'
import { SensorHost } from './proactive/sensor-host'
import { SignalWatcher } from './proactive/signals'
import { StepRunner, realEffects } from './proactive/steps'
import { ProactiveService } from './proactive/service'
import { HabitService } from './habits/service'
import { realHabitDisk } from './habits/disk'
import { seedRecords, seedRoutine } from './habits/seed'
import type { RunWhy } from '@shared/habits'
import { recipeIdOf } from '@shared/routine-file'
import { UsageMonitor } from './usage'
import { estimateTokens } from '@shared/text-budget'
import { LEDGER_MAX, parseLedger, record, type LedgerEntry, type LedgerFeature } from '@shared/token-ledger'
import { MenuBar } from './tray'
import { Windows } from './windows'
import { Ollama, OLLAMA_URL } from './ollama'
import { BLOCKED_WORDS, NO_LOCAL, NOTICE_WORDS, OLLAMA_DOWNLOAD_URL, isModelName, isPrivacyKind, isRouteChoice, kindOf, localAgentFor, need as localNeed, parseLocalPrefs, resolveRoute, routesFor, type Availability, type LocalPrefs } from '@shared/local-models'
import type { LocalInstallView, LocalView } from '@shared/ipc'
import { IdleWatch } from './idle'
import { DEFAULT_SHORTCUTS } from '@shared/shortcuts'
import { createPracticeKit, type PracticeKit } from './practice'
import { SnapshotMeter } from './debug-snapshot'
import { makeThrottle } from '@shared/throttle'
import { project, type WindowKind } from '@shared/project'

const SETTLE_MS = 2600
/** How long a CLI may say nothing before the chat says so (never ends the turn). */
const IDLE_MS = 120_000
const SETUP_MESSAGE = 'Finish setup in Klip to wake your agent.'
const MAX_PROMPT_CHARS = 4000
/** Next steps a helper can hold while it works. */
const MAX_QUEUED = 5
const INPUT_KINDS = new Set<Action['kind']>(['click', 'type', 'keys', 'scroll', 'drag'])
/** A step held by a pause is answered after this long, so the agent's tool call doesn't time out. */
const PAUSE_HOLD_MS = 60_000
/** A pause left this long stops every agent. */
const PAUSE_LIMIT_MS = 30 * 60_000
/** How long a crew member waits for a crewmate to finish with the desktop before giving up. */
const CREW_DESKTOP_WAIT_MS = 90_000

interface CrewJob extends CrewJobView {
  /** The lead's task that handed out this job. */
  leadTaskId: string
  /** The helper's task doing it. */
  taskId: string
  result: string
}

function clip(text: string, max: number): string {
  const t = text.replace(/\s+/g, ' ').trim()
  return t.length > max ? `${t.slice(0, max - 1)}…` : t
}

const PERMISSION_WATCH_MS = 5 * 60_000
/** How long the practice task waits for the user to turn on both macOS permissions. */
const PRACTICE_PERMISSION_MS = 5 * 60_000

const PERMISSION_URLS: Record<keyof Permissions, string> = {
  accessibility: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility',
  screenRecording: 'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture',
}

/** Env values of the user's MCP servers are sealed with the macOS Keychain (Electron safeStorage). */
const keychainSealer: Sealer = {
  seal: (plain) => {
    try {
      return safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(plain).toString('base64') : null
    } catch {
      return null
    }
  },
  open: (sealed) => {
    try {
      return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(Buffer.from(sealed, 'base64')) : null
    } catch {
      return null
    }
  },
}

export class Controller {
  private store: Store
  private bridge: BridgeServer
  private windows: Windows
  private ambientLast = false
  /** Used only to check installation; each ghost has its own backend instance. */
  private probes: Record<BackendId, Backend> = { kiro: new KiroBackend(), claude: new ClaudeBackend(), codex: new CodexBackend() }
  private sessions = new Map<string, Session>()
  private selectedId: string | null = null
  private desktopHolderId: string | null = null
  /** When each ghost was last told to let go, to time how long its hands took to stop (memory only). */
  private abortedAt = new Map<string, number>()
  /** The last 50 takeover times in milliseconds: from the abort to the interrupted action's result. */
  private abortMs: number[] = []
  private setup: Setup
  private activity: ActivityItem[]
  /** Costumes and hairstyles unlocked, and the milestone counts that unlock them. */
  private owned: ItemId[]
  private progress: Progress
  private freshItem: ItemId | null = null
  private uv: string | null = null
  private emitQueued = false
  /** Read from powerMonitor at start and on each change (index.ts). */
  private onBattery = false
  /** Development only: sizes and times of what is sent to windows. */
  private readonly meter = !app.isPackaged && process.env.KIROGO_DEBUG_SNAPSHOT ? new SnapshotMeter() : null
  private menuBar: MenuBar | null = null
  private workDir: string
  private setupPoll: NodeJS.Timeout | null = null
  private approvalMode: ApprovalMode
  private escapeRegistered = false
  /** Set while the user has paused every agent: new steps are held, nothing is cancelled. */
  private paused: { since: number } | null = null
  /** Releases for the steps being held while paused. */
  private pauseWaiters = new Set<() => void>()
  private pauseTimer: ReturnType<typeof setTimeout> | null = null
  /** Name and costume per color, kept after a ghost closes. */
  private looks: RememberedLooks
  private allHidden: boolean
  private remoteNoticeSeen: boolean
  /** Models on this Mac (D71). Asked of Ollama on loopback only; never persisted, since it is a fact about the machine. */
  private ollama = new Ollama()
  private local: Availability = NO_LOCAL
  private localCheckedAt: number | null = null
  private localPrefs: LocalPrefs
  /** Local is the default AI app: agents set to Default run on this Mac. */
  private localDefault = false
  private localInstall: LocalInstallView | null = null
  private installAbort: AbortController | null = null
  /** The corner the ghosts rest in. */
  private dock: Dock = { side: 'right', displayId: null }
  /** The screen edge resting agents tuck into, head first. */
  private peek: Peek = { edge: 'bottom', displayId: null }
  /** After sending the user to System Settings: keep checking until this time, or until allowed. */
  private watchPermissionsUntil = 0
  /** The first-run practice task: its files, which ghost runs it, and whether it waits for macOS permissions. */
  private practiceKit: PracticeKit | null = null
  private practiceSessionId: string | null = null
  private practiceWaitsUntil = 0
  /** Experimental features; off unless the user turns them on under Labs. */
  private labs: Labs
  private login: AppSnapshot['login'] = { on: false, approval: false }
  /** Ghosts may use the skills the user installed in their agent CLI (shared/skills.ts). */
  private useSkills: boolean
  /** The sound and the banner when a helper needs the user and Klip isn't in front. */
  private notify: NotifyPrefs = DEFAULT_NOTIFY
  /** The user's skills per agent CLI, from the last look at their folders. */
  private skills: Partial<Record<BackendId, SkillInfo[]>> = {}
  /** What each agent CLI says it offers. */
  private models: ModelCatalogs
  private usage: UsageMonitor
  private usagePoll: NodeJS.Timeout | null = null
  /** Tokens per kind of task, newest last, for measuring prompt size. Holds no prompt text. */
  private tokenLedger: LedgerEntry[] = []
  private jobs = new Map<string, CrewJob>()
  /** Called whenever a crew job finishes or a lead stops, to wake crew_wait calls. */
  private jobListeners = new Set<() => void>()
  /** Proactive mode: nudges from what the user is doing. Its context is memory only. */
  readonly proactive: ProactiveService
  /** Habit memory (D68): off until the user accepts its pact. Only panel IPC reaches it. */
  readonly habits: HabitService
  private offRecord: OffRecordChats
  private routineFiles: RoutineFiles
  /** Saved actions run with Run now (docs/17-actions.md). Only the user's clicks reach these. */
  private actionFiles: ActionFiles
  /** The user's own MCP servers (Settings → Connections, D65). Changed only from renderer IPC. */
  readonly mcp: McpServers
  private recipeCards: RecipeCards
  private agentHooks: AgentHooks
  private hookStatus: { claude: 'absent' | 'installed' | 'unknown'; codex: 'absent' | 'installed' | 'unknown' } = { claude: 'unknown', codex: 'unknown' }
  private shortcuts: AppSnapshot['shortcuts'] = { quickBar: null, dictate: null, panel: null, hideAll: null, stopAll: null, pause: null, pauseAgents: null }
  private dictation: DictationHost
  private dictationListening = false
  /** Talking with Klip: off until the user turns it on in Settings → Voice. */
  private voice!: VoiceHost
  private hey!: HeyKlip
  private speaker = new SaySpeaker()

  constructor() {
    const data = app.getPath('userData')
    this.store = new Store(join(data, 'kirogo.db'))
    this.workDir = join(data, 'workspace')
    mkdirSync(this.workDir, { recursive: true, mode: 0o700 })
    this.activity = this.store.activity()
    this.setup = {
      checking: true,
      backends: [],
      selected: this.store.get<BackendId | null>('backend', null),
      permissions: null,
      ghostHandsProblem: null,
      disclosureAccepted: this.store.get('disclosureAccepted', false),
      practice: ((v) => (v === 'offered' || v === 'skipped' || v === 'done' ? v : null))(this.store.get<unknown>('practice', null)),
    }
    // 'unlocked' predates tokens: costumes earned from milestones stay owned.
    this.owned = this.store.get<unknown[]>('unlocked', []).filter((id): id is ItemId => item(id) !== undefined)
    // Items bought with tokens before milestones replaced them stay unlocked.
    // Before milestones, only finished tasks were counted: start from that count.
    const savedProgress = this.store.get<unknown>('progress', null)
    this.progress = savedProgress ? parseProgress(savedProgress) : { ...NO_PROGRESS, tasks: Math.max(0, Math.floor(Number(this.store.get('completedTotal', 0)) || 0)) }
    const savedMode = this.store.get<unknown>('approvalMode', 'ask_risky')
    this.approvalMode = isApprovalMode(savedMode) ? savedMode : 'ask_risky'
    this.looks = this.store.get<RememberedLooks>('looks', {})
    this.allHidden = this.store.get('allHidden', false)
    this.remoteNoticeSeen = this.store.get<unknown>('remoteNoticeSeen', false) === true
    this.doodleCalls = this.store.get<unknown>('doodleCalls', false) === true
    this.localPrefs = parseLocalPrefs(this.store.get<unknown>('localModels', null))
    this.localDefault = this.store.get<unknown>('localDefault', false) === true
    // Ask once at start-up, without waiting: a task that starts before the answer simply uses the AI app.
    void this.refreshLocalModels()
    const savedPeek = this.store.get<unknown>('peek', null)
    if (isPeek(savedPeek)) this.peek = savedPeek
    const savedLabs = this.store.get<Partial<Labs>>('labs', {})
    this.labs = { crew: savedLabs.crew === true }
    this.useSkills = this.store.get<boolean>('useSkills', true) !== false
    this.notify = parseNotifyPrefs(this.store.get<unknown>('notify', {}))
    this.refreshSkills()
    this.models = new ModelCatalogs(this.store.get<unknown>('modelCatalogs', {}), (all) => {
      this.store.set('modelCatalogs', all)
      this.emit()
    })
    this.tokenLedger = parseLedger(this.store.get<unknown>('tokenLedger', [])).slice(-LEDGER_MAX)
    this.usage = new UsageMonitor(this.store.get<unknown>('usageReports', {}), join(data, 'usage'), (all) => {
      this.store.set('usageReports', all)
      this.emit()
    })
    this.windows = new Windows()
    this.bridge = new BridgeServer(join(data, 'run'), {
      onRequest: (sid, msg) => this.onRequest(sid, msg),
      onProgress: (sid, msg) => this.onProgress(sid, msg),
      onResult: (sid, msg) => this.onResult(sid, msg),
      onPlan: (sid, plan) => {
        const t = this.sessions.get(sid)?.task
        if (!t) return
        t.plan = plan
        this.emit()
      },
      onDoodle: (sid, doodle) => this.showDoodle(sid, doodle),
      onAbort: (sid, reason) => this.abort(sid, reason),
      onCrew: (sid, msg) => this.onCrew(sid, msg),
      onRecipe: (sid, msg) => this.onRecipe(sid, msg),
      onMcpPermission: (sid, msg) => this.onMcpPermission(sid, msg),
      onInvalid: () => {},
    })
    this.dictation = new DictationHost(
      () => this.uv,
      (event, owner) => {
        // Klip's own listening for an answer stays in main; push to talk goes to the windows.
        if (owner === 'wake') return this.hey.onDictation(event)
        if (event.state === 'starting') this.hey.preempted()
        if (owner === 'voice') return this.voice.onDictation(event)
        this.dictationListening = event.state === 'listening' || event.state === 'starting'
        if (event.state === 'starting') this.voice.userTalking()
        this.windows.broadcast(CH.dictation, event)
      },
    )
    this.voice = new VoiceHost(
      this.store.get<unknown>('voice', {}),
      this.speaker,
      {
        listen: (options) => void this.dictation.start(options, 'voice'),
        cancel: () => this.dictation.cancel('voice'),
        busy: () => this.dictation.currentOwner === 'ui',
      },
      {
        approvalPending: (id) => [...this.sessions.values()].some((s) => s.approvals.current?.id === id),
        approve: (id, approved) => this.resolveApproval(id, approved),
        nudgeShown: (id) => this.proactive.view().nudge?.id === id,
        chooseNudge: (id, choice) => this.proactive.choose(id, choice),
        nudgeDetails: () => this.proactive.view().details,
        submitDetails: (id, text) => void this.proactive.submitDetails(id, text),
        dismissNudge: (id) => this.proactive.dismiss(id, 'later'),
        send: (id, text) => this.sendPrompt(id, text),
      },
      () => {
        if (this.voice.view().state === 'speaking') this.hey?.pause()
        this.emit(true)
      },
      (settings) => this.store.set('voice', settings),
    )
    // "Hey Klip" (docs/19-hey-klip.md): waits for the phrase, then sends one request as an ordinary message.
    this.hey = new HeyKlip(
      { listen: (options) => void this.dictation.start(options, 'wake'), cancel: () => this.dictation.cancel('wake') },
      {
        target: () => {
          const s = this.main() // "Hey Klip" always goes to Klip, whichever agent is open
          return s ? { id: s.id, remoteOn: s.record.lookOnly !== true } : null
        },
        send: (id, text, options) => this.sendPrompt(id, text, options),
        say: (line) => this.voice.say(line),
        hush: () => this.voice.hush(),
        hold: () => this.voice.view().state !== 'idle' || this.dictation.currentOwner === 'ui' || this.dictation.currentOwner === 'voice',
      },
      { after: (ms, fn) => { const t = setTimeout(fn, ms); return () => clearTimeout(t) }, now: () => Date.now() },
      () => {
        this.voice.setHey(this.hey.view())
        this.emit(true)
      },
    )
    this.hey.setEnabled(this.voice.view().settings.hey)
    void listVoices().then((voices) => this.voice.setVoices(voices))
    this.loadSessions()
    const warn = (code: string) => console.warn(`proactive: ${code}`)
    this.offRecord = new OffRecordChats(join(data, 'proactive-tmp'), makeBackend)
    this.recipeCards = new RecipeCards(() => this.emit())
    this.agentHooks = new AgentHooks(homedir(), join(data, 'bin', 'kirogo-signal'))
    this.hookStatus = { claude: this.agentHooks.status('claude'), codex: this.agentHooks.status('codex') }
    const steps = new StepRunner(realEffects(shell, homedir()))
    this.routineFiles = new RoutineFiles(join(data, 'routines'), this.store, realRoutineFs, () => Date.now(), () => this.emit())
    this.actionFiles = new ActionFiles(join(data, 'actions'), this.store, realRoutineFs, () => this.emit())
    this.mcp = new McpServers(this.store, keychainSealer, () => this.emit())
    this.habits = new HabitService({
      store: this.store,
      disk: realHabitDisk,
      dir: join(data, 'habits'),
      now: () => Date.now(),
      paused: () => this.proactive?.isPaused() ?? false,
      routines: () => {
        const actions = this.actionFiles.views()
        const names = new Map<string, string>(actions.map((a) => [a.id, a.name]))
        for (const r of this.routineFiles.views(localClock(Date.now()).date)) names.set(recipeIdOf(r.id), r.name)
        // Run now on an offer runs with no answers, so a Routine that asks questions is never offered.
        return { runnable: actions.filter((a) => a.status === 'ready' && a.inputs.length === 0).map((a) => ({ id: a.id })), names }
      },
      chatHistory: (since) => this.store.userMessagesSince(since),
      chatMessage: (chatId, at) => this.store.userMessageNear(chatId, at),
      runRoutine: (id) => this.runActionFile(id, {}, this.proactive.helper() ?? undefined, 'offer'),
      draftTask: (display, prompt) => this.startDraftTask(display, prompt),
      showDraft: (draft) => {
        this.windows.showPanel(true)
        this.windows.panel?.webContents.send(CH.habitDraft, draft)
      },
      emit: () => this.emit(),
      log: (code) => console.warn(`habits: ${code}`),
    })
    this.proactive = new ProactiveService({
      store: this.store,
      habits: this.habits,
      onHabitAccepted: () => this.bump((p) => ({ ...p, habitsAccepted: p.habitsAccepted + 1 })),
      routineFiles: this.routineFiles,
      signals: new SignalWatcher(join(data, 'signals'), (signal) => this.proactive.onSignal(signal), warn),
      steps: { run: (step, link) => steps.run(step, link), knownShortcuts: () => steps.knownShortcuts(), homeDir: homedir() },
      offRecord: {
        available: (id) => {
          const agent = this.agentOfId(id)
          // An offer is not made when Local only is on for offers and nothing local can run it (D71).
          return this.offRecord.available(agent) && resolveRoute('offers', this.localPrefs.routes, this.local, agent, localNeed('offers', true), this.localPrefs.model, totalmem()).where !== 'blocked'
        },
        start: (id, display, prompt, opts) => this.startProactiveTask(id, display, prompt, opts),
        all: () => this.offRecord.all(),
        wipe: () => this.offRecord.wipe(),
      },
      details: {
        open: () => this.windows.showQuickBar(() => this.windows.quickBar?.webContents.send(CH.quickBarShown, { listen: false })),
        close: () => this.hideQuickBar(),
      },
      shortcuts: () => this.shortcuts,
      cards: () => this.recipeCards.views(),
      hooks: () => this.hookStatus,
      sensors: new SensorHost(
        () => this.uv,
        (sample) => {
          this.proactive.onSample(sample)
          this.refreshAmbient()
        },
        warn,
      ),
      now: () => Date.now(),
      emit: () => this.emit(true),
      helpers: () => [...this.sessions.values()].map((s) => ({ id: s.id, busy: s.task !== null })),
      desktopHeld: () => this.desktopHolderId !== null,
      helperTasksRunning: () => [...this.sessions.values()].filter((s) => s.task).length,
      system: () => ({ idleS: powerMonitor.getSystemIdleTime(), locked: powerMonitor.getSystemIdleState(1) === 'locked' }),
      excludePids: () => this.selfPids(),
      // Error codes only: never a sample, a title or a nudge.
      log: warn,
      setTimer: (fn, ms) => setTimeout(fn, ms),
      clearTimer: (h) => clearTimeout(h as NodeJS.Timeout),
    })
    // Any way the quick bar goes away (Esc, a click elsewhere) ends a waiting "Take over" like Not now.
    this.windows.onQuickBarHide = () => this.proactive.cancelDetails()
    // Catch up quietly on milestones reached before they were tracked (helpers open now,
    // tasks finished before): unlock them without announcing each one.
    const caughtUp = { ...this.progress, helpers: Math.max(this.progress.helpers, this.sessions.size) }
    const earnedNow = newlyUnlocked(caughtUp, this.owned)
    this.progress = caughtUp
    this.store.set('progress', caughtUp)
    if (earnedNow.length > 0) {
      this.owned = [...this.owned, ...earnedNow]
      this.store.set('unlocked', this.owned)
    }
  }

  // ---- sessions --------------------------------------------------------------

  private loadSessions(): void {
    const saved = this.store.get<SessionRecord[]>('sessions', []).filter((r) => r && typeof r.id === 'string' && isLook(r.look)).slice(0, MAX_GHOSTS).map(withoutGuide)
    const dock = this.store.get<unknown>('dock', null)
    // Before ghosts docked, each wandered from its own spot. Once: only the first stays out,
    // in the corner it was nearest.
    // Klip, the primary agent, is always first (D78); an older install's first agent becomes it.
    const records = withPrimary(isDock(dock) ? saved : saved.map((r, i) => ({ ...r, hidden: i > 0 })))
    if (isDock(dock)) this.dock = dock
    else {
      const was = saved[0]?.home
      this.dock = was ? this.windows.dockAt(was.x, was.y) : this.dock
      this.store.set('dock', this.dock)
    }
    for (const r of records) this.addSession(r)
    this.looks = rememberLooks(this.looks, records)
    if (records.length && (!isDock(dock) || records.some((r, i) => r !== saved[i]))) this.saveSessions()
    if (this.sessions.size === 0) {
      const first = this.createGhost(false)
      // Messages from before multiple ghosts existed belong to the first ghost.
      if (first) {
        this.store.adoptOrphanMessages(first.chatId)
        first.messages = this.store.messages(first.chatId)
      }
    }
    const selected = this.store.get<string | null>('selectedSession', null)
    this.selectedId = selected && this.sessions.has(selected) ? selected : ([...this.sessions.keys()][0] ?? null)
  }

  private addSession(record: SessionRecord): Session {
    const s = new Session(record, () => this.emit(true))
    s.chats = this.store.chats(record.id)
    if (s.chats.length === 0) {
      // A ghost from before chats existed: its messages are keyed by its own id, so that
      // becomes the id of its first chat.
      const first = this.store.firstUserMessage(record.id)
      const chat: ChatRecord = { id: record.id, ghostId: record.id, title: first ? chatTitle(first.text) : '', createdAt: record.createdAt, updatedAt: this.store.lastMessageAt(record.id) ?? record.createdAt, agent: null, resume: null }
      this.store.saveChat(chat)
      s.chats = [chat]
    }
    s.chatId = s.chats.some((c) => c.id === record.chatId) ? record.chatId! : s.chats[0]!.id
    s.messages = this.store.messages(s.chatId)
    this.sessions.set(record.id, s)
    return s
  }

  private currentChat(s: Session): ChatRecord {
    return s.chats.find((c) => c.id === s.chatId)!
  }

  private touchChat(s: Session, patch: Partial<ChatRecord>): void {
    const c = { ...this.currentChat(s), ...patch, updatedAt: Date.now() }
    s.chats = [c, ...s.chats.filter((x) => x.id !== c.id)]
    this.store.saveChat(c)
  }

  private showChat(s: Session, chatId: string): void {
    s.chatId = chatId
    s.messages = this.store.messages(chatId)
    s.record = { ...s.record, chatId }
    this.saveSessions()
    this.emit()
  }

  /** A fresh chat with the same ghost. Reuses the current chat if it is still empty. */
  newChat(sessionId: unknown): void {
    const s = typeof sessionId === 'string' ? this.sessions.get(sessionId) : undefined
    if (!s || s.task) return
    if (s.messages.length === 0) return
    const now = Date.now()
    const chat: ChatRecord = { id: randomUUID(), ghostId: s.id, title: '', createdAt: now, updatedAt: now, agent: null, resume: null }
    this.store.saveChat(chat)
    s.chats = [chat, ...s.chats]
    this.showChat(s, chat.id)
  }

  openChat(sessionId: unknown, chatId: unknown): void {
    const s = typeof sessionId === 'string' ? this.sessions.get(sessionId) : undefined
    if (!s || s.task || typeof chatId !== 'string' || !s.chats.some((c) => c.id === chatId) || chatId === s.chatId) return
    this.showChat(s, chatId)
  }

  deleteChat(sessionId: unknown, chatId: unknown): void {
    const s = typeof sessionId === 'string' ? this.sessions.get(sessionId) : undefined
    if (!s || typeof chatId !== 'string' || !s.chats.some((c) => c.id === chatId)) return
    if (s.task && chatId === s.chatId) return
    const next = chatAfterDelete(s.chats, chatId, s.chatId)
    this.store.deleteChat(chatId)
    s.chats = s.chats.filter((c) => c.id !== chatId)
    if (s.backendChat === chatId) s.backendChat = null
    if (next) {
      if (next !== s.chatId) this.showChat(s, next)
      else this.emit()
      return
    }
    const now = Date.now()
    const fresh: ChatRecord = { id: randomUUID(), ghostId: s.id, title: '', createdAt: now, updatedAt: now, agent: null, resume: null }
    this.store.saveChat(fresh)
    s.chats = [fresh]
    this.showChat(s, fresh.id)
  }

  /**
   * Point the ghost's backend at the current chat's own conversation: resume the CLI
   * thread or session saved for this chat, or start fresh. Called before each turn.
   */
  private attachChat(s: Session, agent: BackendId, backend: Backend): void {
    if (s.backendChat === s.chatId) return
    backend.reset()
    const chat = this.currentChat(s)
    if (chat.resume && chat.agent === agent) backend.resumeFrom(chat.resume)
    else if (chat.resume && chat.agent && chat.agent !== agent) {
      const was = this.setup.backends.find((b) => b.id === chat.agent)?.name ?? 'another agent CLI'
      const now = this.setup.backends.find((b) => b.id === agent)?.name ?? 'This agent CLI'
      this.addMessage(s, 'system', `This chat started with ${was}. ${now} can’t read that conversation, so it starts fresh from here.`)
    }
    s.backendChat = s.chatId
  }

  private saveSessions(): void {
    const records = [...this.sessions.values()].map((s) => s.record)
    this.store.set('sessions', records)
    // Each color remembers what it is called and wears, so it comes back the same.
    this.looks = rememberLooks(this.looks, records)
    this.store.set('looks', this.looks)
  }

  // ---- doodle mode (display only) --------------------------------------------

  private doodle: { msg: DoodleMessage; at: number } | null = null
  private doodleTimer: ReturnType<typeof setTimeout> | null = null

  private dismissed: Dismissed | null = null
  /** The agent that drew the current marks, for the Next button. */
  private doodleBy: string | null = null
  private doodleCalls = false

  /**
   * Marks from the agent, already checked whole. A new set (new window id) is announced in the chat and
   * starts its 30-second timer. The same set sent again (re-placed after a scroll) keeps its timer, and
   * never brings back what the user removed. Pointer marks fade after POINTER_TTL_MS; notes stay until closed.
   */
  private showDoodle(sessionId: string, incoming: DoodleMessage | null): void {
    const known = incoming !== null && (this.doodle?.msg.windowId === incoming.windowId || this.dismissed?.windowId === incoming.windowId)
    const sameSet = known && this.doodle !== null
    if (incoming && !known) this.dismissed = null
    const whole = withoutDismissed(incoming, this.dismissed)
    if (incoming && !known) this.doodleBy = sessionId
    // During a call the notes' words go to the chat, not the screen, unless the user allowed them.
    const { shown, held } = whole ? forCall(whole, this.doodleCalls) : { shown: null, held: [] }
    if (!known && this.doodleTimer) {
      clearTimeout(this.doodleTimer)
      this.doodleTimer = null
    }
    if (whole && !known) {
      const s = this.sessions.get(sessionId)
      if (s) {
        this.addMessage(s, 'system', describeMarks(whole))
        if (held.length > 0) this.addMessage(s, 'system', describeHeldNotes(held))
      }
    }
    if (!shown) {
      if (!incoming) this.dismissed = null
      if (this.doodleTimer) clearTimeout(this.doodleTimer)
      this.doodleTimer = null
      this.doodle = null
      this.syncDoodleEscape()
      this.emit()
      return
    }
    this.doodle = { msg: shown, at: sameSet ? this.doodle!.at : Date.now() }
    if (!sameSet && shown.marks.some((m) => m.kind !== 'note')) {
      this.doodleTimer = setTimeout(() => {
        if (!this.doodle) return
        const marks = alive(this.doodle.msg.marks, POINTER_TTL_MS)
        this.doodle = marks.length > 0 ? { msg: { ...this.doodle.msg, marks }, at: this.doodle.at } : null
        this.doodleTimer = null
        this.syncDoodleEscape()
        this.emit()
      }, POINTER_TTL_MS)
    }
    this.syncDoodleEscape()
    this.emit()
  }

  setDoodleCalls(on: unknown): void {
    if (typeof on !== 'boolean') return
    this.doodleCalls = on
    this.store.set('doodleCalls', on)
    this.emit()
  }

  /** Whether marks that fade are on screen: the only time Esc clears them. */
  private hasPointerMarks(): boolean {
    return this.doodle !== null && this.doodle.msg.marks.some((m) => m.kind !== 'note')
  }

  /**
   * Esc clears fading marks, but only while they are on screen (at most 30 seconds): holding Esc longer would
   * take the key from every other app. The doodle bar says so. A running task keeps Esc for itself (stop).
   */
  private syncDoodleEscape(): void {
    const wanted = this.hasPointerMarks() || this.desktopHolderId !== null || this.paused !== null
    if (wanted && !this.escapeRegistered) this.registerEscape()
    else if (!wanted && this.escapeRegistered) {
      globalShortcut.unregister('Escape')
      this.escapeRegistered = false
    }
  }

  /** The Next button: ask the agent that drew the route to mark the next step. Same door as typing. */
  markNext(): void {
    const id = this.doodleBy && this.sessions.has(this.doodleBy) ? this.doodleBy : this.main()?.id
    if (id) this.sendPrompt(id, NEXT_STEP_TEXT, { show: true })
  }

  clearDoodles(): void {
    if (!this.doodle) return
    this.dismissed = { windowId: this.doodle.msg.windowId, ids: [], all: true }
    this.doodle = null
    if (this.doodleTimer) clearTimeout(this.doodleTimer)
    this.doodleTimer = null
    this.syncDoodleEscape()
    this.emit()
  }

  removeMark(markId: unknown): void {
    if (typeof markId !== 'string' || !this.doodle) return
    const windowId = this.doodle.msg.windowId
    const ids = [...(this.dismissed?.windowId === windowId ? this.dismissed.ids : []), markId]
    this.dismissed = { windowId, ids, all: false }
    const marks = this.doodle.msg.marks.filter((m) => m.id !== markId)
    this.doodle = marks.length > 0 ? { msg: { ...this.doodle.msg, marks }, at: this.doodle.at } : null
    this.syncDoodleEscape()
    this.emit()
  }

  private selected(): Session | null {
    return this.selectedId ? (this.sessions.get(this.selectedId) ?? null) : null
  }

  /** A new helper. A template sets its role, Brain level, traits and approval setting. */
  createGhost(select = true, templateId?: unknown): Session | null {
    const taken = [...this.sessions.values()].map((s) => ({ name: s.record.name, look: s.record.look }))
    const remembered = pickIdentity(taken, this.looks, Math.random)
    if (!remembered) return null
    const t = template(templateId)
    // A new agent starts with Remote control off: it looks and points until the user lets it use
    // the mouse and keyboard, from the offer under its first reply that needs them ("Show the
    // action before it happens"). An agent remembered from before keeps what it had.
    const isNew = this.looks[remembered.look] === undefined
    const identity = t
      ? { ...remembered, template: t.id, role: t.role, personality: { pace: t.pace, traits: [...t.traits] }, ask: t.ask, lookOnly: t.lookOnly || isNew, model: null }
      : { ...remembered, lookOnly: remembered.lookOnly || isNew }
    // Only the first helper floats on the desktop until the user shows another.
    const first = this.sessions.size === 0
    const s = this.addSession({ id: randomUUID(), ...identity, ...(first ? { name: KLIP_NAME, primary: true } : {}), hidden: this.sessions.size > 0, createdAt: Date.now() })
    if (this.isReady()) s.reduce({ type: 'backend.ready' })
    else s.reduce({ type: 'backend.offline', message: SETUP_MESSAGE })
    this.saveSessions()
    if (this.sessions.size > this.progress.helpers) this.advance(select ? s : null, { ...this.progress, helpers: this.sessions.size })
    if (select) {
      this.selectGhost(s.id)
      this.windows.showPanel(true)
    }
    this.emit()
    return s
  }

  closeGhost(id: unknown): void {
    if (typeof id !== 'string') return
    const s = this.sessions.get(id)
    if (!s || this.sessions.size <= 1 || s.record.primary) return
    if (s.task) this.abort(id, 'stop_button')
    this.releaseDesktop(id)
    s.dispose()
    this.bridge.revoke(id)
    this.store.deleteChatsOf(id)
    const wasMain = this.main() === s
    this.sessions.delete(id)
    const next = this.main()
    if (wasMain && next) next.record = { ...next.record, hidden: false }
    this.proactive.helperClosed(id)
    if (this.selectedId === id) this.selectedId = [...this.sessions.keys()][0] ?? null
    this.store.set('selectedSession', this.selectedId)
    this.saveSessions()
    this.emit()
  }

  selectGhost(id: unknown): void {
    if (typeof id !== 'string' || !this.sessions.has(id)) return
    this.selectedId = id
    this.sessions.get(id)!.unread = false
    this.store.set('selectedSession', id)
    this.windows.followSelection()
    this.emit()
  }

  private main(): Session | null {
    return [...this.sessions.values()][0] ?? null
  }

  /** Put the helpers in the user's order. The first is the one on the desktop, so a new first takes the old one's place there. */
  reorderGhosts(raw: unknown): void {
    if (!Array.isArray(raw) || raw.length !== this.sessions.size || new Set(raw).size !== raw.length) return
    if (!raw.every((id) => typeof id === 'string' && this.sessions.has(id))) return
    if (this.sessions.get(raw[0] as string)?.record.primary !== true) return // Klip stays first
    const before = this.main()
    const ordered = (raw as string[]).map((id) => this.sessions.get(id)!)
    this.sessions = new Map(ordered.map((s) => [s.id, s]))
    const after = this.main()
    if (before && after && before !== after) {
      const was = before.record.hidden
      before.record = { ...before.record, hidden: after.record.hidden }
      after.record = { ...after.record, hidden: was }
    }
    this.saveSessions()
    this.emit()
  }

  /** Clicking a ghost on the desktop: show its chat, or hide the panel if it is already showing. */
  openGhost(id: unknown): void {
    if (typeof id !== 'string' || !this.sessions.has(id)) return
    this.sessions.get(id)?.touch()
    // The same click arriving twice must not open the chat and then close it.
    if (this.windows.panelJustShown() && this.selectedId === id) return
    // Focus the click itself gave the panel (Klip activating from another app) is not "already open".
    if (this.selectedId === id && this.windows.panelOpen() && !this.windows.panelJustFocused()) {
      this.windows.togglePanel()
      return
    }
    this.proactive.onKlipUse('panel', 'long')
    this.selectGhost(id)
    this.windows.showPanel(true)
  }

  // ---- lifecycle -------------------------------------------------------------

  async start(): Promise<void> {
    await this.bridge.listen()
    this.windows.onDisplaysChanged = () => this.emit()
    this.windows.onPanelShownOrHidden = () => {
      // Opening the chat reads its reply.
      const s = this.selectedId ? this.sessions.get(this.selectedId) : undefined
      if (s && this.windows.panelVisible()) s.unread = false
      this.emit()
    }
    this.windows.createOverlays()
    this.windows.createPanel()
    this.windows.createQuickBar()
    this.menuBar = new MenuBar({
      open: (id) => (id ? this.openPanel(id) : this.windows.showPanel(true)),
      stopAll: () => this.stopAll(),
      setPaused: (on) => this.setPaused(on),
      setAllHidden: (hidden) => {
        this.proactive.onKlipUse('hide', 'long')
        this.setAllHidden(hidden)
      },
      setQuiet: (quiet) => void this.proactive.setSettings({ pausedUntil: quiet ? Date.now() + 60 * 60_000 : null }),
      setProactive: (on) => {
        const r = on ? this.proactive.setSettings({ on: true }) : this.proactive.setSettings({ on: false })
        // First time, or no helper picked: the pact and the picker are in Settings.
        if (!r.ok) this.windows.showPanel(true, 'settings')
      },
      wipeProactive: () => this.proactive.wipe('user'),
      clearDoodles: () => this.clearDoodles(),
      quit: () => app.quit(),
    })
    this.menuBar.create()
    // First free combination wins; the panel shows which ones work.
    const register = (keys: string[], fn: () => void) => keys.find((k) => globalShortcut.register(k, fn)) ?? null
    this.shortcuts = {
      panel: register([...DEFAULT_SHORTCUTS.panel.keys], () => {
        this.proactive.onKlipUse('panel', 'short')
        this.windows.togglePanel()
      }),
      quickBar: register([...DEFAULT_SHORTCUTS.quickBar.keys], () => this.toggleQuickBar()),
      dictate: register([...DEFAULT_SHORTCUTS.dictate.keys], () => this.dictateShortcut()),
      hideAll: register([...DEFAULT_SHORTCUTS.hideAll.keys], () => {
        this.proactive.onKlipUse('hide', 'short')
        this.setAllHidden(!this.allHidden)
      }),
      stopAll: register([...DEFAULT_SHORTCUTS.stopAll.keys], () => {
        this.proactive.onKlipUse('stop', 'short')
        this.stopAll()
      }),
      pause: register([...DEFAULT_SHORTCUTS.pause.keys], () => this.proactive.togglePause()),
      pauseAgents: register([...DEFAULT_SHORTCUTS.pauseAgents.keys], () => this.setPaused(this.paused === null)),
    }
    this.initLoginItem()
    await this.recheckSetup()
    // Sensing needs the desktop tools, which setup just found.
    this.proactive.start()
    // Habit memory: habits.md in step with the log, and in development a seeded history (KLIP_HABITS_SEED, never packaged).
    const seed = seedRoutine(process.env, app.isPackaged)
    if (seed) this.habits.requestSeed(() => seedRecords(Date.now(), seed))
    this.habits.start()
    if (!this.isReady() || this.setup.permissions === null) this.windows.showPanel(true)
    // Permissions granted in System Settings show up without pressing Check again.
    // Usage limits move as helpers work (and in the user's own CLI sessions): check every ten minutes.
    this.usagePoll = setInterval(() => {
      for (const b of this.setup.backends) if (b.installed && !b.problem) void this.usage.refresh(b.id)
    }, 10 * 60_000)
    this.setupPoll = setInterval(() => {
      if (this.setup.checking) return
      const open = this.windows.panel?.isVisible()
      if (Date.now() < this.watchPermissionsUntil) void this.refreshPermissions()
      else if (!this.isReady() && open) void this.recheckSetup()
      else if (!this.screenAllowed() && open) void this.refreshPermissions()
    }, 3000)
  }

  shutdown(): void {
    // First: forget proactive context before anything else can stall (section 8.6).
    this.proactive.dispose()
    if (this.setupPoll) clearInterval(this.setupPoll)
    if (this.usagePoll) clearInterval(this.usagePoll)
    this.sender.cancel()
    this.practiceKit?.dispose()
    this.usage.dispose()
    this.menuBar?.dispose()
    this.hey.dispose()
    this.voice.hush()
    this.dictation.dispose()
    for (const s of this.sessions.values()) {
      this.abort(s.id, 'quit')
      s.dispose()
    }
    this.bridge.close()
    this.store.close()
  }

  // ---- snapshot --------------------------------------------------------------

  snapshot(): AppSnapshot {
    const proactive = this.proactive.view()
    const views = [...this.sessions.values()].map((s) => {
      const job = s.task?.jobId ? this.jobs.get(s.task.jobId) : undefined
      const lead = job ? this.sessions.get(job.leadId) : undefined
      const leading = Boolean(s.task && [...this.jobs.values()].some((j) => j.leadTaskId === s.task!.id))
      const view = s.view(this.approvalMode, s.id === this.desktopHolderId, this.windows.peekSpot(this.peek, 0), lead ? 'helper' : leading ? 'lead' : null, lead?.name ?? null)
      if (!s.task) return view
      const live = liveSteps(this.activity.filter((a) => a.taskId === s.task!.id))
      return { ...view, steps: live.steps, stepsMore: live.more, plan: s.task.plan ?? null }
    })
    // Whoever is on the desktop lines up along the edge, so nobody sits on anybody. A hidden
    // helper out only for a nudge pops out of the same edge.
    let slot = 0
    const sessions = views.map((v) => {
      if (!onDesktop(v, this.allHidden, proactive.nudge?.helperId)) return v
      return { ...v, home: this.windows.peekSpot(this.peek, slot++) }
    })
    return {
      sessions,
      selectedId: this.selectedId,
      chatOpenFor: this.windows.panelVisible() ? this.selectedId : null,
      desktopHolderId: this.desktopHolderId,
      paused: this.pausedNow(),
      onBattery: this.onBattery,
      setup: this.setup,
      wardrobe: this.wardrobeState(),
      approvalMode: this.approvalMode,
      maxGhosts: MAX_GHOSTS,
      displays: this.windows.displays(),
      peekEdge: this.peek.edge,
      remoteNoticeSeen: this.remoteNoticeSeen,
      local: this.localView(),
      allHidden: this.allHidden,
      doodle: this.doodle?.msg ?? null,
      doodleCalls: this.doodleCalls,
      labs: this.labs,
      login: this.login,
      skills: { on: this.useSkills, byAgent: this.skills },
      notify: this.notify,
      voice: this.voice.view(),
      models: this.models.all(),
      usage: this.usage.all(),
      usageSpend: this.usage.spends(),
      connections: this.mcp.view(),
      crew: [...this.jobs.values()].slice(-20).map(({ id, leadId, helperId, task, status, startedAt }) => ({ id, leadId, helperId, task, status, startedAt })),
      shortcuts: this.shortcuts,
      proactive,
      actions: { files: this.actionFiles.views(), dir: this.actionFiles.dir, agents: [...this.sessions.values()].filter((s) => this.offRecord.available(this.agentOf(s))).map((s) => s.id) },
      ambient: { allowed: this.ambientNow(), level: proactive.settings.wander },
      abortMs: this.abortMs,
    }
  }

  /** Whether idle ghosts may stroll: calm everywhere, and a fresh read of the screen to prove it. */
  private ambientNow(): boolean {
    const all = [...this.sessions.values()]
    return ambientAllowed({
      ...this.proactive.ambientFacts(),
      working: all.some((s) => s.task !== null || isPossessing(s.ghost)),
      asking: all.some((s) => s.approvals.current !== null),
      unread: all.some((s) => s.unread),
    })
  }

  /** The sensor ticks every couple of seconds. Tell the overlays only when strolling flips on or off, so a keystroke ends one at once. */
  private refreshAmbient(): void {
    const allowed = this.ambientNow()
    if (allowed !== this.ambientLast) {
      this.ambientLast = allowed
      this.emit()
    }
  }

  /**
   * Tell the windows something changed. The first change in a quiet moment goes out at once;
   * a burst (a reply streaming in) is folded into one send per 60 ms, with the latest state.
   * Urgent changes (an approval card, an abort, the end of a task, a nudge) never wait.
   */
  /** The power source changed: idle agents go still sooner on battery, and the sensor helper samples less often. */
  setOnBattery(on: boolean): void {
    if (on === this.onBattery) return
    this.onBattery = on
    this.proactive?.setOnBattery(on)
    this.emit()
  }

  private emit(urgent = false): void {
    this.sender.call(urgent)
  }

  private readonly sender = makeThrottle(
    60,
    () => this.send(),
    () => Date.now(),
    (fn, ms) => setTimeout(fn, ms),
    (h) => clearTimeout(h as NodeJS.Timeout),
  )

  /** Build the snapshot once, project it for each kind of window, and send. Several calls in one tick make one send. */
  private send(): void {
    if (this.emitQueued) return
    this.emitQueued = true
    queueMicrotask(() => {
      this.emitQueued = false
      this.windows.setForceClickThrough([...this.sessions.values()].some((s) => isPossessing(s.ghost)))
      // While an agent reads a window, the chat fades so the window shows through (D60).
      this.windows.dimPanel(anyScanning([...this.sessions.values()]))
      const t0 = performance.now()
      const snap = this.snapshot()
      this.meter?.build(performance.now() - t0)
      // Voice speaks what just appeared: an approval, a tip, a finished reply.
      this.voice.observe(snap.sessions, snap.proactive.nudge)
      this.windows.broadcastWith(CH.snapshot, (kind) => {
        const payload = project(snap, kind)
        this.meter?.send(kind, payload)
        return payload
      })
      this.menuBar?.update(snap)
    })
  }

  /** What a window of this kind gets when it asks for the snapshot (on load). */
  snapshotFor(kind: WindowKind): AppSnapshot {
    return project(this.snapshot(), kind)
  }

  private dispatch(s: Session, event: GhostEvent): void {
    s.reduce(event)
    if (s.settleTimer) clearTimeout(s.settleTimer)
    if (s.ghost.status === 'done' || s.ghost.status === 'error' || s.ghost.status === 'aborted') {
      s.settleTimer = setTimeout(() => this.dispatch(s, { type: 'settle' }), SETTLE_MS)
    }
    this.emit()
  }

  // ---- setup -----------------------------------------------------------------

  private isReady(): boolean {
    const s = this.setup
    const backend = s.backends.find((b) => b.id === s.selected)
    return Boolean(backend?.installed && !backend.problem && !s.ghostHandsProblem && s.disclosureAccepted)
  }

  /** macOS lets helpers see and use the screen. Chat works without it. */
  private screenAllowed(): boolean {
    const p = this.setup.permissions
    return Boolean(p?.accessibility && p.screenRecording)
  }

  async recheckSetup(promptForPermissions = false): Promise<void> {
    this.setup = { ...this.setup, checking: true }
    this.emit()
    const backends = await Promise.all(Object.values(this.probes).map((b) => b.detect()))
    let selected = this.setup.selected
    const usable = (id: BackendId | null) => backends.some((b) => b.id === id && b.installed && !b.problem)
    if (!usable(selected)) selected = backends.find((b) => b.installed && !b.problem)?.id ?? selected ?? backends.find((b) => b.installed)?.id ?? 'kiro'

    let permissions: Permissions | null = null
    let ghostHandsProblem: string | null = null
    const uv = locateUv()
    if ('problem' in uv) {
      ghostHandsProblem = uv.problem
      this.uv = null
    } else {
      this.uv = uv.path
      try {
        permissions = (await probe(uv.path, promptForPermissions)).permissions
      } catch (err) {
        ghostHandsProblem = `ghost-hands could not start: ${err instanceof Error ? err.message : String(err)}`
      }
    }
    this.setup = { ...this.setup, checking: false, backends, selected, permissions, ghostHandsProblem }
    this.store.set('backend', selected)
    this.syncReadiness()
    this.emit()
    // Learn what each installed CLI offers, in the background.
    for (const b of backends) if (b.installed && !b.problem) void this.models.refresh(b.id)
    // And how much of its usage limit is left, for the helpers' moods.
    for (const b of backends) if (b.installed && !b.problem) void this.usage.refresh(b.id)
  }

  /** Ghosts are awake only when every setup step is done. */
  private syncReadiness(): void {
    const ready = this.isReady()
    // The first time everything is set up, the practice task is offered once.
    if (ready && this.setup.practice === null) this.setPractice('offered')
    for (const s of this.sessions.values()) {
      if (s.task) continue
      if (ready) s.reduce({ type: 'backend.ready' })
      else if (s.ghost.status !== 'offline' || s.ghost.message !== SETUP_MESSAGE) s.reduce({ type: 'backend.offline', message: SETUP_MESSAGE })
    }
    this.emit()
  }

  async openPermissionSettings(kind: keyof Permissions): Promise<void> {
    // Klip notices the switch being flipped by itself, even with its windows closed.
    this.watchPermissionsUntil = Date.now() + PERMISSION_WATCH_MS
    // Asking from Klip itself (not only its Python helper) puts "Klip" in the list in System Settings and
    // shows macOS's own prompt, so the user only flips a switch.
    if (app.isPackaged) await this.askMacFromKlip(kind)
    if (this.uv) await probe(this.uv, kind).catch(() => undefined)
    await shell.openExternal(PERMISSION_URLS[kind])
  }

  private async askMacFromKlip(kind: keyof Permissions): Promise<void> {
    try {
      if (kind === 'accessibility') systemPreferences.isTrustedAccessibilityClient(true)
      // Asking for a screen picture is what makes macOS list the app under Screen Recording.
      else await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1, height: 1 } })
    } catch {
      // The helper's own request and the Settings page below still work.
    }
  }

  /**
   * For a switch that is on in System Settings but still reads "off": an app that was rebuilt or moved
   * leaves a stale entry. Clearing it and asking again gives a fresh one.
   */
  async resetPermissions(): Promise<void> {
    if (app.isPackaged) {
      for (const service of ['Accessibility', 'ScreenCapture']) {
        await new Promise<void>((done) => execFile('/usr/bin/tccutil', ['reset', service, 'dev.kirogo.app'], () => done()))
      }
    }
    await this.refreshPermissions()
    await this.openPermissionSettings(this.setup.permissions?.accessibility ? 'screenRecording' : 'accessibility')
  }

  /** Just the macOS permissions, without the rest of setup's checks. Stops watching once both are on. */
  private async refreshPermissions(): Promise<void> {
    if (!this.uv) return
    const watching = Date.now() < this.watchPermissionsUntil
    const permissions = (await probe(this.uv).catch(() => null))?.permissions
    if (!permissions) return
    if (permissions.accessibility && permissions.screenRecording) this.watchPermissionsUntil = 0
    const p = this.setup.permissions
    if (p?.accessibility === permissions.accessibility && p.screenRecording === permissions.screenRecording) return
    this.setup = { ...this.setup, permissions }
    this.syncReadiness()
    if (Date.now() < this.practiceWaitsUntil && this.screenAllowed()) void this.startPractice()
    // One done: go straight to the other, so it's one trip through Settings.
    if (watching && permissions.accessibility !== permissions.screenRecording) void this.openPermissionSettings(permissions.accessibility ? 'screenRecording' : 'accessibility')
  }

  private setPractice(v: 'offered' | 'skipped' | 'done' | null): void {
    this.setup = { ...this.setup, practice: v }
    this.store.set('practice', v)
    this.emit()
  }

  skipPractice(): void {
    this.practiceWaitsUntil = 0
    if (this.setup.practice !== 'done') this.setPractice('skipped')
  }

  /** The ghost that runs the practice task: an Errands ghost, a new one if there is room, else the selected one. */
  private practiceGhost(): Session | null {
    const errands = [...this.sessions.values()].find((x) => x.record.template === 'errands' && !x.task)
    if (errands) return errands
    const created = this.createGhost(false, 'errands')
    if (created) return created
    const selected = this.selectedId ? this.sessions.get(this.selectedId) : undefined
    return selected && !selected.task ? selected : null
  }

  /**
   * The first-run practice task (.kiro/specs/first-run-and-release): the hero task on made-up
   * files, ending at a real approval card. If macOS permissions are missing it walks the user
   * through both in one visit and starts by itself when they are on.
   */
  async startPractice(): Promise<void> {
    if (!this.isReady() || this.practiceKit) return
    const s = this.practiceGhost()
    if (!s) {
      const busy = this.selectedId ? this.sessions.get(this.selectedId) : undefined
      if (busy) this.addMessage(busy, 'system', 'Wait for the current task to finish, then try the practice task again.')
      return
    }
    this.selectGhost(s.id)
    this.windows.showPanel(true)
    this.setGhostLookOnly(s.id, false)
    if (!this.screenAllowed()) {
      this.practiceWaitsUntil = Date.now() + PRACTICE_PERMISSION_MS
      this.addMessage(s, 'system', 'To watch a ghost work, turn on Klip under Accessibility, then Screen Recording. I will take you to each, and start the practice task when both are on.')
      await this.enableRemoteControl(s.id)
      return
    }
    this.practiceWaitsUntil = 0
    let kit: PracticeKit
    try {
      kit = createPracticeKit(app.getPath('userData'))
    } catch {
      this.addMessage(s, 'system', 'Klip couldn’t make the practice files. Try again, or give it a task of your own.')
      return
    }
    this.practiceKit = kit
    this.practiceSessionId = s.id
    this.addMessage(s, 'system', 'Opening a practice receipt and a practice expense form. They hold made-up numbers, and nothing is sent anywhere.')
    void shell.openPath(kit.receipt)
    void shell.openPath(kit.form)
    // Give the two windows a moment to open before the ghost looks.
    setTimeout(() => {
      if (this.practiceKit === kit) this.sendPrompt(s.id, kit.prompt, {})
    }, 2500)
  }

  /** The practice task ended or was stopped: its files go, and an ok finish means it won't be offered again. */
  private finishPractice(sessionId: string, outcome: 'ok' | 'error' | 'cancelled'): void {
    if (!this.practiceKit || this.practiceSessionId !== sessionId) return
    this.practiceKit.dispose()
    this.practiceKit = null
    this.practiceSessionId = null
    if (outcome === 'ok') this.setPractice('done')
  }

  /** The one switch for remote control: clears look-only, then opens whatever macOS still needs. */
  async enableRemoteControl(sessionId: unknown): Promise<void> {
    this.setGhostLookOnly(sessionId, false)
    const p = this.setup.permissions
    if (p && !p.accessibility) await this.openPermissionSettings('accessibility')
    else if (p && !p.screenRecording) await this.openPermissionSettings('screenRecording')
  }

  /** Runs on a model on this Mac: its own Local pick, or it follows the default and the default is Local. */
  private isLocal(s: Session): boolean {
    return s.record.local === true || (s.record.backend == null && this.localDefault)
  }

  /** The agent CLI a helper's tasks go through. A Local one goes through a CLI that can point at Ollama. */
  private agentOf(s: Session): BackendId | null {
    if (s.record.backend == null && this.localDefault) {
      const via = localAgentFor(this.setup.backends)
      if (via === 'claude' || via === 'codex') return via
    }
    return s.record.backend ?? this.setup.selected
  }

  private agentOfId(id: string): BackendId | null {
    const s = this.sessions.get(id)
    return s ? this.agentOf(s) : this.setup.selected
  }

  /** Local as the default AI app: every agent set to Default runs on this Mac (D71). */
  setDefaultLocal(on: unknown): { ok: true } | { ok: false; error: string } {
    if (typeof on !== 'boolean') return { ok: false, error: 'Unknown setting.' }
    if ([...this.sessions.values()].some((s) => s.task)) return { ok: false, error: 'You can switch once your agents finish their tasks.' }
    if (on && !localAgentFor(this.setup.backends)) return { ok: false, error: 'Local needs Claude Code or Codex installed. Klip uses it to talk to the model on this Mac.' }
    this.localDefault = on
    this.store.set('localDefault', on)
    this.emit()
    return { ok: true }
  }

  selectBackend(id: BackendId): void {
    if ([...this.sessions.values()].some((s) => s.task) || !(id in this.probes)) return
    this.localDefault = false
    this.store.set('localDefault', false)
    this.setup = { ...this.setup, selected: id }
    this.store.set('backend', id)
    this.emit()
    void this.recheckSetup()
  }

  acceptDisclosure(): void {
    this.setup = { ...this.setup, disclosureAccepted: true }
    this.store.set('disclosureAccepted', true)
    this.syncReadiness()
  }

  /** Takes effect from the next action. Only the user can change it, from the panel. */
  setApprovalMode(mode: unknown): void {
    if (!isApprovalMode(mode)) return
    this.approvalMode = mode
    this.store.set('approvalMode', mode)
    // A settings click never approves anything: cards already showing wait for the user's answer.
    this.emit()
  }

  // ---- chat ------------------------------------------------------------------

  private addMessage(s: Session, role: ChatMessage['role'], text: string, id: string = randomUUID(), files: string[] = [], extra: Partial<ChatMessage> = {}): ChatMessage {
    const m: ChatMessage = { id, role, text, at: Date.now(), ...(files.length ? { files } : {}), ...extra }
    // An off-the-record task's messages live in memory only (proactive section 8.7).
    if (s.task?.offRecord) {
      this.offRecord.put(s.id, m)
      this.emit()
      return m
    }
    s.messages = [...s.messages, m].slice(-300)
    this.store.saveMessage(s.chatId, m)
    this.touchChat(s, role === 'user' && !this.currentChat(s).title ? { title: chatTitle(text) } : {})
    if (role !== 'user' && !(this.selectedId === s.id && this.windows.panelOpen())) s.unread = true
    this.emit()
    return m
  }

  private agentText(s: Session, taskId: string, segment: string, text: string, append: boolean): void {
    const id = `${taskId}:${segment}`
    if (s.task?.offRecord && s.task.id === taskId) {
      const prev = this.offRecord.messages(s.id).find((m) => m.id === id)
      this.offRecord.put(s.id, { id, role: 'ghost', text: prev && append ? prev.text + text : append ? text.replace(/^\s+/, '') : text, at: prev?.at ?? Date.now(), streaming: append })
      this.emit()
      return
    }
    const i = s.messages.findIndex((m) => m.id === id)
    if (i < 0) {
      const m = this.addMessage(s, 'ghost', append ? text.replace(/^\s+/, '') : text, id)
      m.streaming = append
      return
    }
    const prev = s.messages[i]!
    const next = { ...prev, text: append ? prev.text + text : text, streaming: append }
    s.messages = [...s.messages.slice(0, i), next, ...s.messages.slice(i + 1)]
    this.store.saveMessage(s.chatId, next)
    this.emit()
  }

  sendPrompt(sessionId: unknown, raw: unknown, rawOptions?: unknown): void {
    const s = typeof sessionId === 'string' ? this.sessions.get(sessionId) : undefined
    if (!s || typeof raw !== 'string') return
    const o = (rawOptions && typeof rawOptions === 'object' ? rawOptions : {}) as Record<string, unknown>
    const attachments = parseAttachments(o.attachments)
    // Files on their own are a message too: the agent is asked to look at them.
    const text = raw.trim().slice(0, MAX_PROMPT_CHARS) || (attachments.length ? (attachments.length === 1 ? 'Take a look at this file.' : 'Take a look at these files.') : '')
    if (!text) return
    // Sent while it works: a next step, started when this task ends.
    if (s.task) {
      if (s.queued.length < MAX_QUEUED) s.queued.push({ text, options: rawOptions })
      this.emit()
      return
    }
    // Habit memory's "same request, again" (D68): compared in memory with stored chats; only ids and a count come out.
    if (s.chatId) this.habits.onUserMessage(s.chatId, text)
    // Crew is a Labs feature: with it off, a crew request runs as an ordinary task.
    const study = isStudySeconds(o.study) ? o.study : null
    const breakdown = o.breakdown === true && !study && o.glance !== true
    const options: PromptOptions = { crew: o.crew === true && this.labs.crew, glance: o.glance === true, ...(study ? { study } : {}), ...(breakdown ? { breakdown } : {}) }
    s.lastSend = { text, options: { crew: options.crew === true, glance: options.glance === true, ...(study ? { study } : {}), ...(breakdown ? { breakdown } : {}) }, hadFiles: attachments.length > 0 }
    if (breakdown) {
      // Not look-only by itself: what it may do follows the helper's own Remote control and approval setting,
      // plus a few scrolls when Remote control is off. The prompt only says what to expect (tenet 3).
      if (this.windows.quickBarVisible()) this.chatAfterLook.add(s.id)
      const canAct = !s.record.lookOnly
      const started = this.startTask(s, `Break this down: ${breakdownQuestion(text)}`, breakdownPrompt(text, canAct), { breakdown: true, attachments })
      if (!started) this.chatAfterLook.delete(s.id)
      return
    }
    if (study) {
      // Look-only like a glance (the policy enforces it); the prompt asks for a watch and says what it can't know.
      if (this.windows.quickBarVisible()) this.chatAfterLook.add(s.id)
      const started = this.startTask(s, `Study this (${study} s): ${text}`, studyPrompt(text, study), { glance: true })
      if (!started) this.chatAfterLook.delete(s.id)
      return
    }
    if (options.glance) {
      // Code enforces look-only (policy observeOnly); the prompt just explains it. A glance
      // looks at the screen, so attachments don't apply.
      // Asked from the quick bar: the chat opens as soon as the screen has been read (the panel is not
      // hidden from screenshots, so opening it earlier would cover what the question is about).
      if (this.windows.quickBarVisible()) this.chatAfterLook.add(s.id)
      const started = this.startTask(
        s,
        `About my screen: ${text}`,
        `Glance: look at the screen once with observe_screen(include_screenshot=true), then answer in one to three short sentences from what you see. Glance only looks: do not click, type, scroll, open apps or hand out work.\n\nQuestion: ${text}`,
        { glance: true },
      )
      if (!started) this.chatAfterLook.delete(s.id)
      return
    }
    if (options.crew) {
      const free = [...this.sessions.values()].filter((m) => m.id !== s.id && !m.task).map((m) => m.name)
      this.startTask(s, text, leadPrompt(text, free), { crew: true, attachments })
      return
    }
    if (o.show === true) {
      this.startTask(s, text, showPrompt(text), { attachments })
      return
    }
    this.startTask(s, text, text, { attachments, skills: true })
  }

  /** Start one agent turn. `display` goes in the chat; `prompt` goes to the agent. */
  private startTask(s: Session, display: string, prompt: string, kind: { crew?: boolean; glance?: boolean; breakdown?: boolean; jobId?: string; offRecord?: boolean; freshChat?: boolean; tappedOffer?: boolean; attachments?: Attachment[]; skills?: boolean } = {}): Task | null {
    if (s.task) return null
    if (!this.isReady() || !this.uv) {
      this.addMessage(s, 'system', 'Finish setup first: agents need a connected AI app.')
      return null
    }
    const agent = this.agentOf(s)!
    const info = this.setup.backends.find((b) => b.id === agent)
    // A Local agent's CLI only carries the request to Ollama on this Mac, so a cloud sign-in problem doesn't stop it.
    const local = this.isLocal(s)
    if (!info?.installed || (info.problem && !local)) {
      this.addMessage(s, 'system', `${s.name} uses ${info?.name ?? 'an agent CLI'}, which isn’t ready: ${info?.problem ?? 'it isn’t installed.'} Pick another agent for ${s.name}, or fix it and check again in Settings.`)
      return null
    }
    // Which model this task runs on (D71): decided here, from how the task was started and what is installed.
    const privacy = kindOf({ glance: kind.glance, breakdown: kind.breakdown, tappedOffer: kind.tappedOffer })
    const route = resolveRoute(privacy, routesFor(this.localPrefs.routes, local), this.local, agent, localNeed(privacy, true), this.localPrefs.model, totalmem())
    if (route.where === 'blocked') {
      this.addMessage(s, 'system', local ? BLOCKED_WORDS[route.reason].replace('Local only is on', `${s.name} is set to Local`) : BLOCKED_WORDS[route.reason])
      return null
    }
    // Off the record: its own backend and folder, run without saving; the normal chat is untouched.
    const off = kind.offRecord === true ? (kind.freshChat === true ? this.offRecord.fresh(s.id, agent) : this.offRecord.entry(s.id, agent)) : null
    const backend = off ? off.backend : s.backendFor(agent)
    const cwd = off ? off.dir : join(this.workDir, s.id)
    mkdirSync(cwd, { recursive: true, mode: 0o700 })
    // Save any attachments into the task folder and note them for the agent and the bubble.
    const saved = this.saveAttachments(cwd, kind.attachments ?? [])
    const fileNames = saved.map((a) => a.name)
    if (off) this.offRecord.put(s.id, { id: randomUUID(), role: 'user', text: display, at: Date.now(), ...(fileNames.length ? { files: fileNames } : {}) })
    else {
      this.attachChat(s, agent, backend)
      this.addMessage(s, 'user', display, randomUUID(), fileNames)
    }
    const task: Task = {
      id: randomUUID(),
      title: display,
      startedAt: Date.now(),
      actions: 0,
      consecutiveErrors: 0,
      clicks: 0,
      apps: new Set(),
      declined: 0,
      requests: new Map(),
      ownEscapeUntil: 0,
      escapeOk: true,
      sends: 0,
      aborted: false,
      crew: kind.crew === true,
      glance: kind.glance === true,
      breakdown: kind.breakdown === true,
      delegated: 0,
      approved: 0,
      typed: false,
      jobId: kind.jobId ?? null,
      offRecord: off !== null,
    }
    if (route.where === 'local') {
      task.local = true
      task.localModel = route.model
    }
    // Say where it runs, once, in one line: on this Mac, or why it did not.
    const say = route.where === 'local' ? `Running on ${route.model}, a model on this Mac. Nothing in this task leaves it.` : route.notice ? `${NOTICE_WORDS[route.notice]} Settings → Local models.` : null
    if (say) {
      if (off) this.offRecord.put(s.id, { id: randomUUID(), role: 'system', text: say, at: Date.now() })
      else this.addMessage(s, 'system', say)
    }
    s.task = task
    this.abortedAt.delete(s.id)
    this.bridge.send(s.id, { type: 'abort.clear' })
    this.dispatch(s, { type: 'task.started' })

    const mcp = serverSpec(this.uv, this.bridge.endpointFor(s.id), this.selfPids())
    // A renamed ghost is told once, in the same turn, so it answers to its new name.
    const renamed = s.renamedFrom ? `(The user renamed you from ${s.renamedFrom} to ${s.name}. Answer to ${s.name} from now on.)\n` : ''
    s.renamedFrom = null
    // The personality goes with every turn, so a change applies from the next message.
    const personality = parsePersonality(s.record.personality)
    // ghost-hands refuses desktop tools before Klip sees them, so the agent hears about it here.
    const noScreen = this.screenAllowed() ? '' : '(macOS hasn’t allowed Klip to see or use the screen yet, so the desktop tools will fail. Do what you can without them. If this needs the screen, tell the user to turn on Remote control next to the message box.)\n'
    const preamble = `${renamed}${rolePrompt(s.record.role ?? '')}${personalityPrompt(personality)}${s.record.lookOnly && !task.glance && !task.breakdown ? `(Remote control is off: you can look with observe_screen and read_page, and use point_at to show the user a control with a short caption so they can click it themselves. Klip blocks every click, keystroke, scroll and app launch for you.)\n${remoteOfferInstruction()}` : ''}${noScreen}`
    // Attachments the user added are listed before the message, with their on-disk paths.
    // A plain task may use the user's skills. "/name …" at the start calls one: the call goes
    // first so the CLI reads it as a command, and the rest of the message follows.
    const skills = kind.skills === true && this.useSkills && !off
    const call = skills ? splitSkillCall(prompt, new Set(this.skillsFor(agent).map((k) => k.name))) : null
    const body = call ? call.rest : prompt
    const full = `${preamble}${preamble ? '\n' : ''}${attachmentPrompt(saved)}${body}`
    // The model the user picked, if it belongs to this CLI (and Kiro still offers it).
    const model = resolveModel(parseModelChoice(s.record.model), agent, this.models.get(agent))
    if (model.notice) this.addMessage(s, 'system', model.notice)
    const images = saved.filter((a) => a.isImage).map((a) => a.path)
    // A CLI that goes quiet for two minutes (outside an approval or a desktop action) gets one plain notice.
    task.idle = new IdleWatch(IDLE_MS, () => {
      if (s.task === task && !task.aborted) this.addMessage(s, 'system', `${backend.name} hasn’t said anything for 2 minutes. It may be stuck. Press Stop if you don’t want to wait.`)
    })
    task.idle.touch()
    // The user's own MCP servers (D65): enabled ones, never for Codex, never for a look-only, glance, breakdown or off-the-record task.
    const servers = off || task.glance || task.breakdown || s.record.lookOnly === true ? [] : launchServers(this.mcp.all(), agent)
    const external = servers.length ? { servers, gate: this.mcpGate(s.id) } : {}
    let reported = 0
    backend.prompt(full, { cwd, mcp, ghostName: s.name, pace: personality.pace, model: model.id, skills, ...(call ? { command: skillCommand(agent, call.name) } : {}), ...(off ? { ephemeral: true } : {}), ...(images.length ? { images } : {}), ...(route.where === 'local' ? { local: { baseUrl: OLLAMA_URL, model: route.model } } : {}), ...external }, {
      onAgentText: (segment, chunk, append) => {
        task.idle?.touch()
        this.agentText(s, task.id, segment, chunk, append)
      },
      onNotice: (notice) => {
        task.idle?.touch()
        this.addMessage(s, 'system', notice)
      },
      // Token counts drive no mood (usage limits do); they only feed the ledger that measures prompt size.
      onUsage: (tokens) => {
        reported += tokens
      },
      onLimits: (limits) => this.usage.report(agent, limits),
      onEnd: (result) => {
        this.logTokens({ at: Date.now(), feature: ledgerFeature(task), agent, promptTokens: estimateTokens(full), reportedTokens: reported })
        this.endTask(s, task, result)
      },
    })
    return task
  }

  private logTokens(entry: LedgerEntry): void {
    this.tokenLedger = record(this.tokenLedger, entry)
    this.store.set('tokenLedger', this.tokenLedger)
  }

  private endTask(s: Session, task: Task, result: { outcome: 'ok' | 'error' | 'cancelled'; message?: string; cause?: 'crash' }): void {
    if (s.task !== task) return
    // A local model holds several GB while loaded, and Ollama keeps it for five minutes: free it now,
    // unless another task is still using the same model (D75).
    if (task.localModel && ![...this.sessions.values()].some((o) => o !== s && o.task?.localModel === task.localModel)) void this.ollama.unload(task.localModel)
    const off = task.offRecord === true
    task.idle?.stop()
    this.recipeCards.cancelFor(s.id)
    if (off) for (const m of this.offRecord.messages(s.id)) if (m.streaming) this.offRecord.put(s.id, { ...m, streaming: false })
    s.task = null
    this.releaseDesktop(s.id)
    s.approvals.cancelAll()
    s.messages = s.messages.map((m) => (m.streaming ? { ...m, streaming: false } : m))
    // An agent that could only look or point may end with the marker: strip it, and offer the button (D61).
    if (!off && !task.aborted && result.outcome === 'ok' && s.record.lookOnly === true) {
      const lastGhost = [...s.messages].reverse().find((m) => m.role === 'ghost')
      const last = s.messages.at(-1)
      if (lastGhost && last === lastGhost) {
        const r = extractRemoteOffer(lastGhost.text)
        if (r.offer) s.messages = s.messages.map((m) => (m.id === lastGhost.id ? { ...m, text: r.text, offerRemote: true } : m))
      }
    }
    // Save the CLI's own id for this chat's conversation, so it resumes after a switch or a restart. Never for off-the-record tasks.
    if (!off && s.backend && s.backendChat === s.chatId) this.touchChat(s, { agent: s.backendId, resume: s.backend.resumeRef() ?? this.currentChat(s).resume })
    const outcome = task.aborted ? 'cancelled' : result.outcome
    // Habit memory: how a Routine or Scheduled run ended (a no-op for any other task).
    this.habits.endRun(task.id, outcome === 'ok' ? 'done' : outcome === 'cancelled' ? 'stopped' : 'failed')
    this.finishPractice(s.id, outcome)
    if (outcome === 'error') {
      // A picked model the CLI refuses: say how to fix it, instead of only the raw error.
      const badModel = s.record.model && /model_not_found|model[^.]{0,60}(not supported|not found|unavailable|does not exist)/i.test(result.message ?? '')
      const hint = badModel ? ` Pick another model, or Default, in ${s.name}’s profile.` : ''
      const crash = result.cause === 'crash' && !off && s.lastSend !== null
      const text = (result.message ? `The agent stopped: ${result.message}${hint}` : `The agent stopped unexpectedly.${hint}`) + (crash ? ` It may already have done part of this.${s.lastSend!.hadFiles ? ' Attached files are not sent again.' : ''}` : '')
      if (off) this.offRecord.put(s.id, { id: randomUUID(), role: 'system', text, at: Date.now() })
      else this.addMessage(s, 'system', text, randomUUID(), [], crash ? { retry: true } : {})
    }
    // A look that never got to read the screen still shows its answer in the chat.
    if (this.chatAfterLook.delete(s.id)) this.openPanel(s.id)
    this.finishCrewWork(s, task, outcome)

    this.store.set('completedTotal', this.store.get('completedTotal', 0) + (outcome === 'ok' ? 1 : 0))
    // The task used some of the limit: check again in a minute.
    if (s.backendId) this.usage.afterTask(s.backendId)
    this.advance(s, afterTask(this.progress, { outcome, desktop: task.clicks > 0 || task.typed, screenQuestion: task.glance, apps: task.apps.size, approved: task.approved, declined: task.declined, routine: this.routineTasks.delete(task.id) }))
    if (!task.aborted) this.dispatch(s, { type: 'task.ended', outcome, message: outcome === 'ok' ? 'Done.' : undefined })
    if (!off) this.proactive.onHelperTaskEnded(s.id)
    this.emit(true)
    // The next step the user sent while it worked.
    const next = s.queued.shift()
    if (next) setTimeout(() => this.sendPrompt(s.id, next.text, next.options), 0)
  }

  /**
   * Write attachments into the task's working folder so the agent can read them. Files go
   * in an `attachments/` subfolder with safe, unique names; a file that can't be decoded
   * or written is skipped with a system note rather than failing the whole task.
   */
  private saveAttachments(cwd: string, attachments: readonly Attachment[]): SavedAttachment[] {
    if (attachments.length === 0) return []
    // One folder per message, so a later file never overwrites an earlier one.
    const dir = join(cwd, 'attachments', new Date().toISOString().replace(/[:.]/g, '-'))
    const out: SavedAttachment[] = []
    try {
      mkdirSync(dir, { recursive: true, mode: 0o700 })
    } catch {
      return []
    }
    attachments.forEach((a, i) => {
      const name = safeFileName(a.name, i)
      const path = join(dir, name)
      try {
        const buf = Buffer.from(a.data, 'base64')
        if (buf.length === 0 || buf.length > MAX_ATTACHMENT_BYTES) return
        writeFileSync(path, buf, { mode: 0o600 })
        out.push({ name: a.name, path, isImage: isImageName(a.name, a.mime) })
      } catch {
        // One bad file shouldn't sink the task; it just won't be attached.
      }
    })
    return out
  }

  /** A tapped proactive choice: an off-the-record task (section 8.5). False if it can't run now. */
  private startProactiveTask(helperId: string, display: string, prompt: string, opts: { glance: boolean; show?: boolean; run?: { routine: string; why: RunWhy } }): boolean {
    const s = this.sessions.get(helperId)
    if (!s || s.task || !this.isReady() || !this.uv || (opts.glance && !this.screenAllowed())) return false
    const agent = this.agentOf(s)
    if (!this.offRecord.available(agent)) return false
    // A routine's report is the point of it: when it ends, the chat comes up with the answer (like About my screen).
    if (opts.show) this.chatAfterLook.add(s.id)
    // Every tapped suggestion or routine is its own incognito chat: a new CLI conversation, so an earlier answer can't leak into it.
    // A tapped offer is about what Klip noticed; a routine or action the user wrote (show) is the user's own task.
    const task = this.startTask(s, display, prompt, { glance: opts.glance, offRecord: true, freshChat: true, tappedOffer: opts.show !== true })
    const started = task !== null
    if (!started) this.chatAfterLook.delete(s.id)
    // A Routine or Scheduled run, for habit memory: when, why and where, never what it says.
    else if (opts.run) {
      this.habits.startRun(task.id, opts.run.routine, opts.run.why)
      this.routineTasks.add(task.id)
    }
    return started
  }

  /**
   * Write it for me (D68): the one agent task habit memory may start, after the user's tap in the
   * Routine editor. It runs off the record like a routine, on the agent that nudges (else the
   * selected one), with the usual policy and approvals; the draft comes back in its chat, and the
   * editor offers it from there. The panel stays on the editor, so the unsaved draft isn't lost.
   */
  private startDraftTask(display: string, prompt: string): { ok: true } | { ok: false; error: string } {
    const pick = this.proactive.helper() ?? this.selectedId
    const s = pick ? this.sessions.get(pick) : undefined
    if (!s) return { ok: false, error: 'Make an agent first.' }
    if (s.task) return { ok: false, error: `${s.name} is busy. Try again when it finishes.` }
    if (!this.offRecord.available(this.agentOf(s))) return { ok: false, error: `${s.name}’s AI app can’t write a routine without saving the chat. Pick another AI app for ${s.name} in its profile.` }
    if (!this.startProactiveTask(s.id, display, prompt, { glance: false, show: true })) return { ok: false, error: 'Klip couldn’t start the agent. Check that Klip is set up.' }
    return { ok: true }
  }

  /** Show the habits folder in Finder, making habits.md first if habit memory is on and it isn't there yet. */
  openHabitsFolder(): void {
    if (!this.habits.enabled()) return
    const r = this.habits.read()
    if (r.ok) void shell.openPath(this.habits.state().folderPath)
  }

  /** propose_recipe from a helper's task: refuse what may not become a lasting rule, else ask with a card. */
  private async onRecipe(sessionId: string, msg: Extract<InboundMessage, { type: 'recipe.propose' }>): Promise<{ status: RecipeStatus; error: string | null }> {
    const s = this.sessions.get(sessionId)
    const task = s?.task
    if (!s || !task) return { status: 'refused', error: 'NO_TASK: propose routines only while working on the user’s request.' }
    if (!this.proactive.enabledOnce()) return { status: 'refused', error: 'RECIPES_OFF: the user hasn’t turned on proactive mode. Tell them it’s in Settings → Assistant.' }
    if (task.glance) return { status: 'refused', error: 'GLANCE_ONLY: a Glance can’t create routines.' }
    // What's on screen in an off-the-record task must not turn into a rule that outlives the wipe.
    if (task.offRecord) return { status: 'refused', error: 'OFF_RECORD: this task is off the record, so it can’t save routines.' }
    let proposal
    try {
      proposal = parseProposal(msg.recipe)
    } catch (err) {
      return { status: 'invalid', error: errorOf(err) }
    }
    const answer = await this.recipeCards.request(s.id, proposal)
    if (answer.outcome === 'approved') {
      this.proactive.addProposal(proposal, answer.auto)
      return { status: 'saved', error: null }
    }
    return { status: answer.outcome === 'declined' ? 'declined' : 'expired', error: null }
  }

  // ---- proactive routines and agent hooks (IPC) -----------------------------------

  resolveRecipeCard(id: unknown, approved: unknown, auto: unknown): void {
    this.recipeCards.resolve(id, approved, auto)
  }

  prepareAgentHooks(agent: unknown): { diff: string; confirmId: string } | { error: string } {
    if (agent !== 'claude' && agent !== 'codex') return { error: 'Unknown agent.' }
    return this.agentHooks.prepare(agent)
  }

  confirmAgentHooks(confirmId: unknown): { ok: true } | { ok: false; error: string } {
    const r = this.agentHooks.confirm(confirmId)
    this.refreshHooks()
    return r
  }

  removeAgentHooks(agent: unknown): void {
    if (agent === 'claude' || agent === 'codex') this.agentHooks.remove(agent as HookAgent)
    this.refreshHooks()
  }

  private refreshHooks(): void {
    this.hookStatus = { claude: this.agentHooks.status('claude'), codex: this.agentHooks.status('codex') }
    this.emit()
  }

  stop(sessionId: unknown): void {
    if (typeof sessionId !== 'string') return
    this.abort(sessionId, 'stop_button')
    // After the task has let go: while it still ran the helper counted as busy and no tip could show.
    setTimeout(() => this.proactive.onKlipUse('stop', 'long'), 2000)
  }

  /** Try again after an agent stopped mid-task or an approval timed out. Only until the user writes again; never automatic. */
  retryLast(sessionId: unknown): void {
    const s = typeof sessionId === 'string' ? this.sessions.get(sessionId) : undefined
    const id = s ? retryMessageId(s.messages) : null
    if (!s || s.task || !s.lastSend || !id) return
    s.messages = s.messages.map((m) => (m.id === id ? { ...m, retry: false } : m))
    this.emit()
    this.sendPrompt(s.id, s.lastSend.text, s.lastSend.options)
  }

  /**
   * The button under a reply that said it needs Remote control. The user's click turns Remote control on
   * then the task is sent again. It works only for the newest offer, until the user writes again.
   */
  async enableRemoteAndContinue(sessionId: unknown): Promise<void> {
    const s = typeof sessionId === 'string' ? this.sessions.get(sessionId) : undefined
    const id = s ? offerMessageId(s.messages) : null
    if (!s || s.task || !s.lastSend || !id) return
    s.messages = s.messages.map((m) => (m.id === id ? { ...m, offerRemote: false } : m))
    await this.enableRemoteControl(s.id)
    if (this.screenAllowed()) {
      this.emit()
      this.sendPrompt(s.id, s.lastSend.text, s.lastSend.options)
      return
    }
    // macOS still has to allow the screen: enableRemoteControl took the user there. Try again is one click once they have.
    this.addMessage(s, 'system', 'Remote control is on. Allow Klip under Accessibility, then Screen Recording, in System Settings.', randomUUID(), [], { retry: true })
  }

  clearQueued(sessionId: unknown): void {
    const s = typeof sessionId === 'string' ? this.sessions.get(sessionId) : undefined
    if (!s || s.queued.length === 0) return
    s.queued = []
    this.emit()
  }

  abort(sessionId: string, reason: string): void {
    const s = this.sessions.get(sessionId)
    const task = s?.task
    if (!s || !task || task.aborted) return
    // Taking control back quiets Klip too (tenet 2).
    this.voice.hush()
    task.aborted = true
    this.abortedAt.set(s.id, performance.now())
    this.bridge.send(s.id, { type: 'abort', reason })
    s.approvals.cancelAll()
    s.backend?.cancel()
    this.releaseDesktop(s.id)
    this.notifyJobs()
    this.dispatch(s, { type: 'aborted', reason })
    this.emit(true)
    // Stopping means the user took over: the next steps they queued don't run either.
    const dropped = s.queued.length
    s.queued = []
    const skipped = dropped === 0 ? '' : dropped === 1 ? ' Your next step was skipped.' : ` Your ${dropped} next steps were skipped.`
    if (reason !== 'quit') this.addMessage(s, 'system', (reason === 'user_key' ? 'You pressed Esc, so the agent let go.' : 'Stopped.') + skipped)
  }

  renameGhost(sessionId: unknown, raw: unknown): { ok: true } | { ok: false; error: string } {
    const s = typeof sessionId === 'string' ? this.sessions.get(sessionId) : undefined
    if (!s || typeof raw !== 'string') return { ok: false, error: 'That agent is gone.' }
    const result = validateName(raw, s.record.look, this.looks, s.record.primary === true)
    if (!result.ok) return result
    if (result.name !== s.record.name) {
      s.renamedFrom = s.renamedFrom ?? s.record.name
      s.record = { ...s.record, name: result.name }
      this.saveSessions()
      this.emit()
    }
    return { ok: true }
  }

  /** A helper's color. It keeps its name and outfit; colors stay one per open helper. */
  setGhostLook(sessionId: unknown, look: unknown): { ok: true } | { ok: false; error: string } {
    const s = typeof sessionId === 'string' ? this.sessions.get(sessionId) : undefined
    if (!s || !isLook(look)) return { ok: false, error: 'That agent is gone.' }
    if (look === s.record.look) return { ok: true }
    const holder = [...this.sessions.values()].find((o) => o.record.look === look)
    if (holder) return { ok: false, error: `${holder.record.name} already has that color.` }
    this.looks = changeLook(this.looks, s.record.look, look)
    s.record = { ...s.record, look }
    this.saveSessions()
    this.emit()
    return { ok: true }
  }

  setGhostHidden(sessionId: unknown, hidden: unknown): void {
    const s = typeof sessionId === 'string' ? this.sessions.get(sessionId) : undefined
    if (!s || typeof hidden !== 'boolean') return
    s.record = { ...s.record, hidden }
    this.saveSessions()
    this.emit()
  }

  /** A helper's own approval setting; null follows Settings. Takes effect from the next action. */
  setGhostAsk(sessionId: unknown, ask: unknown): void {
    const s = typeof sessionId === 'string' ? this.sessions.get(sessionId) : undefined
    if (!s || (ask !== null && !isHelperAsk(ask))) return
    s.record = { ...s.record, ask }
    this.saveSessions()
    this.emit()
  }

  setGhostRole(sessionId: unknown, role: unknown): void {
    const s = typeof sessionId === 'string' ? this.sessions.get(sessionId) : undefined
    if (!s || typeof role !== 'string') return
    s.record = { ...s.record, role: parseRole(role) }
    this.saveSessions()
    this.emit()
  }

  setGhostLookOnly(sessionId: unknown, lookOnly: unknown): void {
    const s = typeof sessionId === 'string' ? this.sessions.get(sessionId) : undefined
    if (!s || typeof lookOnly !== 'boolean') return
    s.record = { ...s.record, lookOnly }
    this.saveSessions()
    this.emit()
  }

  /** Stop every helper's task at once. Also ends a pause: stopping is final, pausing is not. */
  stopAll(reason: 'stop_button' | 'user_key' = 'stop_button'): void {
    this.clearPause()
    // A crew lead goes first, so it can't hand out new work while its crewmates are being stopped.
    const running = [...this.sessions.values()].filter((s) => s.task)
    for (const s of running) if (this.jobs.size > 0 && [...this.jobs.values()].some((j) => j.leadId === s.id)) this.abort(s.id, reason)
    for (const s of running) this.abort(s.id, reason)
  }

  private anyTask(): boolean {
    return [...this.sessions.values()].some((s) => s.task && !s.task.aborted)
  }

  /** Whether the pause is on. A pause with nothing left to pause ends itself. */
  private pausedNow(): boolean {
    if (this.paused && !this.anyTask()) this.clearPause()
    return this.paused !== null
  }

  /**
   * Pause or resume every agent. While paused, each new step an agent asks for is held (nothing is
   * clicked, typed or looked at); a step already under way finishes. Resuming lets the held steps
   * go. A step held for 60 seconds is answered with a "paused" refusal so the agent waits and
   * tries again, and a pause left for 30 minutes stops everything. Esc and Stop end a pause too.
   * Time spent paused doesn't count against a task's time limit.
   */
  setPaused(on: unknown): void {
    if (typeof on !== 'boolean' || on === (this.paused !== null)) return
    if (on) {
      if (!this.anyTask()) return
      this.paused = { since: Date.now() }
      // Esc must still work while everything waits.
      this.registerEscape()
      this.pauseTimer = setTimeout(() => {
        for (const s of this.sessions.values()) if (s.task) this.addMessage(s, 'system', 'Paused for 30 minutes, so I stopped.')
        this.stopAll()
      }, PAUSE_LIMIT_MS)
      this.emit(true)
      return
    }
    this.clearPause()
    this.emit(true)
  }

  private clearPause(): void {
    if (!this.paused) return
    const away = Date.now() - this.paused.since
    this.paused = null
    if (this.pauseTimer) clearTimeout(this.pauseTimer)
    this.pauseTimer = null
    for (const s of this.sessions.values()) if (s.task) s.task.startedAt += away
    for (const release of [...this.pauseWaiters]) release()
    if (!this.desktopHolderId && this.escapeRegistered && !this.hasPointerMarks()) {
      globalShortcut.unregister('Escape')
      this.escapeRegistered = false
    }
  }

  /** Holds a step while paused. Resolves when the pause ends, the task stops, or after PAUSE_HOLD_MS. */
  private holdWhilePaused(): Promise<void> {
    return new Promise((resolve) => {
      const release = () => {
        clearTimeout(timer)
        this.pauseWaiters.delete(release)
        resolve()
      }
      const timer = setTimeout(release, PAUSE_HOLD_MS)
      this.pauseWaiters.add(release)
    })
  }

  /**
   * Klip is a proactive agent, so it opens at login unless the user says otherwise. Only the
   * packaged app registers: in development the login item would be Electron itself.
   */
  private initLoginItem(): void {
    if (this.store.get<boolean | null>('openAtLogin', null) === null) {
      this.store.set('openAtLogin', true)
      if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: true })
    }
    this.readLoginItem()
  }

  private readLoginItem(): void {
    if (!app.isPackaged) {
      this.login = { on: this.store.get('openAtLogin', true), approval: false }
      return
    }
    const s = app.getLoginItemSettings()
    this.login = { on: s.openAtLogin, approval: s.status === 'requires-approval' }
  }

  /** Look at the user's skill folders again (each CLI reads them itself; this is what Klip shows). */
  refreshSkills(): void {
    const next: Partial<Record<BackendId, SkillInfo[]>> = {}
    for (const agent of ['claude', 'codex', 'kiro'] as const) next[agent] = findSkills(agent)
    this.skills = next
  }

  private skillsFor(agent: BackendId): SkillInfo[] {
    this.skills = { ...this.skills, [agent]: findSkills(agent) }
    return this.skills[agent] ?? []
  }

  /** Settings → Notifications: the chime and the banner for "needs you". */
  setNotify(sound: unknown, banner: unknown): void {
    if (typeof sound !== 'boolean' || typeof banner !== 'boolean') return
    this.notify = { sound, banner }
    this.store.set('notify', this.notify)
    this.emit()
  }

  /** A helper is waiting for the user and Klip isn't in front: a soft chime and a banner that opens its chat. */
  private notifyNeedsYou(s: Session, action: Action): void {
    const plan = needsYouPlan(BrowserWindow.getAllWindows().some((w) => w.isVisible() && w.isFocused()), this.notify)
    if (plan.sound) playChime()
    if (plan.banner) {
      const { title, body } = needsYouBanner(s.name, action)
      showBanner(title, body, () => this.openPanel(s.id))
    }
  }

  /** Settings → Agent: ghosts use the skills from the user's agent CLIs, or not. */
  setUseSkills(on: unknown): void {
    if (typeof on !== 'boolean') return
    this.useSkills = on
    this.store.set('useSkills', on)
    this.refreshSkills()
    this.emit()
  }

  /** Settings → Agent opened: show the skills as they are now. */
  checkSkills(): void {
    this.refreshSkills()
    this.emit()
  }

  setOpenAtLogin(on: unknown): void {
    if (typeof on !== 'boolean') return
    this.store.set('openAtLogin', on)
    if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: on })
    this.readLoginItem()
    this.emit()
  }

  setLab(id: unknown, on: unknown): void {
    if (id !== 'crew' || typeof on !== 'boolean') return
    this.labs = { ...this.labs, [id]: on }
    this.store.set('labs', this.labs)
    this.emit()
  }

  setAllHidden(hidden: unknown): void {
    if (typeof hidden !== 'boolean') return
    this.allHidden = hidden
    this.store.set('allHidden', hidden)
    this.emit()
  }

  clearHistory(sessionId: unknown): void {
    const s = typeof sessionId === 'string' ? this.sessions.get(sessionId) : undefined
    if (!s || s.task) return
    this.store.clearMessages(s.chatId)
    s.messages = []
    s.backend?.reset()
    s.backendChat = null
    this.touchChat(s, { title: '', agent: null, resume: null })
    this.emit()
  }

  // ---- crew ------------------------------------------------------------------

  private async onCrew(sessionId: string, msg: Extract<InboundMessage, { type: 'crew.request' }>): Promise<{ ok: boolean; data: unknown; error: string | null }> {
    const fail = (error: string) => ({ ok: false, data: null, error })
    const s = this.sessions.get(sessionId)
    const task = s?.task
    if (!s || !task || task.aborted) return fail('No task is running.')
    const r = msg.request

    if (r.op === 'delegate') {
      if (task.glance) return fail('Glance only looks; it never hands out work.')
      const running = [...this.jobs.values()].filter((j) => j.leadTaskId === task.id && j.status === 'running').length
      const refusal = delegationRefusal({ crewMode: task.crew, isHelper: task.jobId !== null, running, delegated: task.delegated })
      if (refusal) return fail(refusal)
      const members = [...this.sessions.values()].map((m) => ({ id: m.id, name: m.name, busy: m.task !== null }))
      const pick = pickHelper(s.id, members, r.helper, this.sessions.size < MAX_GHOSTS)
      if (pick.kind === 'error') return fail(pick.message)
      const helper = pick.kind === 'new' ? this.createGhost(false) : (this.sessions.get(pick.id) ?? null)
      if (!helper) return fail('Klip could not open a helper ghost.')
      const job: CrewJob = { id: `j${randomUUID().slice(0, 8)}`, leadId: s.id, helperId: helper.id, leadTaskId: task.id, taskId: '', task: r.task, status: 'running', result: '', startedAt: Date.now() }
      this.jobs.set(job.id, job)
      task.delegated += 1
      const started = this.startTask(helper, `From ${s.name}: ${r.task}`, helperPrompt(s.name, r.task), { jobId: job.id })
      if (!started) {
        this.jobs.delete(job.id)
        task.delegated -= 1
        return fail(`${helper.name} could not start.`)
      }
      job.taskId = started.id
      this.addMessage(s, 'system', `Handed to ${helper.name}: ${clip(r.task, 140)}`)
      return { ok: true, data: { job_id: job.id, helper: helper.name }, error: null }
    }

    const mine = [...this.jobs.values()].filter((j) => j.leadTaskId === task.id && (r.jobs === null || r.jobs.includes(j.id)))
    if (r.jobs && mine.length !== r.jobs.length) return fail('One of those job ids is not from this task.')
    if (mine.length === 0) return fail('There are no jobs to wait for. Hand some out with crew_delegate first.')
    // The lead lets go of the desktop while it waits, so its helpers can take turns on it.
    this.releaseDesktop(s.id)
    await this.waitForJobs(mine, r.timeoutS * 1000, task)
    if (task.aborted) return fail('The user stopped the task.')
    return {
      ok: true,
      data: {
        all_done: mine.every((j) => j.status !== 'running'),
        jobs: mine.map((j) => ({ job_id: j.id, helper: this.sessions.get(j.helperId)?.name ?? 'a closed ghost', status: j.status, result: j.status === 'running' ? null : j.result })),
      },
      error: null,
    }
  }

  private waitForJobs(jobs: CrewJob[], ms: number, task: Task): Promise<void> {
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer)
        this.jobListeners.delete(check)
        resolve()
      }
      const check = () => {
        if (task.aborted || jobs.every((j) => j.status !== 'running')) done()
      }
      const timer = setTimeout(done, ms)
      this.jobListeners.add(check)
      check()
    })
  }

  private notifyJobs(): void {
    for (const listener of [...this.jobListeners]) listener()
  }

  /** When a helper's task ends, report back to its lead; when a lead's ends, stop its helpers. */
  private finishCrewWork(s: Session, task: Task, outcome: 'ok' | 'error' | 'cancelled'): void {
    const job = task.jobId ? this.jobs.get(task.jobId) : undefined
    if (job && job.status === 'running') {
      job.status = outcome === 'ok' ? 'done' : 'failed'
      job.result = jobResult(s.messages.filter((m) => m.role === 'ghost' && m.at >= job.startedAt).map((m) => m.text))
      const lead = this.sessions.get(job.leadId)
      if (lead) this.addMessage(lead, 'system', `${s.name} ${job.status === 'done' ? 'finished' : 'stopped'}: ${clip(job.result, 160)}`)
    }
    for (const j of this.jobs.values()) {
      if (j.leadTaskId === task.id && j.status === 'running') this.abort(j.helperId, 'stop_button')
    }
    const ids = [...this.jobs.keys()]
    for (const id of ids.slice(0, Math.max(0, ids.length - 30))) this.jobs.delete(id)
    this.notifyJobs()
  }

  /** The lead of the crew this ghost works in right now, or null. */
  private crewLeadOf(sessionId: string): string | null {
    for (const j of this.jobs.values()) {
      if (j.status !== 'running') continue
      if (j.helperId === sessionId || j.leadId === sessionId) return j.leadId
    }
    return null
  }

  /** Crewmates take turns on the desktop instead of being turned away. */
  private async waitForCrewDesktop(s: Session, task: Task): Promise<void> {
    const crew = this.crewLeadOf(s.id)
    if (!crew) return
    const deadline = Date.now() + CREW_DESKTOP_WAIT_MS
    while (this.desktopHolderId && this.desktopHolderId !== s.id && this.crewLeadOf(this.desktopHolderId) === crew && Date.now() < deadline) {
      if (s.task !== task || task.aborted) return
      await new Promise((r) => setTimeout(r, 200))
    }
  }

  // ---- desktop lease ---------------------------------------------------------

  private takeDesktop(s: Session): boolean {
    if (this.desktopHolderId && this.desktopHolderId !== s.id) return false
    if (this.desktopHolderId !== s.id) {
      this.desktopHolderId = s.id
      this.emit()
    }
    this.ensureEscape(s)
    return true
  }
  /**
   * Esc is the kill switch for whichever ghost holds the desktop. If another app already owns
   * it, registering fails; then this task asks before every step (tenets 2 and 4) and the
   * user is told once which controls still stop it. Tried again on every request, so it
   * recovers if the other app lets go.
   */
  private ensureEscape(s: Session): void {
    if (this.escapeRegistered) return
    const ok = this.registerEscape()
    const task = s.task
    if (!task) return
    task.escapeOk = ok
    if (!ok && !task.escapeNoticed) {
      task.escapeNoticed = true
      this.addMessage(s, 'system', 'Esc is taken by another app, so I will ask before every step. Press Stop in the top right corner, or press ⌥⌘., to stop me.')
    }
  }

  /** Esc stops every agent, not just the one with the mouse: a crew lead or a second helper must not carry on. */
  private registerEscape(): boolean {
    if (this.escapeRegistered) return true
    let ok = false
    try {
      ok = globalShortcut.register('Escape', () => {
        const holder = this.desktopHolderId ? this.sessions.get(this.desktopHolderId) : undefined
        // The agent's own Esc press is not the user's.
        if (holder?.task && isOwnEscape(Date.now(), holder.task.ownEscapeUntil)) return
        if (!holder?.task && !this.paused) {
          // Nothing is running: Esc only clears the marks Klip drew.
          if (this.hasPointerMarks()) this.clearDoodles()
          return
        }
        this.proactive.onKlipUse('stop', 'short')
        this.stopAll('user_key')
      })
    } catch {
      ok = false
    }
    this.escapeRegistered = ok
    return ok
  }

  private releaseDesktop(sessionId: string): void {
    if (this.desktopHolderId !== sessionId) return
    this.desktopHolderId = null
    if (this.escapeRegistered && !this.paused && !this.hasPointerMarks()) {
      globalShortcut.unregister('Escape')
      this.escapeRegistered = false
    }
    this.emit()
  }

  // ---- wardrobe & ghost position ---------------------------------------------

  private wardrobeState(): WardrobeState {
    return { owned: this.owned, progress: this.progress, fresh: this.freshItem }
  }

  /** Save new progress, unlock what it earned, and tell the helper's chat once. */
  /** Tasks started as a Routine or Scheduled run, for the Style unlocks. */
  private routineTasks = new Set<string>()

  /** One of the Style counters went up (a Routine saved, a Scheduled routine turned on, a habit accepted). */
  private bump(change: (p: Progress) => Progress): void {
    this.advance(null, change(this.progress))
  }

  private advance(s: Session | null, next: Progress): void {
    this.progress = next
    this.store.set('progress', next)
    const fresh = newlyUnlocked(next, this.owned)
    if (fresh.length === 0) return
    this.owned = [...this.owned, ...fresh]
    this.store.set('unlocked', this.owned)
    this.freshItem = fresh.at(-1)!
    const names = fresh.map((id) => item(id)!.name)
    if (s) this.addMessage(s, 'system', `New style unlocked: ${names.join(', ')}. Try it on in Style.`)
  }

  seenStyle(): void {
    if (!this.freshItem) return
    this.freshItem = null
    this.emit()
  }

  equip(sessionId: unknown, id: unknown): void {
    const s = typeof sessionId === 'string' ? this.sessions.get(sessionId) : undefined
    const c = costume(id)
    if (!s || (id !== null && !(c && this.owned.includes(c.id)))) return
    s.record = { ...s.record, costume: c?.id ?? null }
    this.saveSessions()
    this.emit()
  }

  equipHair(sessionId: unknown, id: unknown): void {
    const s = typeof sessionId === 'string' ? this.sessions.get(sessionId) : undefined
    const h = hairstyle(id)
    if (!s || (id !== null && !(h && this.owned.includes(h.id)))) return
    s.record = { ...s.record, hair: h?.id ?? null }
    this.saveSessions()
    this.emit()
  }

  /** A ghost's own agent CLI, or null to use the default from Settings. */
  setGhostBackend(sessionId: unknown, id: unknown): void {
    const s = typeof sessionId === 'string' ? this.sessions.get(sessionId) : undefined
    if (!s || s.task || (id !== null && id !== 'kiro' && id !== 'claude' && id !== 'codex')) return
    s.record = { ...s.record, backend: id as BackendId | null, local: false }
    this.saveSessions()
    this.emit()
  }

  /** Local on: the agent runs through a CLI that can point at Ollama, and every task stays on this Mac (D71). */
  setGhostLocal(sessionId: unknown, on: unknown): { ok: true } | { ok: false; error: string } {
    const s = typeof sessionId === 'string' ? this.sessions.get(sessionId) : undefined
    if (!s || typeof on !== 'boolean') return { ok: false, error: 'Unknown agent.' }
    if (s.task) return { ok: false, error: `You can switch once ${s.name} finishes.` }
    if (!on) {
      s.record = { ...s.record, local: false }
    } else {
      const via = localAgentFor(this.setup.backends)
      if (via !== 'claude' && via !== 'codex') return { ok: false, error: 'Local needs Claude Code or Codex installed. Klip uses it to talk to the model on this Mac.' }
      s.record = { ...s.record, backend: via, local: true, model: null }
    }
    this.saveSessions()
    this.emit()
    return { ok: true }
  }

  /** A model from the CLI's own list, or null for the CLI's default. Applies from the next turn. */
  setGhostModel(sessionId: unknown, raw: unknown): void {
    const s = typeof sessionId === 'string' ? this.sessions.get(sessionId) : undefined
    if (!s) return
    const choice = raw === null ? null : parseModelChoice(raw)
    if (raw !== null && !choice) return
    s.record = { ...s.record, model: choice }
    this.saveSessions()
    this.emit()
  }

  /** Check usage limits now: one agent CLI, or every installed one. */
  refreshUsage(agent: unknown): Promise<void> {
    const ids: BackendId[] = agent === 'kiro' || agent === 'claude' || agent === 'codex' ? [agent] : this.setup.backends.filter((b) => b.installed && !b.problem).map((b) => b.id)
    return Promise.all(ids.map((id) => this.usage.refresh(id, true))).then(() => undefined)
  }

  refreshModels(agent: unknown, force: unknown): Promise<void> | undefined {
    if (agent !== 'kiro' && agent !== 'claude' && agent !== 'codex') return
    return this.models.refresh(agent, force === true)
  }

  setPersonality(sessionId: unknown, raw: unknown): void {
    const s = typeof sessionId === 'string' ? this.sessions.get(sessionId) : undefined
    if (!s) return
    s.record = { ...s.record, personality: parsePersonality(raw) }
    this.saveSessions()
    this.emit()
  }

  /** A ghost was dropped: they all tuck into the screen edge nearest to it. */
  dockGhosts(x: unknown, y: unknown): void {
    if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) return
    this.peek = this.windows.peekAt(x, y)
    this.store.set('peek', this.peek)
    this.emit()
  }

  /** Settings: the screen edge resting agents tuck into. */
  setPeekEdge(edge: unknown): void {
    if (!isPeekEdge(edge)) return
    this.peek = { edge, displayId: this.peek.displayId }
    this.store.set('peek', this.peek)
    this.emit()
  }

  /** The Remote control notice: remember that the user ticked "Don't show this again", or show it again. Gates nothing. */
  // ---- local models (docs/22, D71) ---------------------------------------------------------

  private localView(): LocalView {
    return { available: this.local, routes: this.localPrefs.routes, model: this.localPrefs.model, install: this.localInstall, checkedAt: this.localCheckedAt, isDefault: this.localDefault }
  }

  async refreshLocalModels(): Promise<void> {
    this.local = await this.ollama.status()
    this.localCheckedAt = Date.now()
    this.emit()
  }

  setLocalRoute(kind: unknown, choice: unknown): void {
    if (!isPrivacyKind(kind) || !isRouteChoice(choice)) return
    this.localPrefs = { ...this.localPrefs, routes: { ...this.localPrefs.routes, [kind]: choice } }
    this.store.set('localModels', this.localPrefs)
    this.emit()
  }

  setLocalModel(name: unknown): void {
    if (name !== null && !isModelName(name)) return
    this.localPrefs = { ...this.localPrefs, model: name }
    this.store.set('localModels', this.localPrefs)
    this.emit()
  }

  /** Download a model, then make Klip's copy of it. Only the user's Download click gets here (D71). */
  async installLocalModel(name: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
    if (!isModelName(name)) return { ok: false, error: 'That is not a model name.' }
    if (this.localInstall && (this.localInstall.step === 'downloading' || this.localInstall.step === 'preparing')) return { ok: false, error: 'A download is already running.' }
    const ctrl = new AbortController()
    this.installAbort = ctrl
    const set = (v: LocalInstallView | null) => {
      this.localInstall = v
      this.emit()
    }
    set({ name, step: 'downloading', fraction: null, message: null })
    let lastEmit = 0
    const pulled = await this.ollama.pull(
      name,
      (p) => {
        // Many progress lines a second: send the screen a few times a second.
        if (Date.now() - lastEmit < 250) return
        lastEmit = Date.now()
        set({ name, step: 'downloading', fraction: p.fraction, message: p.status || null })
      },
      ctrl.signal,
    )
    this.installAbort = null
    if (!pulled.ok) {
      set({ name, step: 'error', fraction: null, message: pulled.error })
      return pulled
    }
    set({ name, step: 'preparing', fraction: null, message: null })
    const made = await this.ollama.prepare(name)
    await this.refreshLocalModels()
    if (!made.ok) {
      set({ name, step: 'error', fraction: null, message: made.error })
      return made
    }
    set({ name, step: 'done', fraction: 1, message: null })
    return { ok: true }
  }

  cancelLocalInstall(): void {
    this.installAbort?.abort()
  }

  async prepareLocalModel(name: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
    if (!isModelName(name)) return { ok: false, error: 'That is not a model name.' }
    const made = await this.ollama.prepare(name)
    await this.refreshLocalModels()
    return made.ok ? { ok: true } : made
  }

  openOllama(what: unknown): void {
    if (what === 'download') void shell.openExternal(OLLAMA_DOWNLOAD_URL)
    else if (what === 'app') void shell.openPath('/Applications/Ollama.app')
  }

  setRemoteNoticeSeen(seen: unknown): void {
    if (typeof seen !== 'boolean') return
    this.remoteNoticeSeen = seen
    this.store.set('remoteNoticeSeen', seen)
    this.emit()
  }

  /** The Dock icon or a second launch: bring the panel up. Never hides it (the window that was just shown asks again). */
  showPanelFromApp(): void {
    if (!this.windows.panelOpen()) this.windows.showPanel(true)
  }

  togglePanel(): void {
    this.windows.togglePanel()
  }

  hidePanel(): void {
    this.windows.hidePanel()
  }

  // ---- quick bar & dictation --------------------------------------------------

  private toggleQuickBar(): void {
    if (this.windows.quickBarVisible()) return this.hideQuickBar()
    // Each time the bar opens it starts a new chat with the selected agent. newChat leaves an
    // agent that is working alone (so a running task stays in view) and reuses a chat that is
    // still empty, so opening and closing the bar never piles up blank chats. The old chat
    // stays in the agent's chat list.
    this.newChat(this.selectedId)
    this.windows.showQuickBar(() => this.windows.quickBar?.webContents.send(CH.quickBarShown, { listen: false }))
    // The user may have allowed Klip in System Settings since the last check.
    if (!this.screenAllowed() && !this.setup.checking) void this.refreshPermissions()
  }

  /** Press to talk, press again to send: the quick bar sends when the transcript is final. */
  private dictateShortcut(): void {
    if (this.windows.quickBarVisible() && this.dictationListening) this.dictation.stop('ui')
    else this.windows.showQuickBar(() => this.windows.quickBar?.webContents.send(CH.quickBarShown, { listen: true }))
  }

  hideQuickBar(): void {
    this.dictation.cancel('ui')
    this.windows.hideQuickBar()
  }

  resizeQuickBar(height: number): void {
    this.windows.resizeQuickBar(height)
  }

  /** Quick-bar screen questions waiting to open the chat once the screen has been read. */
  private chatAfterLook = new Set<string>()

  openPanel(id: unknown): void {
    this.hideQuickBar()
    if (typeof id === 'string' && this.sessions.has(id)) this.selectGhost(id)
    this.windows.showPanel(true)
  }

  startDictation(): Promise<void> {
    return this.dictation.start()
  }

  stopDictation(): void {
    this.dictation.stop('ui')
  }

  cancelDictation(): void {
    this.dictation.cancel('ui')
  }

  setVoice(patch: unknown): void {
    this.voice.setSettings(patch)
    this.hey.setEnabled(this.voice.view().settings.hey)
  }

  testVoice(): void {
    this.voice.test()
  }

  hushVoice(): void {
    this.voice.hush()
  }

  // ---- routine files (docs/16-routine-files.md) ------------------------------------

  /** Approve the text the user is looking at; refused if the file on disk is different. `enable` null keeps it on or off as it was. */
  approveRoutineFile(id: unknown, seen: unknown, enable: unknown): { ok: true } | { ok: false; error: string } {
    if (typeof id !== 'string' || typeof seen !== 'string' || (enable !== null && typeof enable !== 'boolean')) return { ok: false, error: 'Unknown scheduled routine.' }
    const r = this.routineFiles.approve(id, seen, enable)
    if (r.ok && enable === true) this.bump((p) => ({ ...p, scheduledOn: p.scheduledOn + 1 }))
    return r
  }

  setRoutineFileEnabled(id: unknown, on: unknown): { ok: true } | { ok: false; error: string } {
    if (typeof id !== 'string' || typeof on !== 'boolean') return { ok: false, error: 'Unknown scheduled routine.' }
    const r = this.routineFiles.setEnabled(id, on)
    if (r.ok && on === true) this.bump((p) => ({ ...p, scheduledOn: p.scheduledOn + 1 }))
    return r
  }

  /** Delete a routine file: to the Trash, with its approval forgotten. Only the user's click gets here. */
  async deleteRoutineFile(id: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
    if (typeof id !== 'string') return { ok: false, error: 'Unknown scheduled routine.' }
    return this.routineFiles.remove(id, (path) => shell.trashItem(path))
  }

  newRoutineFile(kind: unknown): { ok: true } | { ok: false; error: string } {
    const r = this.routineFiles.create(kind)
    return r.ok ? { ok: true } : r
  }

  reloadRoutineFiles(): void {
    this.routineFiles.reload()
  }

  openRoutinesFolder(): void {
    void shell.openPath(this.routineFiles.dir)
  }

  openRoutineFile(id: unknown): void {
    const name = typeof id === 'string' ? this.routineFiles.fileName(id) : null
    if (name) void shell.openPath(join(this.routineFiles.dir, name))
  }

  revealRoutineFile(id: unknown): void {
    const name = typeof id === 'string' ? this.routineFiles.fileName(id) : null
    if (name) shell.showItemInFolder(join(this.routineFiles.dir, name))
  }

  runRoutineFile(id: unknown, answers: unknown): { ok: true } | { ok: false; error: string } {
    const r = this.proactive.runRoutineFile(id, answers)
    if (!r.ok) return r
    // Show the run at once: it is a screen of its own, with the work going on in it.
    if (r.helperId) this.openPanel(r.helperId)
    return { ok: true }
  }

  readRoutineFile(id: unknown): { ok: true; text: string } | { ok: false; error: string } {
    return typeof id === 'string' ? this.routineFiles.read(id) : { ok: false, error: 'Unknown scheduled routine.' }
  }

  /** The editor's buttons. Turning on or testing approves exactly this text: the user is looking at it. */
  saveRoutineFile(id: unknown, text: unknown, then: unknown): { ok: true; id: string } | { ok: false; error: string } {
    if ((id !== null && typeof id !== 'string') || typeof text !== 'string' || (then !== 'save' && then !== 'turn_on' && then !== 'test')) return { ok: false, error: 'Unknown scheduled routine.' }
    const done = this.routineFiles.apply(id, text, then)
    if (done.ok && then === 'turn_on') this.bump((p) => ({ ...p, scheduledOn: p.scheduledOn + 1 }))
    if (!done.ok || then !== 'test') return done
    const run = this.runRoutineFile(done.id, '')
    return run.ok ? done : run
  }

  // ---- actions (docs/17-actions.md) --------------------------------------------------
  // Every call here comes from the user's click in the panel or the quick bar, over IPC that
  // main checks (ipc-schema.ts, then the types again here). Nothing on the bridge reaches them,
  // so an agent can't create, edit, approve, delete or start an action.

  reloadActionFiles(): void {
    this.actionFiles.reload()
  }

  readActionFile(id: unknown): { ok: true; text: string } | { ok: false; error: string } {
    return typeof id === 'string' ? this.actionFiles.read(id) : { ok: false, error: 'Unknown routine.' }
  }

  /** Save from Klip's editor. The saved text is approved: the user wrote or read it there. */
  saveActionFile(id: unknown, text: unknown): { ok: true; id: string } | { ok: false; error: string } {
    if ((id !== null && typeof id !== 'string') || typeof text !== 'string') return { ok: false, error: 'Unknown routine.' }
    const r = this.actionFiles.save(id, text)
    if (r.ok) this.bump((p) => ({ ...p, routinesMade: Math.max(p.routinesMade, this.actionFiles.views().filter((v) => v.status !== 'invalid').length) }))
    return r
  }

  /** Approve the text the user is looking at; refused if the file on disk is different. */
  approveActionFile(id: unknown, seen: unknown): { ok: true } | { ok: false; error: string } {
    if (typeof id !== 'string' || typeof seen !== 'string') return { ok: false, error: 'Unknown routine.' }
    return this.actionFiles.approve(id, seen)
  }

  /** To the Trash, with its approval forgotten. The panel asks "Move to the Trash?" first. */
  async deleteActionFile(id: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
    if (typeof id !== 'string') return { ok: false, error: 'Unknown routine.' }
    return this.actionFiles.remove(id, (path) => shell.trashItem(path))
  }

  openActionsFolder(): void {
    void shell.openPath(this.actionFiles.dir)
  }

  /** Schedule it (D68): a copy in the routines folder, new and unapproved. The user reviews it there. */
  scheduleActionFile(id: unknown, schedule: unknown): { ok: true; id: string } | { ok: false; error: string } {
    return scheduleAction({ actions: this.actionFiles, routines: this.routineFiles }, id, schedule)
  }

  // ---- Connections (D65) -------------------------------------------------------

  /** Settings → Connections → List tools: start the server once, in Klip's own work folder. */
  listMcpTools(id: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
    return this.mcp.listTools(id, this.workDir)
  }

  /** What the gate needs from the controller. The task object itself is returned, so a stopped task is noticed. */
  private mcpHost(): McpGateHost {
    return {
      servers: () => this.mcp.all(),
      task: (sid) => this.sessions.get(sid)?.task ?? null,
      lookOnly: (sid) => this.sessions.get(sid)?.record.lookOnly === true,
      mode: (sid) => {
        const s = this.sessions.get(sid)
        return effectiveModeForTask(s ? s.mode(this.approvalMode) : this.approvalMode, s?.task?.escapeOk ?? true)
      },
      paused: () => this.paused !== null,
      holdWhilePaused: async (sid) => {
        const task = this.sessions.get(sid)?.task
        task?.idle?.pause()
        await this.holdWhilePaused()
        task?.idle?.resume()
      },
      ask: async (sid, id, action, reason, preview) => {
        const s = this.sessions.get(sid)
        if (!s?.task) return 'cancelled'
        const task = s.task
        task.idle?.pause()
        this.notifyNeedsYou(s, action)
        // Firm: only a click answers it, never a spoken yes.
        const outcome = await s.approvals.request(id, action, reason, preview, Date.now(), true)
        task.idle?.resume()
        if (outcome === 'approved') task.approved += 1
        else if (outcome === 'declined') task.declined += 1
        return outcome
      },
      record: (item) => this.record(item),
    }
  }

  /** The gate for one session's turn (Kiro CLI asks it from its ACP permission requests). */
  private mcpGate(sessionId: string): (call: McpCall) => Promise<GateAnswer> {
    return (call) => gateMcpCall(this.mcpHost(), sessionId, call)
  }

  /**
   * Claude Code's permission prompt, from ghost-hands over this session's bridge. Only a tool of
   * one of Klip's own servers, in a session running on Claude Code, goes to the gate.
   */
  private async onMcpPermission(sessionId: string, msg: Extract<InboundMessage, { type: 'mcp.permission' }>): Promise<{ allow: boolean; reason: string }> {
    const s = this.sessions.get(sessionId)
    const named = parseClaudeToolName(msg.tool)
    if (!s || s.backendId !== 'claude' || !named) return { allow: false, reason: 'Klip only allows its desktop tools, read-only tools and the servers you turned on in Connections.' }
    const whole = msg.input.length > 0 && msg.inputChars === msg.input.length
    let args: unknown = {}
    if (whole) {
      try {
        args = JSON.parse(msg.input)
      } catch {
        args = {}
      }
    }
    return gateMcpCall(this.mcpHost(), sessionId, { server: named.server, tool: named.tool, args, argChars: whole ? argsLength(args) : msg.inputChars, ...(whole ? {} : { previewText: `${msg.input}\n…` }) })
  }

  /**
   * Run now: the chosen agent (`agentId`, else the selected one) runs the approved file in a new
   * incognito chat, with the usual policy, approvals, send limit, Pause and Esc. The run's screen
   * opens at once. An agent the renderer names must exist; it is never created from here.
   */
  runActionFile(id: unknown, answers: unknown, agentId?: unknown, why: RunWhy = 'manual'): { ok: true } | { ok: false; error: string } {
    if (typeof id !== 'string' || (agentId !== undefined && agentId !== null && typeof agentId !== 'string')) return { ok: false, error: 'Unknown routine.' }
    const pick = typeof agentId === 'string' ? agentId : this.selectedId
    const s = pick ? this.sessions.get(pick) : undefined
    if (!s) return { ok: false, error: typeof agentId === 'string' ? 'That agent is gone. Pick another.' : 'Make an agent first.' }
    if (s.task) return { ok: false, error: `${s.name} is busy. Try again when it finishes, or pick another agent.` }
    const run = this.actionFiles.run(id, answers, localClock(Date.now()).date)
    if (!run.ok) return run
    if (!this.offRecord.available(this.agentOf(s))) return { ok: false, error: `${s.name}’s AI app can’t run a routine without saving the chat. Pick another AI app for ${s.name} in its profile.` }
    if (!this.startProactiveTask(s.id, run.display, run.prompt, { glance: run.glance, show: true, run: { routine: id, why: why === 'quick_bar' || why === 'offer' ? why : 'manual' } })) {
      return { ok: false, error: 'Klip couldn’t start the routine. Check that Klip is set up, and that it can see your screen (Settings → This Mac).' }
    }
    this.openPanel(s.id)
    return { ok: true }
  }

  /** Read aloud: one finished reply from an agent, looked up here so the renderer never chooses the text. */
  readAloud(sessionId: unknown, messageId: unknown): void {
    const s = typeof sessionId === 'string' ? this.sessions.get(sessionId) : undefined
    const m = s && typeof messageId === 'string' ? s.messages.find((x) => x.id === messageId) : undefined
    if (!s || !m || m.role !== 'ghost' || m.streaming || !m.text.trim()) return
    this.voice.read(s.id, m.id, m.text)
  }

  setOverlayInteractive(webContentsId: number, v: unknown): void {
    this.windows.setInteractive(webContentsId, v === true)
  }

  resolveApproval(id: unknown, approved: unknown): void {
    if (typeof id !== 'string' || typeof approved !== 'boolean') return
    // ghost-hands brings the target app back to the front itself before it acts, and
    // waits for the user's hand to leave the mouse after clicking Approve.
    for (const s of this.sessions.values()) if (s.approvals.current?.id === id) s.approvals.resolve(id, approved)
  }

  // ---- bridge ----------------------------------------------------------------

  private selfPids(): number[] {
    return [process.pid, ...app.getAppMetrics().map((m) => m.pid)]
  }

  private record(item: ActivityItem): void {
    const i = this.activity.findIndex((a) => a.id === item.id)
    this.activity = i < 0 ? [...this.activity, item].slice(-300) : [...this.activity.slice(0, i), item, ...this.activity.slice(i + 1)]
    // Off the record, looking isn't logged to disk; input actions still are, for the audit trail.
    const offRecordLook = this.sessions.get(item.sessionId)?.task?.offRecord === true && item.action.kind === 'observe'
    if (!offRecordLook) this.store.saveAction(item)
    this.emit()
  }

  private async onRequest(sessionId: string, msg: Extract<InboundMessage, { type: 'action.request' }>): Promise<{ decision: 'allow' | 'deny'; reason: string; detail?: string }> {
    const s = this.sessions.get(sessionId)
    const task = s?.task ?? null
    // Paused: hold the step. Nothing is decided, shown or done until the user resumes (or stops).
    if (this.paused && s && task && !task.aborted) {
      task.idle?.pause()
      await this.holdWhilePaused()
      task.idle?.resume()
      if (s.task !== task || task.aborted) return { decision: 'deny', reason: 'aborted' }
      if (this.paused) return { decision: 'deny', reason: 'PAUSED: the user paused all agents. Wait a moment, then try the same step again. Do not look for another way.' }
    }
    // A note touches nothing on the desktop: it neither waits for the lease nor takes it.
    const needsDesktop = msg.action.kind !== 'save'
    if (s && task && !task.aborted && needsDesktop) await this.waitForCrewDesktop(s, task)
    const active = Boolean(s && task && !task.aborted)
    // Claim the desktop if it is free; the policy then judges with the lease known.
    const holds = active && s && needsDesktop ? this.takeDesktop(s) : false
    const holder = this.desktopHolderId ? this.sessions.get(this.desktopHolderId) : undefined
    const verdict = evaluate(msg.action, DEFAULT_POLICY, {
      taskActive: active,
      actionsThisTask: task?.actions ?? 0,
      taskStartedAt: task?.startedAt ?? 0,
      now: Date.now(),
      consecutiveErrors: task?.consecutiveErrors ?? 0,
      selfPids: this.selfPids(),
      mode: effectiveModeForTask(s ? s.mode(this.approvalMode) : this.approvalMode, task?.escapeOk ?? true),
      sendsThisTask: task?.sends ?? 0,
      desktopBusy: active && !holds,
      desktopHolder: holder?.name,
      observeOnly: task?.glance === true || s?.record.lookOnly === true,
      // Only a look-only helper whose template says so, or a Break this down task the user started, may scroll (D42, D54); never a Glance, never on the agent's word.
      lookOnlyScroll: task?.glance !== true && (task?.breakdown === true || template(s?.record.template)?.lookOnlyScroll === true),
      scrollsThisTask: task?.scrolls ?? 0,
      notesThisTask: task?.notesSaved ?? 0,
      notesApproved: task?.notesApproved === true,
      // A look the user started themselves already says yes to an image; otherwise the first image in a task asks (D70).
      screenshotsOk: task?.screenshotsOk === true || task?.glance === true || task?.breakdown === true || task?.local === true,
      offRecord: task?.offRecord === true,
    })
    const item = newActivityItem(msg, verdict, { sessionId, taskId: task?.id, taskTitle: task?.title }, Date.now())
    if (!s || !task || task.aborted) {
      this.record({ ...item, status: 'denied' })
      return { decision: 'deny', reason: verdict.reason || 'No task is running.' }
    }
    task.actions += 1
    task.requests.set(msg.id, item)
    const detail = msg.action.kind === 'keys' ? formatKeys(msg.action.keys) : msg.action.kind === 'scroll' ? msg.action.direction : msg.action.kind === 'point' ? msg.action.caption || null : null
    this.dispatch(s, { type: 'action.requested', id: msg.id, kind: msg.action.kind, detail })
    this.dispatch(s, { type: 'action.decided', id: msg.id, decision: verdict.decision })

    if (verdict.decision === 'deny') {
      task.consecutiveErrors += 1
      this.record({ ...item, status: 'denied' })
      if (verdict.rule === 'observe_only' && !task.toldLookOnly) {
        task.toldLookOnly = true
        this.addMessage(s, 'system', task.glance ? `About my screen only looks. Turn it off to let ${s.name} click and type.` : `${s.name} can only look right now. Turn on Remote control next to the message box, then ask again.`)
      }
      return { decision: 'deny', reason: verdict.reason }
    }
    if (verdict.decision === 'ask') {
      this.record(item)
      task.idle?.pause()
      this.notifyNeedsYou(s, msg.action)
      const outcome = await s.approvals.request(msg.id, msg.action, verdict.reason, approvalPreview(msg.action, verdict, msg.preview), Date.now(), verdict.firm === true)
      task.idle?.resume()
      if (s.task !== task || task.aborted) return { decision: 'deny', reason: 'aborted' }
      this.dispatch(s, { type: 'approval.resolved', id: msg.id, approved: outcome === 'approved' })
      if (outcome === 'approved') task.approved += 1
      if (outcome !== 'approved') {
        task.declined += outcome === 'declined' ? 1 : 0
        task.consecutiveErrors += 1
        this.record({ ...item, status: 'declined', summary: outcome === 'expired' ? 'No answer within 60 seconds.' : 'You declined.' })
        if (outcome === 'expired' || outcome === 'declined') {
          const notice = declinedNotice(outcome)
          this.addMessage(s, 'system', notice.text, randomUUID(), [], notice.retry ? { retry: true } : {})
        }
        return { decision: 'deny', reason: outcome === 'expired' ? 'The user did not answer within 60 seconds.' : 'The user declined this action.' }
      }
    }
    // The user said yes to an image of the screen: later ones in this task do not ask again.
    if (msg.action.kind === 'observe' && msg.action.screenshot) task.screenshotsOk = true
    if (msg.action.kind === 'save') return this.saveNote(s, task, msg, item)
    if (msg.action.kind === 'scroll') task.scrolls = (task.scrolls ?? 0) + 1
    // The agent is about to press Esc itself: until the press is done, an Esc is not the user's.
    if (msg.action.kind === 'keys' && pressesEscape(msg.action.keys)) task.ownEscapeUntil = Date.now() + OWN_ESCAPE_INFLIGHT_MS
    // The quick bar takes keystrokes while it's open: put it away so the agent's typing lands in the user's app.
    if (msg.action.kind === 'keys' || msg.action.kind === 'type') this.windows.hideQuickBar()
    this.record({ ...item, status: 'running' })
    // The hands are working now; the CLI is waiting on them, not gone quiet.
    task.idle?.pause()
    return { decision: 'allow', reason: '' }
  }

  /**
   * Write an approved note. Main writes it, not the agent CLI and not ghost-hands: the policy
   * has said yes, and the path is built from ids Klip made (D43). The decision carries the
   * file name back as `detail`; the text goes nowhere but the file.
   */
  private saveNote(s: Session, task: Task, msg: Extract<InboundMessage, { type: 'action.request' }>, item: ActivityItem): { decision: 'allow' | 'deny'; reason: string; detail?: string } {
    const action = msg.action
    if (action.kind !== 'save') return { decision: 'deny', reason: 'Not a note.' }
    const fail = (reason: string) => {
      task.consecutiveErrors += 1
      this.record({ ...item, status: 'failed', summary: reason })
      return { decision: 'deny' as const, reason }
    }
    if (msg.preview === undefined) return fail('The note’s text didn’t arrive, so nothing was saved.')
    const r = writeNote(this.workDir, s.id, task.id, action.name, action.format, msg.preview)
    if (!r.ok) return fail(r.error)
    task.notesSaved = (task.notesSaved ?? 0) + 1
    task.notesApproved = true
    this.record({ ...item, status: 'running' })
    this.addMessage(s, 'system', `${s.name} saved a note: ${r.name}`, randomUUID(), [], { note: { taskId: task.id, name: r.name, bytes: r.bytes } })
    return { decision: 'allow', reason: '', detail: r.name }
  }

  /** Open a note, or show it in Finder. The path is rebuilt here from ids and a name, never taken from a renderer. */
  openNote(sessionId: unknown, taskId: unknown, name: unknown, reveal: boolean): void {
    if (typeof sessionId !== 'string' || typeof taskId !== 'string' || typeof name !== 'string') return
    const s = this.sessions.get(sessionId)
    const path = s ? notePath(this.workDir, s.id, taskId, name) : null
    if (!path) return
    if (reveal) shell.showItemInFolder(path)
    else void shell.openPath(path)
  }

  private onProgress(sessionId: string, msg: Extract<InboundMessage, { type: 'action.progress' }>): void {
    const s = this.sessions.get(sessionId)
    if (!s?.task?.requests.has(msg.id)) return
    this.dispatch(s, { type: 'action.progress', id: msg.id, phase: msg.phase, to: msg.to, durationMs: msg.durationMs, ...(msg.scan ? { scan: msg.scan } : {}) })
  }

  private onResult(sessionId: string, msg: Extract<InboundMessage, { type: 'action.result' }>): void {
    const s = this.sessions.get(sessionId)
    const task = s?.task
    const item = task?.requests.get(msg.id) ?? this.activity.find((a) => a.id === msg.id && a.sessionId === sessionId)
    // The interrupted action's result is the hands stopping: that is the takeover time.
    const abortedAt = this.abortedAt.get(sessionId)
    if (abortedAt !== undefined) {
      this.abortedAt.delete(sessionId)
      this.abortMs = [...this.abortMs, Math.round(performance.now() - abortedAt)].slice(-50)
    }
    if (!s || !item) return
    if ((item.action.kind === 'observe' || item.action.kind === 'watch') && this.chatAfterLook.delete(sessionId)) this.openPanel(sessionId)
    if (task?.requests.has(msg.id)) task.idle?.resume()
    // The agent's Esc has been sent: a short grace for the key event to reach the shortcut, then Esc is the user's again.
    if (task && item.action.kind === 'keys' && pressesEscape(item.action.keys)) task.ownEscapeUntil = Date.now() + OWN_ESCAPE_MS
    this.record({ ...item, status: msg.ok ? 'ok' : 'failed', summary: msg.ok ? msg.summary : `${msg.error ?? 'Failed'}: ${msg.summary}` })
    if (task?.requests.has(msg.id)) {
      if (msg.ok) {
        task.consecutiveErrors = 0
        if (item.action.kind === 'click' || item.action.kind === 'drag') task.clicks += 1
        if (item.action.kind === 'type' || item.action.kind === 'keys') task.typed = true
        if (INPUT_KINDS.has(item.action.kind) && item.action.app) task.apps.add(item.action.app.bundleId)
        if (isSendLike(item.action, DEFAULT_POLICY)) task.sends += 1
      } else {
        task.consecutiveErrors += 1
      }
      this.dispatch(s, { type: 'action.finished', id: msg.id, ok: msg.ok })
    }
  }
}

/** Which ledger row a task counts toward. */
function ledgerFeature(task: { glance?: boolean; breakdown?: boolean; offRecord?: boolean }): LedgerFeature {
  return task.glance ? 'glance' : task.breakdown ? 'breakdown' : task.offRecord ? 'off-record' : 'chat'
}
