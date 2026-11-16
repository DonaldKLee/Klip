import type { ChatMessage } from './ipc'
import { parseBlocks, plainText } from './markdown'

export const ANNOUNCE_CHARS = 200

/**
 * What a screen reader should hear when the message list goes from `prev` to `next`, or null
 * for nothing. A finished reply is read once; a new system notice is read as it is. Streaming
 * text and the user's own messages are never announced.
 */
export function announcement(prev: readonly ChatMessage[], next: readonly ChatMessage[], agentName: string): string | null {
  const before = new Map(prev.map((m) => [m.id, m]))
  let said: string | null = null
  for (const m of next) {
    const old = before.get(m.id)
    if (m.role === 'system' && !old && m.text.trim() !== '') said = m.text.trim()
    else if (m.role === 'ghost' && old?.streaming && !m.streaming) {
      const text = plainText(parseBlocks(m.text)).replace(/\s+/g, ' ').trim()
      said = text ? `${agentName} replied: ${text.slice(0, ANNOUNCE_CHARS)}` : `${agentName} replied`
    }
  }
  return said
}
