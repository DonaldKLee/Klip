/**
 * What an agent is saying while it works, for the speech bubble above it on the desktop:
 * its latest message since the user's last one, as plain text, trimmed to a few lines.
 */

import type { ChatMessage } from '@shared/ipc'

export const MAX_NARRATION = 180

/** Markdown to plain text, enough for a short bubble: no marks, links as their text. */
export function plainText(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+[.)])\s+/gm, '')
    .replace(/(\*\*|__|\*|_|~~)(?=\S)([\s\S]*?\S)\1/g, '$2')
    .replace(/\$\$?([^$]*)\$\$?/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
}

/** The latest thing the agent said in this task (after the user's last message), or null. */
export function narration(messages: readonly ChatMessage[]): string | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]!
    if (m.role === 'user') return null
    if (m.role !== 'ghost') continue
    const text = plainText(m.text)
    if (!text) continue
    if (text.length <= MAX_NARRATION) return text
    // Cut at a word, and mark the cut.
    const cut = text.slice(0, MAX_NARRATION - 1)
    const space = cut.lastIndexOf(' ')
    return `${(space > MAX_NARRATION * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.]+$/, '')}…`
  }
  return null
}
