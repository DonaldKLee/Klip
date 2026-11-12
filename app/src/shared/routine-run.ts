/**
 * A routine's run is its own incognito chat (docs/16-routine-files.md): started fresh each time, so
 * nothing from an earlier run is in it or in what the agent is told, and shown on its own screen
 * instead of inside the agent's ordinary chat. The first message of that chat says which routine
 * it is, in a fixed form, so the screen can tell. Pure.
 */

import type { ChatMessage } from './ipc'

export const ROUTINE_RUN_PREFIX = 'Routine: '

/** The line that opens a run's chat. */
export function routineRunLabel(name: string): string {
  return `${ROUTINE_RUN_PREFIX}${name}`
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
