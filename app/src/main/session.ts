/** One ghost: its identity, its agent CLI conversation, and the task it is running. */

import type { CostumeId, HairId } from '@shared/achievements'
import type { PlanView } from '@shared/plan'
import { INITIAL_GHOST, reduceGhost, type GhostEvent, type GhostState } from '@shared/ghost-state'
import type { LookId } from '@shared/ghosts'
import type { ActivityItem, BackendId, ChatMessage, Point, SessionView } from '@shared/ipc'
import { parsePersonality, type Personality } from '@shared/traits'
import { Approvals } from './approvals'
import { Questions } from './questions'
import type { IdleWatch } from './idle'
import { ClaudeBackend } from './backends/claude'
import { CodexBackend } from './backends/codex'
import { KiroBackend } from './backends/kiro'
import type { Backend } from './backends/types'
import type { ChatRecord } from './store'
import { parseModelChoice, type ModelChoice } from '@shared/models'
import { LISTED_CHATS } from '@shared/chats'
import { effectiveMode, isHelperAsk, type ApprovalMode, type HelperAsk } from '@shared/policy'
import { parseRole, template, type TemplateId } from '@shared/templates'

export interface Task {
  id: string
  startedAt: number
  actions: number
  consecutiveErrors: number
  clicks: number
  apps: Set<string>
  declined: number
  /** Requests Klip decided during this task. */
  requests: Map<string, ActivityItem>
  /** Esc presses the ghost itself sends must not count as the user's kill switch. */
  ownEscapeUntil: number
  /** Esc could be registered as the kill switch for this task; if not, it asks before every step. */
  escapeOk: boolean
  /** The chat already said Esc is unavailable. */
  escapeNoticed?: boolean
  /** Send-like steps this task has done (the per-task limit). */
  sends: number
  /** Scrolls allowed so far, for the look-only scroll cap. */
  scrolls?: number
  /** Notes saved in this task, and whether the user approved the first (later ones then just save). */
  notesSaved?: number
  notesApproved?: boolean
  /** Looks Klip allowed with an image whose copy hasn't arrived yet (sent-image-preview). */
  imageLooks?: Set<string>
  /** This task runs on a model on this Mac (D71): nothing in it leaves, so no image approval is needed. */
  local?: boolean
  /** The local model the task runs on, so it can be taken out of memory when the task ends. */
  localModel?: string
  /** The user agreed to an image of the screen for this task (they asked for a look, or approved the first one). */
  screenshotsOk?: boolean
  aborted: boolean
  /** The user started this task in crew mode, so this ghost may hand out jobs. */
  crew: boolean
  /** Glance: the task may only look at the screen. */
  glance: boolean
  /** Screen access was missing when this task started, so the agent was told to offer the permission; the offer button is extracted at task end whether or not the helper is look-only (failure-explanations 4.1). */
  screenMissing?: boolean
  /** This task is the one-shot re-run after a stale CLI session, so a second stale failure is not retried again (audit #2 B4). */
  staleRetried?: boolean
  /** The screen-context rule fired for this task: how it should answer, and whether the screen text was prefetched (screen-context-rule Layer 2). Display/metrics only. */
  screenFirst?: { intent: 'explain' | 'show' | 'reply' | 'act'; prefetched: boolean }
  /** Klip made this a glance from the wording; the user didn't pick it, so an image still asks first (D70). */
  autoGlance?: boolean
  /** A tapped glance's original question, so "take over" can re-ask it on the record with acting on. In memory only. */
  glanceQuestion?: string
  /** Break this down: may scroll to see more, within a look-only helper's limits. Everything else follows the helper's own settings. */
  breakdown?: boolean
  /** Jobs this task handed out. */
  delegated: number
  /** What the user asked for, as shown in the chat (for the action log). */
  title: string
  /** Asks the user allowed for this task (D81): key to chip text. In memory only; gone with the task. */
  allowed: Map<string, string>
  /** Steps the user approved, and whether the helper typed (for milestones). */
  approved: number
  typed: boolean
  /** Set when this task is a crew job for another ghost. */
  jobId: string | null
  /** The chat already says why input was blocked; once per task is enough. */
  toldLookOnly?: boolean
  /** A tapped proactive choice: runs in an off-the-record chat and is saved nowhere. */
  offRecord?: boolean
  /** Notices a CLI that has gone quiet (it never ends the turn). */
  idle?: IdleWatch
  /** The agent's own plan for this task, shown as a checklist. Display only. */
  plan?: PlanView | null
}

/** What is persisted about a ghost between launches. */
export interface SessionRecord {
  id: string
  name: string
  look: LookId
  costume: CostumeId | null
  hair?: HairId | null
  personality?: Personality
  /** Where it rested before ghosts docked in a corner; only read once, to pick the corner. */
  home?: Point
  createdAt: number
  hidden?: boolean
  /** This ghost's own agent CLI; unset follows the default in Settings. */
  backend?: BackendId | null
  /** The chat the panel shows for this ghost. */
  chatId?: string
  /** The model picked for this ghost; applies only while it runs on that agent CLI. */
  model?: ModelChoice | null
  /** The helper template it started from. */
  template?: TemplateId | null
  /** What the helper does, in the user's words; added to each prompt. */
  role?: string
  /** Its own approval setting; unset follows Settings. Never Run free. */
  ask?: HelperAsk | null
  /** Only looks at the screen (enforced by the policy engine). */
  lookOnly?: boolean
  /** Klip, the first agent: can't be renamed or closed, and "Hey Klip" goes to it. */
  primary?: boolean
  /** Runs every task on a model on this Mac (Ollama), through a CLI that can point at one. */
  local?: boolean
}

export function makeBackend(id: BackendId): Backend {
  return id === 'codex' ? new CodexBackend() : id === 'claude' ? new ClaudeBackend() : new KiroBackend()
}

export class Session {
  ghost: GhostState = INITIAL_GHOST
  messages: ChatMessage[] = []
  task: Task | null = null
  /** What the user last sent, for Try again after a crash. Text and mode only; files are not kept. Memory only. */
  lastSend: { text: string; options: { crew: boolean; glance: boolean; study?: number; breakdown?: boolean }; hadFiles: boolean } | null = null
  unread = false
  /** Messages sent while a task runs, started in order once it ends. Esc drops them. */
  queued: { text: string; options: unknown }[] = []
  /** Set after a rename, so the next prompt tells the agent its new name. */
  renamedFrom: string | null = null
  backend: Backend | null = null
  backendId: BackendId | null = null
  /** This ghost's chats, newest first. Never empty once loaded. */
  chats: ChatRecord[] = []
  chatId = ''
  /** The chat whose context the backend instance holds; null means it holds none yet. */
  backendChat: string | null = null
  settleTimer: NodeJS.Timeout | null = null
  /** The user clicked it: wake it, so the sleep timer starts over. */
  touch(): void {
    if (this.ghost.status === 'idle') this.idleSince = Date.now()
  }

  /** When the ghost last became idle; a fresh launch counts as becoming idle. */
  idleSince: number | null = Date.now()
  readonly approvals: Approvals
  /** A follow-up question waiting for the user (D82). */
  readonly questions: Questions

  constructor(
    public record: SessionRecord,
    onChange: () => void,
  ) {
    this.approvals = new Approvals(onChange)
    this.questions = new Questions(onChange)
  }

  get id(): string {
    return this.record.id
  }

  get name(): string {
    return this.record.name
  }

  /** The backend for this conversation; a new one if the user switched agent CLIs. */
  backendFor(id: BackendId): Backend {
    if (!this.backend || this.backendId !== id) {
      this.backend?.dispose()
      this.backend = makeBackend(id)
      this.backendId = id
      this.backendChat = null
    }
    return this.backend
  }

  reduce(event: GhostEvent): void {
    const was = this.ghost.status
    this.ghost = reduceGhost(this.ghost, event)
    if (this.ghost.status !== 'idle') this.idleSince = null
    else if (was !== 'idle' || this.idleSince === null) this.idleSince = Date.now()
  }

  /** The mode this helper's actions are judged under. */
  mode(global: ApprovalMode): ApprovalMode {
    return effectiveMode(isHelperAsk(this.record.ask) ? this.record.ask : null, global)
  }

  view(global: ApprovalMode, hasDesktop: boolean, home: Point, crewRole: SessionView['crewRole'] = null, crewLead: string | null = null): SessionView {
    return {
      id: this.id,
      name: this.record.name,
      look: this.record.look,
      costume: this.record.costume,
      hair: this.record.hair ?? null,
      personality: parsePersonality(this.record.personality),
      backend: this.record.backend ?? null,
      model: parseModelChoice(this.record.model),
      template: template(this.record.template)?.id ?? null,
      role: parseRole(this.record.role),
      ask: isHelperAsk(this.record.ask) ? this.record.ask : null,
      mode: this.mode(global),
      lookOnly: this.record.lookOnly === true,
      primary: this.record.primary === true,
      local: this.record.local === true,
      idleSince: this.ghost.status === 'idle' ? this.idleSince : null,
      ghost: this.ghost,
      messages: this.messages,
      chatId: this.chatId,
      chats: this.chats.slice(0, LISTED_CHATS).map((c) => ({ id: c.id, title: c.title, updatedAt: c.updatedAt })),
      approval: this.approvals.current,
      question: this.questions.current,
      taskRunning: this.task !== null,
      hasDesktop,
      unread: this.unread,
      queued: this.queued.map((q) => q.text),
      steps: [],
      stepsMore: false,
      plan: null,
      home,
      hidden: this.record.hidden === true,
      crewRole,
      crewLead,
      taskAllowed: [],
    }
  }

  dispose(): void {
    if (this.settleTimer) clearTimeout(this.settleTimer)
    this.approvals.cancelAll()
    this.questions.cancel(true)
    this.backend?.dispose()
  }
}
