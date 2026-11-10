/**
 * What an approval card may show of the text a `type` action will type, or of a note to be saved.
 * The text exists only in the pending approval, in memory (security rule 8): the audit log,
 * the activity list and the database keep the length only. Pure, like the policy engine.
 */

import { noteBytes } from './notes'
import type { Verdict } from './policy'
import type { Action } from './protocol'

export const PREVIEW_LIMITS = { chars: 280, lines: 8 } as const

/**
 * The preview to put on the approval card, or null. Only an ask for a `type` action shows
 * text, never into a password field or a terminal (rule 4), and only when the text matches
 * the length the action declared.
 */
export function approvalPreview(action: Action, verdict: Pick<Verdict, 'decision'>, preview: string | null | undefined): string | null {
  if (typeof preview !== 'string' || preview.length === 0) return null
  if (verdict.decision !== 'ask') return null
  // A note's text, shown so the user sees the file before it is written.
  if (action.kind === 'save') return noteBytes(preview) === action.bytes ? preview : null
  if (action.kind !== 'type') return null
  if (action.target?.secure === true || action.target?.terminal === true) return null
  if ([...preview].length !== action.textLength) return null
  return preview
}

/** The part of a preview to show before "Show all". Cuts at the character or the line limit. */
export function truncatePreview(text: string): { shown: string; truncated: boolean } {
  const lines = text.split('\n')
  let shown = lines.length > PREVIEW_LIMITS.lines ? lines.slice(0, PREVIEW_LIMITS.lines).join('\n') : text
  let truncated = shown.length < text.length
  const chars = [...shown]
  if (chars.length > PREVIEW_LIMITS.chars) {
    shown = chars.slice(0, PREVIEW_LIMITS.chars).join('')
    truncated = true
  }
  return { shown, truncated }
}
