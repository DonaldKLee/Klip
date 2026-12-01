/**
 * A routine's run, and an action's run (docs/16-routine-files.md, docs/17-actions.md), is its own
 * incognito chat: started fresh each time, so nothing from an earlier run is in it or in what the
 * agent is told, and shown on its own screen instead of inside the agent's ordinary chat. The
 * first message of that chat says which routine or action it is, in a fixed form, so the screen
 * can tell. Pure.
 */

import type { ChatMessage } from './ipc'

export const ROUTINE_RUN_PREFIX = 'Routine: '
export const ACTION_RUN_PREFIX = 'Action: '
/** A tapped look-at-the-screen offer (a glance) also runs as its own fresh incognito screen (agent-finished-glance-is-fresh). */
export const GLANCE_RUN_PREFIX = 'About my screen: '

/** The line that opens a run's chat. */
export function routineRunLabel(name: string): string {
  return `${ROUTINE_RUN_PREFIX}${name}`
}

/** The line that opens an action's run. */
export function actionRunLabel(name: string): string {
  return `${ACTION_RUN_PREFIX}${name}`
}

export interface RoutineRun {
  /** The id of the opening message: changes with every run. */
  id: string
  title: string
  /** What the agent wrote, in order. */
  messages: ChatMessage[]
}

/** The run held in an off-the-record chat, or null if it is anything else (a tip's answer). */
export function routineRunOf(chat: readonly ChatMessage[] | undefined): RoutineRun | null {
  const first = chat?.[0]
  if (!first || first.role !== 'user' || !first.text.startsWith(ROUTINE_RUN_PREFIX)) return null
  return { id: first.id, title: first.text.slice(ROUTINE_RUN_PREFIX.length).trim() || 'Routine', messages: chat!.slice(1) }
}

export type RunKind = 'routine' | 'action' | 'glance'

/** A routine's, an action's or a tapped glance's run, or null for anything else. */
export function runOf(chat: readonly ChatMessage[] | undefined): (RoutineRun & { kind: RunKind }) | null {
  const routine = routineRunOf(chat)
  if (routine) return { ...routine, kind: 'routine' }
  const first = chat?.[0]
  if (!first || first.role !== 'user') return null
  if (first.text.startsWith(ACTION_RUN_PREFIX)) return { id: first.id, title: first.text.slice(ACTION_RUN_PREFIX.length).trim() || 'Action', messages: chat!.slice(1), kind: 'action' }
  if (first.text.startsWith(GLANCE_RUN_PREFIX)) return { id: first.id, title: first.text.slice(GLANCE_RUN_PREFIX.length).trim() || 'About my screen', messages: chat!.slice(1), kind: 'glance' }
  return null
}
