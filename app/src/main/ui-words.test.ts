import { readFileSync, readdirSync, type Dirent } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

// One word for one thing in the UI (panel-polish spec, requirement 11, decision D44):
//   agent   a Klip session you give tasks to. docs/13 asked for "agent in the UI", and it is
//           what almost every screen already said
//   Klip    the product
//   AI app  the Claude Code, Codex or Kiro CLI that Klip connects to ("agent CLI" in setup)
//   helper, ghost  never in what people read, except "ghost" in Style, where it names the costume character
// This reads the words people see (JSX text, aria-label, title, placeholder, alt, and sentence-like
// strings) from every renderer page and fails when one breaks the rule.

const root = join(__dirname, '../renderer')
function files(dir: string): string[] {
  return (readdirSync(dir, { withFileTypes: true }) as Dirent[]).flatMap((e: Dirent) => {
    const p = join(dir, e.name)
    return e.isDirectory() ? files(p) : p.endsWith('.tsx') ? [p] : []
  })
}

/** Attributes whose value is a CSS class, an id or a code, never words people read. */
const CODE_ATTR = /(className|data-[\w-]+|role|type|key|id|htmlFor|name|value|kind|style|href|src|d|viewBox|aria-(?!label\b)[\w]+)=\{?\s*$/

/**
 * The text people can see or hear in a file, with its line: JSX text, strings in aria-label,
 * title, placeholder and alt, and sentence-like strings elsewhere. A line scan, not a parser
 * (TypeScript 7 has no JavaScript API to parse with), so it errs toward reporting.
 */
function copyOf(file: string): Array<{ text: string; line: number }> {
  const out: Array<{ text: string; line: number }> = []
  const lines = readFileSync(file, 'utf8').split('\n')
  let inBlock = false
  lines.forEach((raw: string, i: number) => {
    let line = raw
    if (inBlock) {
      if (line.includes('*/')) {
        inBlock = false
        line = line.slice(line.indexOf('*/') + 2)
      } else return
    }
    const trimmed = line.trim()
    if (trimmed.startsWith('//') || trimmed.startsWith('*') || /^(import|export)\b.*\bfrom\b/.test(trimmed)) return
    if (trimmed.startsWith('/*')) {
      if (!trimmed.includes('*/')) inBlock = true
      return
    }
    const add = (text: string) => {
      const t = text.replace(/\$\{[^}]*\}/g, ' ').replace(/\s+/g, ' ').trim()
      if (/[A-Za-z]{3}/.test(t)) out.push({ text: t, line: i + 1 })
    }
    // Quoted and template strings.
    for (const m of line.matchAll(/(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)) {
      const before = line.slice(0, m.index).slice(-40)
      const attr = /(aria-label|title|placeholder|alt)=\{?\s*$/.test(before)
      if (!attr && CODE_ATTR.test(before)) continue
      const text = m[2]!
      const sentence = /\s/.test(text.trim()) && /[A-Za-z]{3}/.test(text) && !/^[\w.:/#@-]+$/.test(text.trim())
      if (attr || sentence) add(text)
    }
    // Text between tags on one line, and whole lines of JSX text.
    for (const m of line.matchAll(/>([^<>{}]+)</g)) add(m[1]!)
    if (!/[<>{}=;]/.test(trimmed) && /^[A-Za-z“‘(]/.test(trimmed) && !/^(return|const|let|if|else|case|import|type|interface|function|export|void|await)\b/.test(trimmed) && !/\w\(|=>/.test(trimmed)) add(trimmed)
  })
  return out
}

function problems(text: string): string[] {
  const found: string[] = []
  if (/\bhelpers?\b/i.test(text)) found.push('helper')
  if (/\bghosts?\b/i.test(text)) found.push('ghost')
  return found
}

/** Style is where costumes live, so "ghost" there names the character. */
const GHOST_OK_FILES = new Set(['panel/Wardrobe.tsx'])

describe('the words in the UI', () => {
  it('says agent for a session and Klip for the product, never helper, and ghost only in Style', () => {
    const bad: string[] = []
    for (const f of files(root)) {
      const rel = relative(root, f)
      for (const { text, line } of copyOf(f)) {
        const hits = problems(text).filter((h) => !(h === 'ghost' && GHOST_OK_FILES.has(rel)))
        if (hits.length) bad.push(`${rel}:${line} says ${hits.join(' and ')}: “${text.slice(0, 90)}”`)
      }
    }
    expect(bad, `\n${bad.join('\n')}\n`).toEqual([])
  })

  it('the checker itself sees the words in JSX text, labels and strings', () => {
    expect(problems('Hide helpers')).toEqual(['helper'])
    expect(problems('Wake up the ghost')).toEqual(['ghost'])
    expect(problems('Hide agents')).toEqual([])
    expect(problems('Connect an agent CLI')).toEqual([])
    expect(problems('Klip is ready')).toEqual([])
    expect(problems('helperWho')).toEqual([])
  })
})
