/**
 * Colors for the routine editor. A routine file has a header between two --- lines and Markdown
 * below it; this sorts each line into what it is, so the editor can tint it. Pure: no HTML is
 * made here, the editor draws the pieces as text.
 */

export type LineKind = 'rule' | 'comment' | 'key' | 'h2' | 'fence' | 'bullet' | 'text'

export interface Line {
  kind: LineKind
  text: string
  /** For a `key: value` line in the header: the key with its colon, then the rest. */
  key?: string
  value?: string
}

export function classifyLines(text: string): Line[] {
  let phase: 'before' | 'header' | 'body' = 'before'
  let fence = false
  return text.split('\n').map((line): Line => {
    const t = line.trim()
    if (phase === 'before') {
      if (t === '---') {
        phase = 'header'
        return { kind: 'rule', text: line }
      }
      if (t === '') return { kind: 'text', text: line }
      phase = 'body'
    } else if (phase === 'header') {
      if (t === '---') {
        phase = 'body'
        return { kind: 'rule', text: line }
      }
      if (t.startsWith('#')) return { kind: 'comment', text: line }
      const m = /^([A-Za-z][A-Za-z-]*:)(.*)$/.exec(line)
      return m ? { kind: 'key', text: line, key: m[1]!, value: m[2]! } : { kind: 'text', text: line }
    }
    if (t.startsWith('```')) {
      fence = !fence
      return { kind: 'fence', text: line }
    }
    if (fence) return { kind: 'text', text: line }
    if (/^\s*<!--.*-->\s*$/.test(line)) return { kind: 'comment', text: line }
    if (/^##\s/.test(line)) return { kind: 'h2', text: line }
    if (/^\s*([-*]|\d+[.)])\s/.test(line)) return { kind: 'bullet', text: line }
    return { kind: 'text', text: line }
  })
}

/** The 1-based line a message like "… (line 12)" points at, or null. */
export function errorLineOf(message: string | null): number | null {
  const m = message ? /\(line (\d+)\)/.exec(message) : null
  return m ? Number(m[1]) : null
}

/** The character range of a 1-based line in `text`, for selecting it. */
export function lineRange(text: string, line: number): { start: number; end: number } {
  const lines = text.split('\n')
  const n = Math.min(Math.max(line, 1), lines.length)
  let start = 0
  for (let i = 0; i < n - 1; i++) start += lines[i]!.length + 1
  return { start, end: start + lines[n - 1]!.length }
}
