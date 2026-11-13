/**
 * Small, pure helpers that shrink text before it reaches a model, and show a size in tokens.
 *
 * Order for model input: redactSecrets, then stripNoise, then collapseRepeats, then fitTokens.
 * Redacting first keeps secrets out of any cache key or log made from the result.
 * None of this reads a clock or a file, so every function is cheap to test.
 */

/** The same 4-characters-a-token rule the Kiro backend already uses. A guess, good for budgets, not for billing. */
export const CHARS_PER_TOKEN = 4

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / CHARS_PER_TOKEN)
}

/** `text` cut to `max` characters, ending in an ellipsis when it was cut. The one place this is written. */
export function clip(text: string, max: number): string {
  if (max <= 0) return ''
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`
}

const ANSI = /\u001b\[[0-9;?]*[ -/]*[@-~]/g
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g
const LONG_BLOB = /[A-Za-z0-9+/=_-]{200,}/g

/** Terminal colour codes, control characters, runs of blank lines and trailing spaces; long base64-like blobs become a marker. */
export function stripNoise(text: string): string {
  return text
    .replace(ANSI, '')
    .replace(CONTROL, '')
    .replace(LONG_BLOB, (m) => `[blob ${m.length} chars]`)
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** Identical consecutive lines become one line with a count: `line (x12)`. Blank lines are left alone. */
export function collapseRepeats(text: string): string {
  const out: string[] = []
  let last: string | null = null
  let count = 0
  const flush = () => {
    if (last === null) return
    out.push(count > 1 && last.trim() ? `${last} (x${count})` : last)
  }
  for (const line of text.split('\n')) {
    if (line === last && line.trim()) {
      count++
      continue
    }
    flush()
    last = line
    count = 1
  }
  flush()
  return out.join('\n')
}

/**
 * Keep the start and the end, cut the middle, and say so. Errors and results tend to sit at the ends.
 * The output is never longer than `max` characters.
 */
export function truncateMiddle(text: string, max: number): string {
  if (text.length <= max) return text
  const marker = (n: number) => `\n[… ${n} chars cut …]\n`
  const room = max - marker(text.length).length
  if (room < 2) return clip(text, max)
  const head = Math.ceil(room / 2)
  const tail = room - head
  return text.slice(0, head) + marker(text.length - head - tail) + text.slice(text.length - tail)
}

/** Keep lines that match, plus `context` lines around each, with a marker where lines were dropped. For logs and errors. */
export function keepAround(text: string, test: RegExp, context = 2): string {
  const lines = text.split('\n')
  const keep = new Array<boolean>(lines.length).fill(false)
  lines.forEach((l, i) => {
    if (!test.test(l)) return
    for (let j = Math.max(0, i - context); j <= Math.min(lines.length - 1, i + context); j++) keep[j] = true
  })
  const out: string[] = []
  let skipped = 0
  lines.forEach((l, i) => {
    if (keep[i]) {
      if (skipped) out.push(`[… ${skipped} lines …]`)
      skipped = 0
      out.push(l)
    } else skipped++
  })
  if (skipped) out.push(`[… ${skipped} lines …]`)
  return out.join('\n')
}

const SECRET_PATTERNS: Array<[RegExp, string]> = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, '[private key]'],
  [/\b(?:sk|pk|rk)-[A-Za-z0-9_-]{16,}\b/g, '[api key]'],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}\b/g, '[token]'],
  [/\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g, '[token]'],
  [/\bAKIA[0-9A-Z]{16}\b/g, '[aws key]'],
  [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, '[jwt]'],
  [/\b\d(?:[ -]?\d){12,18}\b/g, '[number]'],
  [/\b(password|passwd|secret|token|api[_-]?key)(\s*[:=]\s*)(?:"[^"\n]*"|'[^'\n]*'|[^\s,;]+)/gi, '$1$2[hidden]'],
]

/** Replace things that look like keys, tokens, card numbers and `password=...` with a short marker. Best effort, not a guarantee. */
export function redactSecrets(text: string): string {
  let t = text
  for (const [re, to] of SECRET_PATTERNS) t = t.replace(re, to)
  return t
}

/** The whole pipeline, then a hard cap in tokens (cut in the middle). Pass `maxTokens` as the feature's budget. */
export function fitTokens(text: string, maxTokens: number): string {
  const cleaned = collapseRepeats(stripNoise(redactSecrets(text)))
  return estimateTokens(cleaned) <= maxTokens ? cleaned : truncateMiddle(cleaned, maxTokens * CHARS_PER_TOKEN)
}
