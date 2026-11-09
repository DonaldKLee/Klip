/**
 * What each kind of window needs from the app snapshot (docs: .kiro/specs/snapshot-performance).
 * The panel needs all of it. An overlay draws ghosts and a bubble; the quick bar shows one
 * ghost's reply. Sending them a lot of chat history on every change is wasted work, most of it
 * on every display. A projection only removes data; it never changes what is left. Pure.
 */
import type { AppSnapshot, ChatMessage, SessionView } from './ipc'

export type WindowKind = 'overlay' | 'quickbar' | 'panel'

/** The overlay says what a ghost is saying from the messages since the user's last one. */
export const OVERLAY_MESSAGES = 6

/** Messages from the user's last message on (inclusive), at most `max` of them. */
export function recentMessages(messages: readonly ChatMessage[], max: number): ChatMessage[] {
  let from = messages.length
  for (let i = messages.length - 1; i >= 0; i--) {
    from = i
    if (messages[i]!.role === 'user') break
  }
  return messages.slice(Math.max(from, messages.length - max))
}

const noMessages = (s: SessionView): SessionView => (s.messages.length === 0 ? s : { ...s, messages: [] })

export function project(snap: AppSnapshot, kind: WindowKind): AppSnapshot {
  if (kind === 'panel') return snap
  if (kind === 'overlay') {
    return {
      ...snap,
      sessions: snap.sessions.map((s) => ({ ...s, messages: recentMessages(s.messages, OVERLAY_MESSAGES) })),
      crew: [],
      models: {},
      proactive: { ...snap.proactive, offRecord: {}, recipes: [], recent: [], learned: [], cards: [] },
    }
  }
  // The quick bar: the ghost it talks to, and any ghost that is working or asking, keep their messages.
  const keeps = (s: SessionView) => s.id === snap.selectedId || s.id === snap.desktopHolderId || s.taskRunning || s.approval !== null
  return {
    ...snap,
    sessions: snap.sessions.map((s) => (keeps(s) ? s : noMessages(s))),
    crew: [],
    models: {},
    proactive: { ...snap.proactive, offRecord: {}, recipes: [], recent: [], learned: [], cards: [] },
  }
}
