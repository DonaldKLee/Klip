/**
 * What each kind of window needs from the app snapshot (docs: .kiro/specs/snapshot-performance).
 * The panel needs all of it. An overlay draws ghosts and a bubble; the quick bar shows one
 * ghost's reply. Sending them a lot of chat history on every change is wasted work, most of it
 * on every display. A projection only removes data; it never changes what is left. Pure.
 */
import type { AppSnapshot, ChatMessage, SessionView } from './ipc'

export type WindowKind = 'overlay' | 'quickbar' | 'panel'

/**
 * The messages from the user's last one on (inclusive). An overlay says what a ghost is
 * saying from exactly these: the latest reply since the user last spoke, found by reading
 * back past notes and empty replies. Cutting this span any shorter could change what it
 * says, so it isn't cut.
 */
export function recentMessages(messages: readonly ChatMessage[]): ChatMessage[] {
  let from = 0
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i]!.role === 'user') {
      from = i
      break
    }
  }
  return messages.slice(from)
}

const noMessages = (s: SessionView): SessionView => (s.messages.length === 0 ? s : { ...s, messages: [] })

export function project(snap: AppSnapshot, kind: WindowKind): AppSnapshot {
  if (kind === 'panel') return snap
  if (kind === 'overlay') {
    return {
      ...snap,
      sessions: snap.sessions.map((s) => ({ ...s, messages: recentMessages(s.messages) })),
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
