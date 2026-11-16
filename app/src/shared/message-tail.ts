/**
 * Sending the panel only what changed in a chat (spec 05, Requirement 4). While a reply streams,
 * only the last message changes, but the whole chat (up to 300 messages) used to be sent each
 * time. Main remembers what it last sent each agent and sends the messages from the first one
 * that differs; the panel puts them after the ones it already has. Anything that does not line
 * up (another chat, a reload, a gap) makes the panel ask for the whole snapshot again. Pure.
 */
import type { AppSnapshot, ChatMessage, SessionView } from './ipc'

/** Below this many unchanged messages a full send is cheap enough. */
export const TAIL_MIN_PREFIX = 20

/** What main last sent the panel per agent: the chat and its messages, by reference. */
export type SentChats = Map<string, { chatId: string; messages: readonly ChatMessage[] }>

/** What main last sent the panel for each other part of the snapshot, as JSON. */
export type SentParts = Map<string, string>

/** Parts of the snapshot worth leaving out when they did not change (each is often several KB). */
const PARTS: readonly (keyof AppSnapshot)[] = ['skills', 'proactive', 'models', 'usage', 'usageSpend', 'connections', 'local', 'wardrobe', 'setup', 'actions', 'voice', 'shortcuts', 'crew', 'displays', 'notify', 'login', 'labs', 'doodle']

/**
 * The panel payload with every part in PARTS that is unchanged since the last send left out, and
 * named in `unchanged`, so the panel keeps its own copy.
 */
export function withoutUnchanged(snap: AppSnapshot, sent: SentParts): AppSnapshot {
  const out: Record<string, unknown> = { ...snap }
  const unchanged: string[] = []
  for (const k of PARTS) {
    const json = JSON.stringify(snap[k] ?? null)
    if (sent.get(k) === json) {
      unchanged.push(k)
      delete out[k]
    } else sent.set(k, json)
  }
  return (unchanged.length ? { ...out, unchanged } : out) as unknown as AppSnapshot
}

/**
 * The panel payload with each long, mostly unchanged chat cut to its changed end. `sent` is
 * updated to what this payload stands for.
 */
export function withTails(snap: AppSnapshot, sent: SentChats): AppSnapshot {
  const sessions = snap.sessions.map((s): SessionView => {
    const before = sent.get(s.id)
    sent.set(s.id, { chatId: s.chatId, messages: s.messages })
    if (!before || before.chatId !== s.chatId) return s
    let same = 0
    const n = Math.min(before.messages.length, s.messages.length)
    while (same < n && before.messages[same] === s.messages[same]) same++
    // Messages were removed from the front (the 300 cap) or the chat shrank: send it whole.
    if (same < TAIL_MIN_PREFIX || s.messages.length < before.messages.length) return s
    return { ...s, messages: s.messages.slice(same), messagesFrom: same }
  })
  for (const id of [...sent.keys()]) if (!snap.sessions.some((s) => s.id === id)) sent.delete(id)
  return { ...snap, sessions }
}

/**
 * Put a payload's chat ends after the messages the panel already has. Null when a tail does
 * not fit what is held (the panel then asks for a full snapshot).
 */
export function mergeTails(prev: AppSnapshot | null, next: AppSnapshot): AppSnapshot | null {
  // Tails build on one full snapshot. A send from before the panel last fetched one never mixes in.
  if (prev && next.tailBase !== undefined && prev.tailBase !== undefined && next.tailBase !== prev.tailBase) return prev.tailBase > next.tailBase ? prev : null
  if (next.unchanged?.length) {
    if (!prev) return null
    const filled: Record<string, unknown> = { ...next }
    for (const k of next.unchanged) filled[k] = (prev as unknown as Record<string, unknown>)[k]
    delete filled.unchanged
    next = filled as unknown as AppSnapshot
  }
  if (!next.sessions.some((s) => s.messagesFrom !== undefined)) return next
  if (!prev) return null
  const held = new Map(prev.sessions.map((s) => [s.id, s]))
  const sessions: SessionView[] = []
  for (const s of next.sessions) {
    if (s.messagesFrom === undefined) {
      sessions.push(s)
      continue
    }
    const old = held.get(s.id)
    if (!old || old.chatId !== s.chatId || old.messages.length < s.messagesFrom) return null
    const { messagesFrom, ...rest } = s
    sessions.push({ ...rest, messages: [...old.messages.slice(0, messagesFrom), ...s.messages] })
  }
  return { ...next, sessions }
}
