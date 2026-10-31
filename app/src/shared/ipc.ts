/** Types shared by main, preload and renderers. No runtime imports. */

import type { CostumeId } from './achievements'
import type { GhostState } from './ghost-state'
import type { LookId } from './ghosts'
import type { ApprovalMode } from './policy'
import type { Action } from './protocol'

export type BackendId = 'kiro' | 'codex'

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

/** One ghost: an agent CLI conversation with its own name, look and state. */
export interface SessionView {
  id: string
  name: string
  look: LookId
  costume: CostumeId | null
  ghost: GhostState
  messages: ChatMessage[]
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
}

export interface WardrobeState {
  unlocked: CostumeId[]
  /** Costume unlocked most recently and not yet seen in the wardrobe. */
  fresh: CostumeId | null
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
}

/** API the preload exposes to renderers as window.kirogo. */
export interface KiroGoApi {
  getSnapshot(): Promise<AppSnapshot>
  onSnapshot(listener: (snapshot: AppSnapshot) => void): () => void
  createGhost(): Promise<void>
  closeGhost(sessionId: string): Promise<void>
  selectGhost(sessionId: string): Promise<void>
  sendPrompt(sessionId: string, text: string): Promise<void>
  stop(sessionId: string): Promise<void>
  resolveApproval(approvalId: string, approved: boolean): Promise<void>
  selectBackend(id: BackendId): Promise<void>
  recheckSetup(): Promise<void>
  openPermissionSettings(kind: keyof Permissions): Promise<void>
  acceptDisclosure(): Promise<void>
  setApprovalMode(mode: ApprovalMode): Promise<void>
  equipCostume(sessionId: string, id: CostumeId | null): Promise<void>
  clearHistory(sessionId: string): Promise<void>
  /** Resolves with an error message if the name was rejected. */
  renameGhost(sessionId: string, name: string): Promise<{ ok: true } | { ok: false; error: string }>
  setGhostHidden(sessionId: string, hidden: boolean): Promise<void>
  setAllHidden(hidden: boolean): Promise<void>
  // Overlay only
  openGhost(sessionId: string): Promise<void>
  setOverlayInteractive(interactive: boolean): void
  moveGhostHome(sessionId: string, x: number, y: number): void
}
