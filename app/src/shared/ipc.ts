/** Types shared by main, preload and renderers. No runtime imports. */

import type { CostumeId } from './achievements'
import type { GhostState } from './ghost-state'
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

export interface WardrobeState {
  unlocked: CostumeId[]
  equipped: CostumeId | null
  /** Costume unlocked most recently and not yet seen in the wardrobe. */
  fresh: CostumeId | null
}

export interface AppSnapshot {
  ghost: GhostState
  setup: Setup
  messages: ChatMessage[]
  activity: ActivityItem[]
  approval: ApprovalRequest | null
  wardrobe: WardrobeState
  taskRunning: boolean
  /** Where the ghost rests, in overlay coordinates. */
  ghostHome: { x: number; y: number }
}

/** API the preload exposes to renderers as window.kirogo. */
export interface KiroGoApi {
  getSnapshot(): Promise<AppSnapshot>
  onSnapshot(listener: (snapshot: AppSnapshot) => void): () => void
  sendPrompt(text: string): Promise<void>
  stop(): Promise<void>
  resolveApproval(id: string, approved: boolean): Promise<void>
  selectBackend(id: BackendId): Promise<void>
  recheckSetup(): Promise<void>
  openPermissionSettings(kind: keyof Permissions): Promise<void>
  acceptDisclosure(): Promise<void>
  equipCostume(id: CostumeId | null): Promise<void>
  clearHistory(): Promise<void>
  // Overlay only
  togglePanel(): Promise<void>
  setOverlayInteractive(interactive: boolean): void
  moveGhostHome(x: number, y: number): void
}
