/**
 * What an agent is saying while it works, for the speech bubble above it on the desktop:
 * its latest message since the user's last one, as plain text, trimmed to a few lines.
 */

import type { ChatMessage } from '@shared/ipc'
import { REMOTE_MARKER } from '@shared/remote-offer'

/** About three lines of the 280 px bubble, so the cut lands on a word; the CSS clamp is only the backstop. */
export const MAX_NARRATION = 110

/** Markdown to plain text, enough for a short bubble: no marks, links as their text. */
export function plainText(md: string): string {
  return md
    // The permission/Remote-control marker is never spoken or shown; the chat turns it into a button instead (4.1).
    .split(REMOTE_MARKER).join(' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+[.)])\s+/gm, '')
    .replace(/(\*\*|__|\*|_|~~)(?=\S)([\s\S]*?\S)\1/g, '$2')
    // Math marks go, but money stays: a closing $ is never followed by a digit, and math neither starts nor ends with a space.
    .replace(/\$\$([\s\S]+?)\$\$/g, '$1')
    .replace(/\$(?!\s)([^$\n]*?[^\s$])\$(?!\d)/g, '$1')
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

/**
 * How long a finished bubble stays up: long enough to read it at a glance. About 200
 * words a minute (slower than reading a page, since the eye has to find the bubble first),
 * plus a second and a half to notice it, between 4 and 15 seconds. Text without spaces
 * counts one word per 6 characters, so a long unbroken string isn't read in a flash.
 */
export const READ_MS = { notice: 1500, perWord: 300, min: 4000, max: 15_000 } as const

export function readingMs(text: string): number {
  const t = text.trim()
  if (!t) return 0
  const words = Math.max(t.split(/\s+/).length, Math.ceil(t.length / 6))
  return Math.min(READ_MS.max, Math.max(READ_MS.min, READ_MS.notice + words * READ_MS.perWord))
}
