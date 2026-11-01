/** Types shared by main, preload and renderers. No runtime imports. */

import type { CostumeId, HairId, ItemId } from './achievements'
import type { GhostState } from './ghost-state'
import type { LookId } from './ghosts'
import type { ApprovalMode } from './policy'
import type { Action } from './protocol'
import type { Personality } from './traits'

export type BackendId = 'kiro' | 'claude' | 'codex'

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
  disclosureAccepted: boolean
}

export type ChatRole = 'user' | 'ghost' | 'system'

export interface ChatMessage {
  id: string
  role: ChatRole
  text: string
  at: number
  /** True while the ghost's reply is still streaming in. */
  streaming?: boolean
}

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
}

export interface ApprovalRequest {
  id: string
  action: Action
  reason: string
  expiresAt: number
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
  /** The ghost's own agent CLI, or null for the default (setup.selected). */
  backend: BackendId | null
  ghost: GhostState
  messages: ChatMessage[]
  /** The chat shown, and this ghost's chats newest first. */
  chatId: string
  chats: ChatSummary[]
  approval: ApprovalRequest | null
  taskRunning: boolean
  /** This ghost holds the desktop (screen, mouse and keyboard). */
  hasDesktop: boolean
  /** Replies or results the user has not seen in the panel yet. */
  unread: boolean
  /** Where the ghost rests, in overlay coordinates. */
  home: Point
  /** The user hid this ghost from the desktop. It still shows while using the mouse or asking. */
  hidden: boolean
  /** In a crew task: leading it, or helping another ghost (named in crewLead). */
  crewRole: 'lead' | 'helper' | null
  crewLead: string | null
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
}

export interface WardrobeState {
  /** Costumes and hairstyles bought (or unlocked before tokens were the currency). */
  owned: ItemId[]
  /** Tokens ghosts have used, as reported by the agent CLIs, and tokens spent here. */
  earned: number
  spent: number
  balance: number
  /** Tokens added by the most recent turn, for a moment of "+12.5k" in the wardrobe. */
  lastEarned: number
}

export interface AppSnapshot {
  sessions: SessionView[]
  /** The ghost the panel is showing. */
  selectedId: string | null
  /** The ghost holding the desktop, if any. */
  desktopHolderId: string | null
  setup: Setup
  activity: ActivityItem[]
  wardrobe: WardrobeState
  approvalMode: ApprovalMode
  maxGhosts: number
  /** Every ghost hidden from the desktop at once. */
  allHidden: boolean
  crew: CrewJobView[]
  /** The global shortcuts that work, as Electron accelerators (null if taken by another app). */
  shortcuts: { quickBar: string | null; dictate: string | null; panel: string | null; hideAll: string | null }
  labs: Labs
}

/** API the preload exposes to renderers as window.kirogo. */
export interface KiroGoApi {
  getSnapshot(): Promise<AppSnapshot>
  onSnapshot(listener: (snapshot: AppSnapshot) => void): () => void
  createGhost(): Promise<void>
  closeGhost(sessionId: string): Promise<void>
  selectGhost(sessionId: string): Promise<void>
  sendPrompt(sessionId: string, text: string, options?: PromptOptions): Promise<void>
  stop(sessionId: string): Promise<void>
  resolveApproval(approvalId: string, approved: boolean): Promise<void>
  selectBackend(id: BackendId): Promise<void>
  recheckSetup(): Promise<void>
  openPermissionSettings(kind: keyof Permissions): Promise<void>
  acceptDisclosure(): Promise<void>
  setApprovalMode(mode: ApprovalMode): Promise<void>
  equipCostume(sessionId: string, id: CostumeId | null): Promise<void>
  equipHair(sessionId: string, id: HairId | null): Promise<void>
  /** Resolves with an error message if the item can't be bought. */
  buyItem(id: ItemId): Promise<{ ok: true } | { ok: false; error: string }>
  setPersonality(sessionId: string, personality: Personality): Promise<void>
  setGhostBackend(sessionId: string, id: BackendId | null): Promise<void>
  clearHistory(sessionId: string): Promise<void>
  /** Resolves with an error message if the name was rejected. */
  /** The panel was opened for typing: show `view` and put the cursor in the message box. */
  onPanelShown(listener: (e: { view: 'chat' | 'settings' }) => void): () => void
  /** Put the panel away (Esc in the chat). */
  hidePanel(): Promise<void>
  /** Turn an experimental feature on or off (Settings, Labs). */
  setLab(id: LabId, on: boolean): Promise<void>
  /** Start a fresh chat with this ghost. Its other chats keep their history and context. */
  newChat(sessionId: string): Promise<void>
  openChat(sessionId: string, chatId: string): Promise<void>
  deleteChat(sessionId: string, chatId: string): Promise<void>
  renameGhost(sessionId: string, name: string): Promise<{ ok: true } | { ok: false; error: string }>
  setGhostHidden(sessionId: string, hidden: boolean): Promise<void>
  setAllHidden(hidden: boolean): Promise<void>
  /** Microphone dictation, transcribed on this Mac. Events arrive through onDictation. */
  startDictation(): Promise<void>
  stopDictation(): Promise<void>
  cancelDictation(): Promise<void>
  onDictation(listener: (event: DictationEvent) => void): () => void
  // Quick bar only
  hideQuickBar(): void
  resizeQuickBar(height: number): void
  openPanel(sessionId: string): Promise<void>
  /** Fires each time the quick bar opens; `listen` is true when opened by the dictation shortcut. */
  onQuickBarShown(listener: (info: { listen: boolean }) => void): () => void
  // Overlay only
  openGhost(sessionId: string): Promise<void>
  setOverlayInteractive(interactive: boolean): void
  moveGhostHome(sessionId: string, x: number, y: number): void
}
