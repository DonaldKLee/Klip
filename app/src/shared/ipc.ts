/** Types shared by main, preload and renderers. No runtime imports. */

import type { AboutMe } from './about-me'
import type { Progress } from './achievements'
import type { CostumeId, HairId, ItemId } from './achievements'
import type { PlanView } from './plan'
import type { DoodleMessage } from './doodle'
import type { GhostState } from './ghost-state'
import type { LookId, PeekEdge } from './ghosts'
import type { ModelCatalog, ModelChoice } from './models'
import type { ApprovalMode, HelperAsk } from './policy'
import type { ActivityState } from './activity'
import type { Availability, PrivacyKind, RouteChoice, Routes } from './local-models'
import type { HeldBack } from './assistant-status'
import type { ProactiveSettings, Wander } from './nudge'
import type { WipeReason } from './privacy'
import type { Action } from './protocol'
import type { Attachment } from './attachments'
import type { ProactiveMood, Proposal, Recipe } from './recipes'
import type { TemplateId } from './templates'
import type { UsageReport } from './usage'
import type { TaskReceipt } from './receipt'
import type { HistoryFilter, HistoryPage } from './history'
import type { VoiceOption, VoiceSettings } from './voice'
import type { HeyView } from './hey-klip'
import type { Personality } from './traits'
import type { SkillInfo } from './skills'
import type { McpConnectionsView } from './mcp-connections'

import { BACKEND_IDS, type BackendId } from './backend-id'
export { BACKEND_IDS, type BackendId }

export interface BackendInfo {
  id: BackendId
  name: string
  installed: boolean
  /** Why it can't be used, if it can't. */
  problem: string | null
}

export interface Permissions {
  accessibility: boolean
  screenRecording: boolean
}

export interface Setup {
  checking: boolean
  backends: BackendInfo[]
  selected: BackendId | null
  permissions: Permissions | null
  /** Problem starting ghost-hands (for example uv missing), if any. */
  ghostHandsProblem: string | null
  /** Preparing ghost-hands on first launch. null when it is not being built. */
  ghostHandsProgress: { phase: 'python' | 'install' | 'start'; done: number | null; total: number | null; startedAt: number } | null
  /** Why preparing failed, when it did. The plain text is in `ghostHandsProblem`. */
  ghostHandsCause: 'network' | 'disk' | 'blocked' | 'other' | null
  disclosureAccepted: boolean
  /** The first-run practice task: offered once setup is done, then skipped or done. null: not offered yet. */
  practice: 'offered' | 'skipped' | 'done' | null
}

export type ChatRole = 'user' | 'ghost' | 'system'

/** A note the agent saved for the user. The file is rebuilt from the helper's id, the task id and the name. */
export interface NoteRef {
  taskId: string
  name: string
  bytes: number
}

export interface LocalInstallView {
  name: string
  step: 'downloading' | 'preparing' | 'done' | 'error'
  /** 0 to 1 while downloading and the server says how much; otherwise null. */
  fraction: number | null
  message: string | null
}

export interface LocalView {
  available: Availability
  routes: Routes
  model: string | null
  install: LocalInstallView | null
  /** When Klip last asked Ollama; null until it has. */
  checkedAt: number | null
  /** Local is the default AI app (Settings → AI app). */
  isDefault: boolean
}

export interface ChatMessage {
  id: string
  role: ChatRole
  text: string
  at: number
  /** Names of files the user attached to this message, for the bubble. */
  files?: string[]
  /** A note the agent saved for the user: the chat shows it with Open and Reveal in Finder. */
  note?: NoteRef
  /** A finished task's record (shared/receipt.ts). Only on a system message. */
  receipt?: TaskReceipt
  /** True while the ghost's reply is still streaming in. */
  streaming?: boolean
  /** An agent stopped mid-task: the chat offers Try again on this message while it is the newest. Memory only. */
  retry?: boolean
  /** The agent could only look or point and the task needs more: the chat offers a button that turns Remote control on and runs it again (D61). Memory only. */
  offerRemote?: boolean
  /**
   * This line records an image of the screen sent to the AI app (sent-image-preview). `kept` carries a
   * small copy held in main's memory until `until`; `gone` says why it isn't any more. The store keeps only that there was one.
   */
  sentImage?: SentImageView
}

export type SentImageView = { state: 'kept'; src: string; until: number } | { state: 'gone'; why: 'expired' | 'quit' | 'deleted' | 'off_record' }

export interface ActivityItem {
  id: string
  sessionId: string
  at: number
  action: Action
  decision: 'allow' | 'ask' | 'deny'
  rule: string
  reason: string
  status: 'pending' | 'running' | 'ok' | 'failed' | 'denied' | 'declined'
  summary: string
  /** The task this step belongs to, and what the user asked for. Missing on old entries. */
  taskId?: string
  taskTitle?: string
  /** A declined approval that nobody answered in 60 seconds (status stays 'declined'). */
  outcome?: 'expired'
}

export interface ApprovalRequest {
  id: string
  action: Action
  reason: string
  expiresAt: number
  /** The text a `type` action will type. Only while the card is up; never stored or logged. */
  preview?: string
  /** An ask Full access doesn't waive. Only a click answers it, never a spoken yes. */
  firm?: boolean
  /** The "Don't ask again in {App} during this task" line, only when this ask may be allowed for the task (D81). Set by Klip. */
  allowLabel?: string
}

/** Talking with Klip, for the overlay pill and Settings → Voice. */
export interface VoiceView {
  settings: VoiceSettings
  /** What Klip is doing with its voice right now. */
  state: 'idle' | 'speaking' | 'listening' | 'thinking'
  /** The helper it's speaking for, if any. */
  sessionId: string | null
  /** What it said last, or what it's waiting for an answer to. */
  line: string | null
  /** What it heard so far while listening. */
  heard: string
  /** Microphone level 0..1 while listening. */
  level: number
  /** The English voices macOS has, for the picker. */
  voices: VoiceOption[]
  problem: string | null
  /** The "Hey Klip" wake-phrase loop. */
  hey: HeyView
  /** The reply being read aloud on request (Read aloud), by message id. */
  reading: string | null
}

export interface Point {
  x: number
  y: number
}

/** A chat in a ghost's history, for the chat list. */
export interface ChatSummary {
  id: string
  /** From the first message; empty for a chat with no messages yet. */
  title: string
  updatedAt: number
}

/** One ghost: an agent CLI conversation with its own name, look and state. */
export interface SessionView {
  id: string
  name: string
  look: LookId
  costume: CostumeId | null
  hair: HairId | null
  /** Pace and traits; General when empty. */
  personality: Personality
  /** The model picked for this ghost, for one agent CLI. null: that CLI's default. */
  model: ModelChoice | null
  /** The ghost's own agent CLI, or null for the default (setup.selected). */
  backend: BackendId | null
  /** The helper template it started from (null: none), and its role, added to each prompt. */
  template: TemplateId | null
  role: string
  /** Its own approval setting (null: follows Settings), and the mode its actions are judged under. */
  ask: HelperAsk | null
  mode: ApprovalMode
  /** Only looks at the screen; the policy engine denies every input action. */
  lookOnly: boolean
  /** Klip, the first agent: it can't be renamed or closed. */
  primary: boolean
  /** Set to Local: every task runs on a model on this Mac, or doesn't run. */
  local: boolean
  /** When it last became idle (ms), for bored and sleeping moods; null while not idle. */
  idleSince: number | null
  ghost: GhostState
  messages: ChatMessage[]
  /** The chat shown, and this ghost's chats newest first. */
  chatId: string
  chats: ChatSummary[]
  approval: ApprovalRequest | null
  /**
   * A follow-up question the agent is waiting on (D82), or null. `late`: the agent has stopped waiting,
   * so an answer is sent as the user's next message instead of back into the running task.
   */
  question: QuestionView | null
  taskRunning: boolean
  /** This ghost holds the desktop (screen, mouse and keyboard). */
  hasDesktop: boolean
  /** Replies or results the user has not seen in the panel yet. */
  unread: boolean
  /** Next steps sent while it worked; each starts when the task before it ends. */
  queued: string[]
  /** The newest steps of the running task, in plain words (shared/steps.ts). Empty when idle. */
  steps: Array<{ id: string; text: string; state: 'done' | 'doing' | 'waiting' | 'failed' }>
  /** Earlier steps of that task were left out of `steps`. */
  stepsMore: boolean
  /** The agent's plan for the running task, as a checklist; null when it has none. */
  plan: PlanView | null
  /** Where the ghost rests, in overlay coordinates: its spot in the docked corner. */
  home: Point
  /** Not on the desktop: every helper but the first starts this way. It still shows while using the mouse or asking. */
  hidden: boolean
  /** In a crew task: leading it, or helping another ghost (named in crewLead). */
  crewRole: 'lead' | 'helper' | null
  crewLead: string | null
  /** Panel only: `messages` holds just the chat from this index on; the earlier ones are what the panel already has (shared/message-tail.ts). */
  messagesFrom?: number
  /** Asks the user allowed for this task: a key and its chip text. Empty when idle (D81). */
  taskAllowed: Array<{ key: string; label: string }>
}

/** One part of a crew task, handed from the lead ghost to a helper. */
export interface CrewJobView {
  id: string
  leadId: string
  helperId: string
  task: string
  status: 'running' | 'done' | 'failed'
  startedAt: number
}

/** How a prompt should run, chosen by the user where they typed it. */
/** Experimental features, off by default, switched on in Settings under Labs. */
export type LabId = 'crew'

export interface Labs {
  /** A ghost may lead a task and hand parts of it to other ghosts. */
  crew: boolean
}

export interface PromptOptions {
  /** Lead the task as a crew: the ghost may hand parts to other ghosts. */
  crew?: boolean
  /** Glance: look at the screen once and answer, without acting. */
  glance?: boolean
  /** Study this: watch the screen for this many seconds (15, 30 or 60) and teach what it showed. Look-only. */
  study?: number
  /** Break this down: look at what is on screen and write a specs doc into the chat. */
  breakdown?: boolean
  /** Show me: answer by drawing on the screen (doodle mode). Look-only; needs no Remote control. */
  show?: boolean
  /** Files and images the user attached; saved into the task folder for the agent to read. */
  attachments?: Attachment[]
  /** The first message after the quick bar opened: it starts a new chat, after the running task if there is one (quick-bar-fresh-chat). */
  fresh?: boolean
  /**
   * Klip, not the user, turned this question into a glance (quick-bar-fresh-chat: it read as a question about
   * the screen). Look-only as usual, but the first image still asks (D70): the user didn't pick About my screen.
   */
  autoGlance?: boolean
}

export type DictationState = 'idle' | 'starting' | 'listening' | 'finishing'

/** Live dictation, pushed to the panel and the quick bar while the mic is on. */
export interface DictationEvent {
  state: DictationState
  /** The transcript so far for this utterance. */
  text: string
  /** Input level from 0 to 1, for the meter. */
  level: number
  /** Set once, when the utterance ends. */
  final: boolean
  error: string | null
  /** Something to show while it gets ready (the first-time model download). */
  note?: string
}

export interface WardrobeState {
  /** Costumes and hairstyles unlocked so far. */
  owned: ItemId[]
  /** Milestone counts, so each locked item can say how close it is. */
  progress: Progress
  /** Unlocked most recently and not yet seen in Style, for a small dot. */
  fresh: ItemId | null
}

export interface AppSnapshot {
  /** Panel only: which full snapshot the chat tails in this one build on (shared/message-tail.ts). */
  tailBase?: number
  /** Panel only: parts left out because they are the same as in the last send; the panel keeps its copy. */
  unchanged?: string[]
  /** Marks Klip is drawing on the screen (doodle mode); null when there are none. Display only. */
  doodle: DoodleMessage | null
  /** Show sticky notes on screen even while a microphone or camera is on (maybe a screen share). Off by default. */
  doodleCalls: boolean
  sessions: SessionView[]
  /** The ghost the panel is showing. */
  selectedId: string | null
  /** The ghost whose chat is on screen right now (the panel is showing), or null. */
  chatOpenFor: string | null
  /** The ghost holding the desktop, if any. */
  desktopHolderId: string | null
  /** The user paused every agent: new steps are held until they resume. */
  paused: boolean
  /** The Mac is running on battery: idle agents hold still sooner to save it (docs/23-energy.md). */
  onBattery: boolean
  setup: Setup
  wardrobe: WardrobeState
  approvalMode: ApprovalMode
  maxGhosts: number
  /** Every display's bounds in global points (primary display's top-left is 0, 0), for the overlays. */
  displays: { x: number; y: number; width: number; height: number }[]
  /** Every ghost hidden from the desktop at once. */
  allHidden: boolean
  /** The screen edge resting agents tuck into, head first. */
  peekEdge: PeekEdge
  /** The user ticked "Don't show this again" on the Remote control notice. */
  remoteNoticeSeen: boolean
  /** Models on this Mac (docs/22, D71): what is installed, which kinds of work use one, and a download in progress. */
  local: LocalView
  crew: CrewJobView[]
  /** The global shortcuts that work, as Electron accelerators (null if taken by another app). */
  shortcuts: { quickBar: string | null; dictate: string | null; panel: string | null; hideAll: string | null; stopAll: string | null; pause: string | null; pauseAgents: string | null }
  proactive: ProactiveView
  /**
   * Saved actions you run with Run now (docs/17-actions.md), and their folder. `agents`: the agents an action can
   * run on, in roster order: those whose AI app can run a chat without saving it (an action is always incognito).
   */
  actions: { files: ActionFileView[]; dir: string | null; agents: string[] }
  /** Whether idle ghosts may stroll right now, and how much (shared/ambient.ts). Decided in main, where the sensing is. */
  ambient: { allowed: boolean; level: Wander }
  /** How long the last takeovers took (ms), for Settings → Safety. Memory only. */
  abortMs: number[]
  labs: Labs
  /** Whether Klip may look at the screen when a message doesn't say what it's about (screen-context-rule). */
  lookWhenVague: boolean
  /** The chime and the banner for "needs you" (Settings → Notifications). */
  notify: { sound: boolean; banner: boolean }
  /** Hide the ghosts and quick bar from screenshots, recordings and screen sharing (Settings → This Mac). */
  hideFromCapture: boolean
  voice: VoiceView
  /** Klip opens when the user logs in. `approval`: macOS wants the user to allow it in Login Items. */
  login: { on: boolean; approval: boolean }
  /** The user's own agent skills: whether ghosts use them, and what each CLI has (shared/skills.ts). */
  skills: { on: boolean; byAgent: Partial<Record<BackendId, SkillInfo[]>> }
  /** Models each agent CLI offers, as it reported them. Missing: not asked yet. */
  models: Partial<Record<BackendId, ModelCatalog>>
  /** How much of its usage limit each agent CLI says is used. Missing: not asked yet. */
  usage: Partial<Record<BackendId, UsageReport>>
  /** What the last few tasks cost per agent CLI, in points of its limit (memory only), for "About N tasks left". */
  usageSpend: Partial<Record<BackendId, number[]>>
  /** The user's own MCP servers (Settings → Connections, D65). Env names only, never their values. */
  connections: McpConnectionsView
}

/** A proactive nudge: one at a time, above the proactive helper, gone after 20 s. Plain text. */
export interface NudgeView {
  id: string
  recipeId: string
  helperId: string
  text: string
  choices: string[]
  expiresAt: number
  /** The routine's trigger in plain words, from stored text only. */
  why: string
  /** Set when this bubble is a habit offer (D68): what "Why am I seeing this?" shows. Choices are [accept, Not now, Never here]. */
  habit?: HabitOfferView
}

/** How the user answers a habit offer: Run now or Make a Routine, Not now, Never here, or put it away (Less often). */
export type HabitAnswer = 'accept' | 'later' | 'never' | 'dismiss'

export interface HabitOfferView {
  /** The offer's key, also its preference-memory id: `habit-<routine id>` or `habit-h-1234`. */
  offerId: string
  kind: 'run' | 'make'
  /** The Routine a run offer would run. */
  routineId: string | null
  signal: 'copy_loop' | 'similar_request' | 'app_pair' | null
  /** The one log summary behind the offer, for "Why am I seeing this?". */
  whyLine: string
  /** 0 to 1 for a run offer; null for Make a Routine. */
  confidence: number | null
}

/** What Make a Routine opens in the Routine editor. Built without a model; nothing is saved until Save. */
export interface HabitDraft {
  offerId: string
  text: string
  signal: 'copy_loop' | 'similar_request' | 'app_pair'
  /** "Write it for me" can still be pressed for this draft (one task per tap). */
  canWrite: boolean
}

export interface HabitsPactView {
  version: number
  title: string
  /** Exactly what the log holds. */
  logged: readonly string[]
  /** What is never recorded. */
  never: readonly string[]
  /** The site watch list: the only site names ever written down. */
  sites: readonly string[]
  where: string
}

export interface HabitsState {
  on: boolean
  pactAccepted: boolean
  /** The menu-bar Pause is on: nothing is logged and no offer is made. */
  paused: boolean
  pact: HabitsPactView
  counts: { records: number; runs: number; offers: number; habits: number; tombstones: number; badLines: number }
  /** The `updated:` stamp of habits.md (`2026-11-16 09:30`), or null. */
  lastUpdated: string | null
  filePath: string
  folderPath: string
  /** Why habits.md can't be read or written, naming its line. While set, no offer is made. */
  fileError: string | null
}

/** How the user put a nudge away. */
export type NudgeNo = 'later' | 'less' | 'never'

/** An ambient cue: a dot on the helper. It never takes a bubble or the daily budget. */
export interface CueView {
  helperId: string
  text: string
}

/** One line in Settings for each nudge. Memory only, wiped with the rest. */
export interface RecentNudge {
  id: string
  at: number
  text: string
}

/** One routine under "What I've learned". */
export interface LearnedView {
  id: string
  name: string
  line: string
  /** Share of showings tapped, from 0 to 100; null before it has been shown. */
  tapRate: number | null
}

/** A routine in Settings → Routines. lastFired and sinceWipe come from the in-memory ledger. */
export interface RoutineView {
  recipe: Recipe
  lines: string[]
  lastFired: number | null
  snoozed: boolean
  /** Why it's resting, in plain words, while `snoozed`. */
  rest: string | null
  /** A step can't run (an unknown Shortcut, a blocked app); see `problem`. */
  problem: string | null
  sinceWipe: { shown: number; tapped: number; dismissed: number }
}

/** "Save this routine?": a routine a helper proposed, waiting for the user (60 s). */
export interface RecipeCardView {
  id: string
  helperId: string
  recipe: Proposal
  lines: string[]
  costsTokens: boolean
  /** A step opens or runs something outside Klip, so "Do this without asking" applies. */
  hasExternal: boolean
  expiresAt: number
}

/** A "Take over" waiting for the user's direction: the quick bar shows a box for it. Memory only. */
export interface DetailsRequest {
  id: string
  helperId: string
  /** What the tip said, so the box says what it is for. */
  context: string
  placeholder: string
  expiresAt: number
}

/** Proactive mode for the renderers. Everything but settings is memory only and cleared by a wipe. */
export interface ProactiveView {
  settings: ProactiveSettings
  /** Shown in Settings → Advanced only. */
  state: ActivityState
  lastSampleAt: number | null
  /** The last suggestion held back and why (memory only), for the status line in Settings. */
  heldBack: HeldBack | null
  nudge: NudgeView | null
  cue: CueView | null
  recent: RecentNudge[]
  learned: LearnedView[]
  /** The daily cap after the user's reactions, and how far they've lowered it. */
  dailyCap: number
  capDrop: number
  mood: ProactiveMood | null
  recipes: RoutineView[]
  timer: { endsAt: number; minutes: number } | null
  /** Off-the-record chats per helper: memory only, forgotten at the next wipe. */
  offRecord: Record<string, ChatMessage[]>
  /** The proactive helper's agent CLI can run without saving, so thinking and looking choices show. */
  offRecordAvailable: boolean
  cards: RecipeCardView[]
  hooks: { claude: 'absent' | 'installed' | 'unknown'; codex: 'absent' | 'installed' | 'unknown' }
  /** Agent sessions outside Klip reporting "working" (phase C). */
  agentsWorking: number
  /** Memory only: null after a restart. */
  lastWipe: { at: number; reason: WipeReason } | null
  problem: string | null
  sensing: boolean
  shownToday: number
  /** Set while a tip is waiting for the user's direction. */
  details: DetailsRequest | null
  /** A focus session, while one runs. Memory only. */
  focus: { endsAt: number; minutes: number } | null
  /** Routine files in the routines folder (docs/16-routine-files.md). */
  routineFiles: RoutineFileView[]
  routineFilesDir: string | null
}

/**
 * One routine file. `new`: never approved. `changed`: approved before, the text is different now,
 * so it does not run. `off`: approved, switched off. `ready`: approved and on. `invalid`: see `error`.
 */
export interface RoutineFileView {
  id: string
  fileName: string
  name: string
  /** The first line of its Goal: the one line the list shows. */
  goal: string
  /** The schedule in a few words: "Weekdays 08:30". */
  when: string
  status: 'new' | 'changed' | 'off' | 'ready' | 'invalid'
  error: string | null
  schedule: string
  desktop: 'look' | 'act'
  /** What it will do, in plain words, for the card. */
  lines: string[]
  /** The questions it asks when it starts. */
  inputs: string[]
  offeredToday: boolean
}

/**
 * One action file (docs/17-actions.md). `new`: never approved. `changed`: approved before, the
 * text is different now, so it does not run. `ready`: approved, runs with Run now. `invalid`: see `error`.
 */
export interface ActionFileView {
  id: string
  fileName: string
  name: string
  /** The one line the list shows: the file's `about`, else the first line of its Goal. */
  line: string
  status: 'new' | 'changed' | 'ready' | 'invalid'
  error: string | null
  desktop: 'look' | 'act'
  /** What it will do, in plain words, for the review card. */
  lines: string[]
  /** The blanks it asks for before a run. */
  inputs: Array<{ name: string; question: string; default: string | null }>
  /** Who and where the file itself writes to in Messages (emails, `@name`, `#channel`), so the run box can say how many it sends. */
  recipients: string[]
}

/** A follow-up question on screen (D82). The text is the agent's: render it as plain text. */
export interface QuestionView {
  id: string
  question: string
  options: string[]
  late: boolean
}

/** API the preload exposes to renderers as window.kirogo. */
export interface KiroGoApi {
  getSnapshot(): Promise<AppSnapshot>
  // Proactive mode (docs/10-proactive-mode-lld.md, section 12), each checked in main.
  setProactive(patch: Partial<ProactiveSettings>): Promise<{ ok: true } | { ok: false; error: string }>
  acceptPact(): Promise<void>
  /** "Wipe now": forgets everything proactive mode noticed. */
  wipeProactive(): Promise<void>
  /** About you: a few optional, local-only facts Klip uses to fill forms. */
  getAboutMe(): Promise<AboutMe>
  setAboutMe(raw: unknown): Promise<{ ok: true } | { ok: false; field?: string; error: string }>
  /** Forget reactions to one routine, or all of them. */
  forgetReactions(routineId?: string): Promise<void>
  chooseNudge(nudgeId: string, choice: number): Promise<void>
  dismissNudge(nudgeId: string, how: NudgeNo): Promise<void>
  /** The user's direction for a tip they accepted. Empty starts it as it is. */
  submitNudgeDetails(id: string, text: string): Promise<{ ok: true } | { ok: false; error: string }>
  cancelNudgeDetails(id: string): Promise<void>
  /** Start a focus session of this many minutes (1 to 240), or end the one that runs. */
  startFocus(minutes: number): Promise<{ ok: true } | { ok: false; error: string }>
  endFocus(): Promise<void>
  /** From the Routines form; checked with parseRecipe in main. */
  saveRecipe(recipe: unknown): Promise<{ ok: true } | { ok: false; error: string }>
  setRecipeEnabled(id: string, on: boolean): Promise<void>
  /** Taught and form routines are deleted; a built-in goes back to how it ships. */
  deleteRecipe(id: string): Promise<void>
  /** "Save this routine?" `auto` only counts on a yes, for routines that open or run things. */
  resolveRecipeCard(id: string, approved: boolean, auto: boolean): Promise<void>
  /** Answer a follow-up question: an option's index, or null with the user's own words. */
  answerQuestion(sessionId: string, questionId: string, choice: number | null, text: string | null): Promise<void>
  /** Step 1 of connecting an agent: the change to its settings file, shown before anything is written. */
  installAgentHooks(agent: 'claude' | 'codex'): Promise<{ diff: string; confirmId: string } | { error: string }>
  confirmAgentHooks(confirmId: string): Promise<{ ok: true } | { ok: false; error: string }>
  removeAgentHooks(agent: 'claude' | 'codex'): Promise<void>
  onSnapshot(listener: (snapshot: AppSnapshot) => void): () => void
  /** A new helper, set up from a template (none: a plain helper). */
  createGhost(templateId?: TemplateId): Promise<void>
  closeGhost(sessionId: string): Promise<void>
  selectGhost(sessionId: string): Promise<void>
  /** The helpers in their new order. The first is the main one, the one on the desktop. */
  reorderGhosts(ids: string[]): Promise<void>
  sendPrompt(sessionId: string, text: string, options?: PromptOptions): Promise<void>
  stop(sessionId: string): Promise<void>
  /** Send the last message again after an agent stopped mid-task (only while that notice is the newest message). */
  retryLast(sessionId: string): Promise<void>
  /** From the offer under a reply: turn Remote control on for this agent and send the task again. */
  enableRemoteAndContinue(sessionId: string): Promise<void>
  /** Open or reveal a note the helper saved. Main rebuilds the path from these ids; a path is never sent. */
  openNote(sessionId: string, taskId: string, name: string): Promise<void>
  revealNote(sessionId: string, taskId: string, name: string): Promise<void>
  /** Run the first-run practice task on made-up files, or put the offer away. */
  startPractice(): Promise<void>
  skipPractice(): Promise<void>
  clearQueued(sessionId: string): Promise<void>
  /** `forTask`: "don't ask again" for this kind of step in this app, for this task. Counts only on a yes to a card that offered it. */
  resolveApproval(approvalId: string, approved: boolean, forTask?: boolean): Promise<void>
  /** "Ask again": remove one allowance of the running task. */
  clearTaskAllowance(sessionId: string, key: string): Promise<void>
  selectBackend(id: BackendId): Promise<void>
  recheckSetup(): Promise<void>
  /** The last lines of a failed desktop-tools setup, redacted. */
  getSetupLog(): Promise<string>
  /** Clears Klip's Accessibility and Screen Recording entries in macOS and asks again, for a switch that is on but not working. */
  resetPermissions(): Promise<void>
  openPermissionSettings(kind: keyof Permissions): Promise<void>
  acceptDisclosure(): Promise<void>
  setApprovalMode(mode: ApprovalMode): Promise<void>
  equipCostume(sessionId: string, id: CostumeId | null): Promise<void>
  equipHair(sessionId: string, id: HairId | null): Promise<void>
  /** The user opened Style, so the new-item dot can go. */
  seenStyle(): Promise<void>
  setPersonality(sessionId: string, personality: Personality): Promise<void>
  setGhostBackend(sessionId: string, id: BackendId | null): Promise<void>
  /** null: the agent CLI's default. */
  setGhostModel(sessionId: string, choice: ModelChoice | null): Promise<void>
  /** Ask an agent CLI for its models again (stale lists refresh on their own). */
  refreshModels(agent: BackendId, force?: boolean): Promise<void>
  clearHistory(sessionId: string): Promise<void>
  /** Finished tasks across all agents, newest first, a page at a time. Null when the filter is refused. */
  listHistory(filter: HistoryFilter): Promise<HistoryPage | null>
  /** Delete every audit row, finished-task row and receipt. */
  clearTaskHistory(): Promise<void>
  /** null: follow the setting in Settings. Run free is not a per-helper setting. */
  setGhostAsk(sessionId: string, ask: HelperAsk | null): Promise<void>
  setGhostRole(sessionId: string, role: string): Promise<void>
  setGhostLookOnly(sessionId: string, lookOnly: boolean): Promise<void>
  /** Run this agent on a local model (Ollama) instead of its AI app's cloud model. */
  setGhostLocal(sessionId: string, on: boolean): Promise<{ ok: true } | { ok: false; error: string }>
  /** Make Local the default AI app for every agent set to Default. */
  setDefaultLocal(on: boolean): Promise<{ ok: true } | { ok: false; error: string }>
  /** Let a helper use the mouse and keyboard, and take the user to whatever macOS still needs. */
  enableRemoteControl(sessionId: string): Promise<void>
  /** Stop every helper's task (⌥⌘. and the menu bar). */
  stopAll(): Promise<void>
  setPaused(on: boolean): Promise<void>
  /** Ask the agent CLIs for their usage limits now (one, or all installed). */
  refreshUsage(agent?: BackendId): Promise<void>
  /** The panel was opened for typing: show `view` and put the cursor in the message box. */
  onPanelShown(listener: (e: { view: 'chat' | 'settings' }) => void): () => void
  /** Put the panel away (Esc in the chat). */
  hidePanel(): Promise<void>
  /** Turn an experimental feature on or off (Settings, Labs). */
  setLab(id: LabId, on: boolean): Promise<void>
  setLookWhenVague(on: boolean): Promise<void>
  setOpenAtLogin(on: boolean): Promise<void>
  /** Ghosts use the skills the user installed in their agent CLIs. */
  setUseSkills(on: boolean): Promise<void>
  /** The chime and the banner when a helper needs you and Klip isn't in front. */
  setNotify(sound: boolean, banner: boolean): Promise<void>
  /** Hide the ghosts and quick bar from screenshots, recordings and screen sharing (applies live). */
  setHideFromCapture(on: boolean): Promise<void>
  /** Look at the skill folders again. */
  checkSkills(): Promise<void>
  /** Start a fresh chat with this ghost. Its other chats keep their history and context. */
  newChat(sessionId: string): Promise<void>
  openChat(sessionId: string, chatId: string): Promise<void>
  deleteChat(sessionId: string, chatId: string): Promise<void>
  /** Resolves with an error message if the name was rejected. */
  renameGhost(sessionId: string, name: string): Promise<{ ok: true } | { ok: false; error: string }>
  /** Moves a helper to another color, keeping its name and outfit. Resolves with an error if another helper has that color. */
  setGhostLook(sessionId: string, look: LookId): Promise<{ ok: true } | { ok: false; error: string }>
  setGhostHidden(sessionId: string, hidden: boolean): Promise<void>
  /** Remove every mark Klip drew, or just one. */
  clearDoodles(): Promise<void>
  removeMark(markId: string): Promise<void>
  /** Ask Klip for the next step of the route it marked. */
  markNext(): Promise<void>
  setDoodleCalls(on: boolean): Promise<void>
  setAllHidden(hidden: boolean): Promise<void>
  /** The screen edge resting agents tuck into. */
  setPeekEdge(edge: PeekEdge): Promise<void>
  /** Remember (or forget) that the Remote control notice need not be shown again. Informational only; it gates nothing. */
  setRemoteNoticeSeen(seen: boolean): Promise<void>
  /** Ask Ollama what is installed (on this Mac only). */
  refreshLocalModels(): Promise<void>
  /** Which kind of work runs where. The caller shows the warning before sending a private kind to the AI app. */
  setLocalRoute(kind: PrivacyKind, choice: RouteChoice): Promise<void>
  /** The local model Klip uses; null lets Klip pick. */
  setLocalModel(name: string | null): Promise<void>
  /** Download a model from Ollama's library, then make it ready. Only the user's Download click gets here. */
  installLocalModel(name: string): Promise<{ ok: true } | { ok: false; error: string }>
  cancelLocalInstall(): Promise<void>
  /** Make Klip's copy of an installed model with a bigger memory window. */
  prepareLocalModel(name: string): Promise<{ ok: true } | { ok: false; error: string }>
  /** Open Ollama's download page, or the Ollama app. */
  openOllama(what: 'download' | 'app'): Promise<void>
  /** Microphone dictation, transcribed on this Mac. Events arrive through onDictation. */
  startDictation(options?: { silence?: boolean }): Promise<void>
  stopDictation(): Promise<void>
  cancelDictation(): Promise<void>
  onDictation(listener: (event: DictationEvent) => void): () => void
  /** Settings → Voice; checked with parseVoiceSettings in main. */
  setVoice(patch: Partial<VoiceSettings>): Promise<void>
  /** Say a sample line in the chosen voice. */
  testVoice(): Promise<void>
  /** Stop talking and listening now (the pill's Stop, Esc). */
  hushVoice(): Promise<void>
  /**
   * Routine files (docs/16-routine-files.md). Each is checked again in main; the renderer only names a file.
   * `approveRoutineFile` approves the text the user is looking at, and only if the file on disk still matches it.
   * `enable` true or false also switches it on or off; null keeps it as it was.
   */
  approveRoutineFile(id: string, seenText: string, enable: boolean | null): Promise<{ ok: true } | { ok: false; error: string }>
  setRoutineFileEnabled(id: string, on: boolean): Promise<{ ok: true } | { ok: false; error: string }>
  newRoutineFile(kind: 'daily' | 'weekly'): Promise<{ ok: true } | { ok: false; error: string }>
  /** The text of a routine file, for the editor. */
  readRoutineFile(id: string): Promise<{ ok: true; text: string } | { ok: false; error: string }>
  /**
   * Save the editor's text. `id` null makes a new file named after the routine. `then`: just save, save and turn on
   * (the user is looking at this exact text), or save and run it once without changing whether it is on.
   */
  saveRoutineFile(id: string | null, text: string, then: 'save' | 'turn_on' | 'test'): Promise<{ ok: true; id: string } | { ok: false; error: string }>
  reloadRoutineFiles(): Promise<void>
  openRoutinesFolder(): Promise<void>
  openRoutineFile(id: string): Promise<void>
  /** Move a routine's file to the Trash and forget its approval. The caller asks the user first. */
  deleteRoutineFile(id: string): Promise<{ ok: true } | { ok: false; error: string }>
  revealRoutineFile(id: string): Promise<void>
  runRoutineFile(id: string, answers: string): Promise<{ ok: true } | { ok: false; error: string }>
  /**
   * Actions (docs/17-actions.md). Each is checked again in main; the renderer only names a file and passes what
   * the user typed. Saving from Klip's editor approves the saved text; `approveActionFile` approves the text the
   * user is looking at, and only if the file on disk still matches it. A run goes to `agentId` if given (one of
   * `actions.agents`), else to the selected agent.
   */
  reloadActionFiles(): Promise<void>
  readActionFile(id: string): Promise<{ ok: true; text: string } | { ok: false; error: string }>
  saveActionFile(id: string | null, text: string): Promise<{ ok: true; id: string } | { ok: false; error: string }>
  approveActionFile(id: string, seenText: string): Promise<{ ok: true } | { ok: false; error: string }>
  /** Move an action's file to the Trash and forget its approval. The caller asks the user first. */
  deleteActionFile(id: string): Promise<{ ok: true } | { ok: false; error: string }>
  runActionFile(id: string, answers: Record<string, string>, agentId?: string): Promise<{ ok: true } | { ok: false; error: string }>
  openActionsFolder(): Promise<void>
  /**
   * Schedule it (D68): copy an action file into the routines folder with `schedule` (`weekdays 09:00`, `on-wake`, …).
   * The copy starts as a new routine file to review; the action stays. Returns the new file's id.
   */
  scheduleActionFile(id: string, schedule: string): Promise<{ ok: true; id: string } | { ok: false; error: string }>
  /**
   * Habit memory (D68, docs/20-habit-memory.md). Panel only; each is checked again in main and none
   * is reachable from the bridge or an agent CLI. `setHabitsOn(true)` means the user accepted the pact
   * shown from `habitsState().pact`; `setHabitsOn(false)` is refused with `confirm: true` until it is
   * called again with `confirmed` true, and then deletes the log, habits.md and the tombstones.
   */
  habitsState(): Promise<HabitsState>
  setHabitsOn(on: boolean, confirmed?: boolean): Promise<{ ok: true; state: HabitsState } | { ok: false; error: string; confirm?: true }>
  /** Deletes the log, habits.md and the tombstones at once. Habit memory stays on. */
  forgetEverything(): Promise<{ ok: true; state: HabitsState }>
  forgetTheForgotten(): Promise<{ ok: true } | { ok: false; error: string; line: number | null }>
  readHabits(): Promise<{ ok: true; text: string; path: string } | { ok: false; error: string; line: number | null }>
  /** Save the editor's habits.md. Returns the file as Klip wrote it back (its own sections regenerated). */
  saveHabits(text: string): Promise<{ ok: true; text: string } | { ok: false; error: string; line: number | null }>
  openHabitsFolder(): Promise<void>
  /** Answer the habit offer in `nudgeId` (the bubble's `NudgeView.id`). The bubble's own buttons use chooseNudge/dismissNudge. */
  answerOffer(nudgeId: string, answer: HabitAnswer): Promise<{ ok: true } | { ok: false; error: string }>
  /** "Write it for me" in the editor Make a Routine opened: one agent task that drafts the file. Needs this tap. */
  writeRoutineForMe(offerId: string): Promise<{ ok: true } | { ok: false; error: string }>
  /** "Last run Mon 9:04 from the quick bar, in Gmail." for a Routine id, or `file-<id>` for a Scheduled file. Null with no run logged. */
  routineLastRun(routineId: string): Promise<string | null>
  /** Make a Routine was tapped: open the Routine editor with this text. Nothing is saved until Save. */
  onHabitDraft(listener: (draft: HabitDraft) => void): () => void
  /**
   * Connections (D65): the user's own MCP servers. Renderer IPC only, each checked again in main;
   * nothing on the bridge reaches these, so an agent can't add, turn on or approve a server.
   * `env` values of null keep the value already saved for that name.
   */
  addMcpServer(input: { name: string; command: string; args: string[]; env: Record<string, string | null> }): Promise<{ ok: true } | { ok: false; error: string }>
  updateMcpServer(id: string, input: { name: string; command: string; args: string[]; env: Record<string, string | null> }): Promise<{ ok: true } | { ok: false; error: string }>
  removeMcpServer(id: string): Promise<{ ok: true } | { ok: false; error: string }>
  setMcpServerEnabled(id: string, on: boolean): Promise<{ ok: true } | { ok: false; error: string }>
  setMcpServerRule(id: string, rule: 'ask' | 'read' | 'off'): Promise<{ ok: true } | { ok: false; error: string }>
  /** null: the tool follows the server's rule again. */
  setMcpToolRule(id: string, tool: string, rule: 'ask' | 'allow' | 'off' | null): Promise<{ ok: true } | { ok: false; error: string }>
  /** Start the server once to read its tool list. */
  listMcpTools(id: string): Promise<{ ok: true } | { ok: false; error: string }>
  /** Read the agent CLIs' own MCP config files (never written) for servers to add. */
  scanMcpImports(): Promise<void>
  addMcpImport(id: string): Promise<{ ok: true } | { ok: false; error: string }>
  dismissMcpImports(): Promise<void>
  /** Read one of an agent's replies aloud, or stop if that one is being read. Works with voice off. */
  readAloud(sessionId: string, messageId: string): Promise<void>
  // Quick bar only
  hideQuickBar(): void
  resizeQuickBar(height: number): void
  openPanel(sessionId: string): Promise<void>
  /** Fires each time the quick bar opens; `listen` is true when opened by the dictation shortcut. */
  /** `fresh`: opened by a shortcut, so the first message starts a new chat (quick-bar-fresh-chat). */
  onQuickBarShown(listener: (info: { listen: boolean; fresh?: boolean }) => void): () => void
  // Overlay only
  openGhost(sessionId: string): Promise<void>
  setOverlayInteractive(interactive: boolean): void
  /** A ghost was dropped here: they all dock in the nearer bottom corner of this display. */
  dockGhosts(x: number, y: number): void
}
