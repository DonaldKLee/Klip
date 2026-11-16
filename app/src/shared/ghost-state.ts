/**
 * The ghost's visual state, derived only from real runtime events.
 * Tenet 1: the ghost never looks busy unless the agent is actually doing something.
 */

import type { Point } from './protocol'
import { regionCenter, type ScanState } from './scan'

export type GhostStatus =
  | 'offline' // no agent CLI available
  | 'idle'
  | 'thinking' // a task is running, the model is working, no action in flight
  | 'observing' // looking at the screen
  | 'moving' // gliding to a target
  | 'acting' // possessing the cursor or keyboard
  | 'asking' // waiting for the user's approval
  | 'done'
  | 'error'
  | 'aborted'

export const WORKING: ReadonlySet<GhostStatus> = new Set(['thinking', 'observing', 'moving', 'acting', 'asking'])

export interface GhostState {
  status: GhostStatus
  taskActive: boolean
  /** Request id of the action in flight, if any. */
  actionId: string | null
  /** Where the ghost should fly to (screen points), while moving or acting. */
  target: Point | null
  /**
   * Where the ghost last worked, kept through the pauses between actions and until the
   * result line has been read (`settle`). A working ghost stays with its work instead of
   * flying home between steps; null means it rests at its dock.
   */
  perch: Point | null
  /** How long the glide takes, so the ghost arrives with the cursor. */
  glideMs: number | null
  /** Kind of the action in flight (click, type, keys...), for its animation. */
  actionKind: string | null
  /** Short public detail for the animation, such as "⌘A". Never typed text. */
  actionDetail: string | null
  /** The window being read, while a read is in flight (D60). Geometry and a page label only. */
  scan: ScanState | null
  /** One line for the panel and for screen readers. */
  message: string
}

export type GhostEvent =
  | { type: 'backend.ready' }
  | { type: 'backend.offline'; message: string }
  | { type: 'task.started' }
  | { type: 'task.ended'; outcome: 'ok' | 'error' | 'cancelled'; message?: string }
  | { type: 'action.requested'; id: string; kind: string; detail?: string | null }
  | { type: 'action.decided'; id: string; decision: 'allow' | 'ask' | 'deny' }
  | { type: 'action.progress'; id: string; phase: 'moving' | 'acting' | 'scanning'; to: Point | null; durationMs: number | null; elapsedMs?: number; scan?: ScanState }
  | { type: 'action.finished'; id: string; ok: boolean }
  | { type: 'approval.resolved'; id: string; approved: boolean }
  /** A follow-up question (D82) is on screen, and then answered or left for later. */
  | { type: 'question.asked' }
  | { type: 'question.closed'; answered: boolean }
  | { type: 'aborted'; reason: string }
  | { type: 'settle' }

export const INITIAL_GHOST: GhostState = {
  status: 'offline',
  taskActive: false,
  actionId: null,
  target: null,
  perch: null,
  glideMs: null,
  actionKind: null,
  actionDetail: null,
  scan: null,
  message: 'Looking for an agent CLI…',
}

const KIND_MESSAGES: Record<string, string> = {
  observe: 'Looking at your screen',
  read_page: 'Reading the page',
  read_document: 'Reading the document',
  watch: 'Getting ready to watch',
  point: 'Pointing',
  click: 'Getting ready to click',
  type: 'Getting ready to type',
  keys: 'Getting ready to press keys',
  scroll: 'Scrolling',
  drag: 'Getting ready to drag',
  open_app: 'Opening an app',
  quit_app: 'Quitting an app',
  wait: 'Waiting for the screen to settle',
}

const ACTING_MESSAGES: Record<string, string> = {
  click: 'Clicking',
  type: 'Typing',
  keys: 'Pressing keys',
  scroll: 'Scrolling',
  drag: 'Dragging',
}

const cleared = { actionId: null, target: null, actionKind: null, actionDetail: null, scan: null } as const

const ABORT_MESSAGES: Record<string, string> = {
  user_key: 'You pressed Esc, so the ghost let go.',
  user_mouse: 'You moved the mouse, so the ghost let go.',
  stop_button: 'Stopped.',
  quit: 'Stopped.',
}

function idleState(message = 'Ready. Click the ghost to give it a task.'): GhostState {
  return { status: 'idle', taskActive: false, actionId: null, target: null, perch: null, glideMs: null, actionKind: null, actionDetail: null, scan: null, message }
}

/** A finished task: the ghost stays where it worked while its result line shows. */
function finished(state: GhostState, status: 'done' | 'error' | 'aborted', message: string): GhostState {
  return { ...idleState(message), status, perch: state.perch }
}

function working(state: GhostState, patch: Partial<GhostState>): GhostState {
  return { ...state, glideMs: null, ...patch, taskActive: true }
}

export function reduceGhost(state: GhostState, event: GhostEvent): GhostState {
  switch (event.type) {
    case 'backend.ready':
      return state.status === 'offline' ? idleState() : state
    case 'backend.offline':
      return { ...INITIAL_GHOST, message: event.message }
    case 'task.started':
      if (state.status === 'offline') return state
      return { status: 'thinking', taskActive: true, actionId: null, target: null, perch: null, glideMs: null, actionKind: null, actionDetail: null, scan: null, message: 'Thinking' }
    case 'task.ended':
      if (!state.taskActive) return state
      if (event.outcome === 'ok') return finished(state, 'done', event.message ?? 'Done.')
      if (event.outcome === 'cancelled') return finished(state, 'aborted', event.message ?? 'Stopped.')
      return finished(state, 'error', event.message ?? 'Something went wrong.')
    case 'aborted':
      return { ...idleState(ABORT_MESSAGES[event.reason] ?? 'Stopped.'), status: 'aborted' }
    case 'settle':
      return state.status === 'done' || state.status === 'error' || state.status === 'aborted' ? idleState() : state
    default:
      break
  }

  // Everything below describes work. Without an active task it is ignored, which is
  // what keeps a stray or replayed event from making an idle ghost look busy.
  if (!state.taskActive) return state

  switch (event.type) {
    case 'action.requested':
      return working(state, {
        status: event.kind === 'observe' || event.kind === 'read_page' || event.kind === 'read_document' || event.kind === 'watch' ? 'observing' : 'thinking',
        actionId: event.id,
        target: null,
        actionKind: event.kind,
        actionDetail: event.detail ?? null,
        scan: null,
        message: event.kind === 'point' && event.detail ? event.detail : (KIND_MESSAGES[event.kind] ?? 'Working'),
      })
    case 'action.decided':
      if (event.id !== state.actionId) return state
      if (event.decision === 'ask') return working(state, { status: 'asking', message: 'Waiting for your approval' })
      if (event.decision === 'deny') return working(state, { status: 'thinking', ...cleared, message: 'That action isn’t allowed. Rethinking.' })
      return state
    case 'approval.resolved':
      if (event.id !== state.actionId) return state
      return event.approved
        ? working(state, { status: 'thinking', message: 'Approved' })
        : working(state, { status: 'thinking', ...cleared, message: 'You declined. Rethinking.' })
    case 'question.asked':
      return working(state, { status: 'asking', ...cleared, message: 'Waiting for your answer' })
    case 'question.closed':
      if (state.status !== 'asking' || state.actionId !== null) return state
      return working(state, { status: 'thinking', message: event.answered ? 'Got your answer' : 'Thinking' })
    case 'action.progress':
      if (event.id !== state.actionId) return state
      // A read in flight: the ghost sweeps the window being read. It keeps no cursor, so it never counts as possession.
      if (event.phase === 'scanning') {
        if (!event.scan) return state
        const base = KIND_MESSAGES[state.actionKind ?? ''] ?? 'Reading'
        return working(state, { status: 'observing', target: null, scan: event.scan, perch: regionCenter(event.scan.region), message: event.scan.label ? `${base} · ${event.scan.label}` : base })
      }
      // A watch only looks: no mouse, no keyboard. Its clock comes from the frames ghost-hands has really taken.
      if (state.actionKind === 'watch') return working(state, { status: 'observing', message: event.elapsedMs === undefined ? 'Watching' : `Watching · ${formatClock(event.elapsedMs)}` })
      return event.phase === 'moving'
        ? working(state, { status: 'moving', scan: null, target: event.to, perch: event.to ?? state.perch, glideMs: event.durationMs, message: 'Moving to the target' })
        : working(state, { status: 'acting', target: event.to ?? state.target, perch: event.to ?? state.target ?? state.perch, glideMs: event.durationMs, message: ACTING_MESSAGES[state.actionKind ?? ''] ?? 'Using your mouse and keyboard' })
    case 'action.finished':
      if (event.id !== state.actionId) return state
      return working(state, { status: 'thinking', ...cleared, message: event.ok ? 'Thinking' : 'That didn’t work. Rethinking.' })
    default:
      return state
  }
}

/** 42000 -> "0:42", 61000 -> "1:01". */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

/** True while the ghost holds the real cursor or keyboard. */
export function isPossessing(state: GhostState): boolean {
  return state.status === 'moving' || state.status === 'acting'
}

/** What the name tag says while a helper holds the mouse or keyboard ("Typing", "Clicking"…); null otherwise. */
export function actingWord(state: Pick<GhostState, 'status' | 'actionKind'>): string | null {
  if (state.status !== 'acting' || !state.actionKind) return null
  return ACTING_MESSAGES[state.actionKind] ?? null
}

export type KlipEyes = 'open' | 'wide' | 'happy' | 'asleep' | 'dizzy'

/** Klip's eyes for each state: happy when done, wide when it needs you, crossed out after a problem. */
export function eyesFor(status: GhostStatus): KlipEyes {
  switch (status) {
    case 'done':
      return 'happy'
    case 'asking':
      return 'wide'
    case 'error':
      return 'dizzy'
    case 'offline':
      return 'asleep'
    default:
      return 'open'
  }
}
