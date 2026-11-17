/**
 * Tidying a dictated message before it is sent (docs/14-voice-conversation.md, "Tidy what I say").
 * Two steps, both on this Mac: plain code here removes fillers and stutters, then, if a local model
 * is running, it polishes the grammar (`acceptTidy` decides whether its answer is trusted).
 * Nothing is added: the words that stay are the words that were said.
 */

/** A pause of this long ends a dictated message, which is then sent. */
export const DICTATION_PAUSE_S = 3

/** Sounds, not words: "um", "uhh", "erm", "hmm", "mhm". */
const SOUNDS = /\b(?:u+m+|u+h+|e+r+m+|e+r+|h+m+|m+h+m+|a+h+m+)\b/gi
/** Phrases that are filler only when set off by commas: "so, you know, it works". */
const COMMA_FILLERS = /(^|[,.;]\s*)(?:you know|i mean|like|basically|actually|sort of|kind of)\s*,\s*/gi
/** An opener that adds nothing: "okay so", "so yeah", "well,". */
const OPENERS = /^(?:(?:okay|ok|alright|right|well|so|yeah|um)[,\s]+)+(?=\S)/i

const cap = (s: string) => s.replace(/^(\W*)(\p{Ll})/u, (_, p: string, c: string) => p + c.toUpperCase())

export function tidyTranscript(text: string): string {
  let t = text.replace(/\s+/g, ' ').trim()
  if (!t) return ''
  t = t.replace(SOUNDS, ' ').replace(/\s+/g, ' ').trim()
  t = t.replace(COMMA_FILLERS, '$1')
  // "the the", "I I I": one is enough. Numbers are left alone ("1 1" may be real).
  t = t.replace(/\b([\p{L}']+)(?:\s+\1\b)+/giu, '$1')
  t = t.replace(OPENERS, '')
  t = t
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/([,;:])\s*(?=[,.;:!?])/g, '')
    .replace(/(?:^|\s),+/g, ' ')
    .replace(/^[\s,.;:]+/, '')
    .replace(/\s+/g, ' ')
    .trim()
  return cap(t)
}

/**
 * A model's polished version is used only when it is plausible: not empty, one block of text, no
 * longer than the original plus a little, and not a reply to the message (no "Sure" or colon opener).
 */
export function acceptTidy(original: string, polished: string): string | null {
  const p = polished.trim().replace(/^["“]|["”]$/g, '').trim()
  if (!p || p.includes('\n')) return null
  if (p.length > original.length * 1.25 + 20) return null
  if (p.length < original.length * 0.35 && original.length > 20) return null
  if (/^(sure|okay|ok|here(?:'s| is)|certainly|of course)\b/i.test(p) && !/^(sure|okay|ok)\b/i.test(original)) return null
  return p
}
