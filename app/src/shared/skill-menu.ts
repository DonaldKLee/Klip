/**
 * The "/" skills menu in the chat composer and the quick bar (D39 calls a skill with "/name"
 * at the start of a message). Typing "/" first shows the agent's skills; the word after it
 * filters them; a pick puts "/name " in the box. Pure: no Node or DOM.
 */
import type { SkillInfo } from './skills'

export interface SkillMenuState {
  /** True while the caret is in a "/word" that starts the message. */
  open: boolean
  /** What follows the "/" up to the caret, as typed. */
  query: string
  /** Where the "/word" token starts (the "/") and ends (first whitespace after it, or the end). */
  start: number
  end: number
  /** The skills that match, best first. */
  matches: SkillInfo[]
}

const CLOSED: SkillMenuState = { open: false, query: '', start: 0, end: 0, matches: [] }

/** Only what a skill name can hold (shared/skills.ts), so a path like "/Users/…" never opens it. */
const QUERY = /^[a-z0-9-]*$/i

/**
 * Whether the menu is open for this draft and caret, and what it shows. It opens only when
 * the message starts with "/" (leading whitespace allowed), the caret is inside that first
 * word, and the word could still be a skill name.
 */
export function skillMenu(text: string, caret: number, skills: readonly SkillInfo[]): SkillMenuState {
  const lead = /^\s*/.exec(text)![0].length
  if (text[lead] !== '/') return CLOSED
  const start = lead
  let end = start + 1
  while (end < text.length && !/\s/.test(text[end]!)) end++
  if (caret <= start || caret > end) return CLOSED
  const query = text.slice(start + 1, caret)
  if (!QUERY.test(text.slice(start + 1, end))) return CLOSED
  return { open: true, query, start, end, matches: rankSkills(query, skills) }
}

/**
 * Skills for a query, best first: names that start with it, then names that contain it, then
 * descriptions that contain it. Case doesn't matter. Within each group the input order is kept,
 * and a name seen twice is listed once.
 */
export function rankSkills(query: string, skills: readonly SkillInfo[]): SkillInfo[] {
  const q = query.toLowerCase()
  const seen = new Set<string>()
  const tiers: SkillInfo[][] = [[], [], []]
  for (const s of skills) {
    if (seen.has(s.name)) continue
    seen.add(s.name)
    const name = s.name.toLowerCase()
    const tier = name.startsWith(q) ? 0 : name.includes(q) ? 1 : s.description.toLowerCase().includes(q) ? 2 : -1
    if (tier >= 0) tiers[tier]!.push(s)
  }
  return tiers.flat()
}

/** A picked skill in the box: the "/word" becomes "/name ", and the caret goes right after it. */
export function applySkillPick(text: string, state: Pick<SkillMenuState, 'end'>, name: string): { text: string; caret: number } {
  const head = `/${name} `
  const rest = text.slice(state.end).replace(/^[ \t]+/, '')
  return { text: head + rest, caret: head.length }
}

/** Up and Down through the rows, wrapping at both ends. -1 when there are none. */
export function moveActive(active: number, delta: number, count: number): number {
  if (count <= 0) return -1
  if (active < 0 || active >= count) return delta < 0 ? count - 1 : 0
  return (((active + delta) % count) + count) % count
}
