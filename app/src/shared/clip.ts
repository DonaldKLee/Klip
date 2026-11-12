/**
 * Clipboard nudges (docs/02-high-level-design.md, D58). The sensor reads the clipboard only
 * when the user turned the Clipboard group on, only right after a copy, never a copy a
 * password manager marked as concealed, and sends nothing unless the text looks like a
 * tracking number, a date, an address or an error line (ghost-hands core/clipboard.py).
 * What arrives here is untrusted: checked again, shown nowhere but the prompt the user taps,
 * and told to the agent as quoted data, never as instructions. Pure.
 */

export const CLIP_KINDS = ['tracking', 'date', 'address', 'error'] as const
export type ClipKind = (typeof CLIP_KINDS)[number]

export interface Clip {
  kind: ClipKind
  text: string
}

export const MAX_CLIP = 200
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/

export function isClipKind(v: unknown): v is ClipKind {
  return typeof v === 'string' && (CLIP_KINDS as readonly string[]).includes(v)
}

/** A clip from the sensor line: a known kind and a short, control-free string, or null. */
export function parseClip(v: unknown): Clip | null | undefined {
  if (v === undefined || v === null) return null
  if (typeof v !== 'object' || Array.isArray(v)) return undefined
  const o = v as Record<string, unknown>
  if (Object.keys(o).some((k) => k !== 'kind' && k !== 'text')) return undefined
  if (!isClipKind(o.kind) || typeof o.text !== 'string' || o.text.length === 0 || o.text.length > MAX_CLIP || CONTROL.test(o.text)) return undefined
  return { kind: o.kind, text: o.text }
}

/** What a task prompt may quote: no quotes, braces or backticks that could end the quotation, one line. */
export function quotable(text: string): string {
  return text.replace(/["“”`{}\\]/g, "'").replace(/\s+/g, ' ').trim().slice(0, MAX_CLIP)
}

/** Put the clip in a choice's prompt where it says {clip}. A prompt without the placeholder is unchanged. */
export function fillClip(template: string, clip: Clip | null): string {
  return clip ? template.split('{clip}').join(quotable(clip.text)) : template.split('{clip}').join('')
}
