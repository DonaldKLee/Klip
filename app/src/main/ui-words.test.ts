import { readFileSync, readdirSync, type Dirent } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import { UI_NAMES, runKindLabel } from '@shared/ui-names'

// One word for one thing in the UI (panel-polish spec, requirement 11, decision D44):
//   agent   a Klip session you give tasks to. docs/13 asked for "agent in the UI", and it is
//           what almost every screen already said
//   Klip    the product
//   AI app  the Claude Code, Codex or Kiro CLI that Klip connects to ("agent CLI" in setup)
//   helper, ghost  never in what people read, except "ghost" in Style, where it names the costume character
//   Routine     a saved task you run with Run now (an action file in code, D64)
//   Scheduled   a routine file that Klip offers by itself at a time (D55). Renamed in the UI by D68;
//               the words live in shared/ui-names.ts
//   action      only an agent's click or keystroke, in approval and policy text, never a saved task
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

/**
 * "Action" survives only for what an agent does (a click, a keystroke) in approval, policy and
 * takeover text (D68, open question 1). A sentence that says action without one of these is about
 * a saved task, which is a Routine now.
 */
const AGENT_ACTION = /\b(agents?’?|interrupted|approv\w*|policy|declin\w*|risky)\b/i
/** `actions: slashActions,`: an object key the line scan reads as text. */
const CODE_LINE = /^[a-z]\w*: \w+,?$/

function problems(text: string): string[] {
  const found: string[] = []
  if (/\bhelpers?\b/i.test(text)) found.push('helper')
  if (/\bghosts?\b/i.test(text)) found.push('ghost')
  if (/\bactions?\b/i.test(text) && !AGENT_ACTION.test(text) && !CODE_LINE.test(text)) found.push('action')
  return found
}

/** One-word labels the sentence scan skips: a quoted string or JSX text that is only "Action(s)". */
function oneWordActions(file: string): number[] {
  const out: number[] = []
  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line: string, i: number) => {
      if (line.trim().startsWith('//') || line.trim().startsWith('*')) return
      if (/(['"`])\s*Actions?\s*\1/.test(line) || />\s*Actions?\s*</.test(line) || /^\s*Actions?\s*$/.test(line)) out.push(i + 1)
    })
  return out
}

/** Style is where costumes live, so "ghost" there names the character. */
const GHOST_OK_FILES = new Set(['panel/Wardrobe.tsx'])

describe('the words in the UI', () => {
  it('says agent for a session and Klip for the product, never helper, ghost only in Style, and action only for an agent’s step', () => {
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

  it('says Routine for a saved task and Scheduled for one that runs at a time, never Action (D68)', () => {
    const bad: string[] = []
    for (const f of files(root)) for (const line of oneWordActions(f)) bad.push(`${relative(root, f)}:${line} labels something “Action”`)
    expect(bad, `\n${bad.join('\n')}\n`).toEqual([])
    // The new pairing, and not the old one (sidebar "Actions", Assistant tab "Routines").
    expect([UI_NAMES.routines, UI_NAMES.scheduled]).toEqual(['Routines', 'Scheduled'])
    expect(runKindLabel('action')).toBe('Routine')
    expect(runKindLabel('routine')).toBe('Scheduled')
    const panel = readFileSync(join(root, 'panel/Panel.tsx'), 'utf8')
    expect(panel).toMatch(/id: 'actions', label: UI_NAMES\.routines/)
    const settings = readFileSync(join(root, 'panel/Settings.tsx'), 'utf8')
    expect(settings).toMatch(/'Suggestions' : UI_NAMES\.scheduled/)
    expect(settings).not.toMatch(/'Suggestions' : 'Routines'/)
    // Every value is short, plain words people read: no code names.
    for (const v of Object.values(UI_NAMES).flatMap((x) => (typeof x === 'string' ? [x] : Object.values(x)))) {
      expect(v).not.toMatch(/action|_|file/i)
      expect(v.length).toBeLessThanOrEqual(24)
    }
  })

  it('the checker itself sees the words in JSX text, labels and strings', () => {
    expect(problems('Hide helpers')).toEqual(['helper'])
    expect(problems('Wake up the ghost')).toEqual(['ghost'])
    expect(problems('Hide agents')).toEqual([])
    expect(problems('Connect an agent CLI')).toEqual([])
    expect(problems('Klip is ready')).toEqual([])
    expect(problems('helperWho')).toEqual([])
    expect(problems('No actions yet.')).toEqual(['action'])
    expect(problems('Open actions folder in Finder')).toEqual(['action'])
    expect(problems('Chats and a log of agents’ actions.')).toEqual([])
    expect(problems('The user declined this action.')).toEqual([])
    expect(problems('actions: slashActions,')).toEqual([])
    expect(problems('No routines yet.')).toEqual([])
  })
})
