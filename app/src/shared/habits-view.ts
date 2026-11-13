/**
 * What the habit-memory screens say (docs/20-habit-memory.md section 3.3, D68): the status line
 * in Settings → Assistant → What Klip knows, the Forget button's edit of habits.md, the plain
 * "Why am I seeing this?" sentence on an offer, and the Routine file taken out of an agent's
 * reply to Write it for me. Pure: no disk, no clock, no DOM.
 */

import { shortDate } from './habits'
import type { HabitOfferView, HabitsState } from './ipc'

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** `2026-11-16 09:30` → `Nov 16, 9:30`. Anything else comes back as it is. */
export function updatedWords(stamp: string): string {
  const m = /^(\d{4}-\d{2}-\d{2}) (\d{2}):(\d{2})$/.exec(stamp)
  return m ? `${shortDate(m[1]!)}, ${Number(m[2])}:${m[3]}` : stamp
}

/** The one line under the Habit memory switch while it is on. */
export function habitsStatusLine(s: Pick<HabitsState, 'counts' | 'lastUpdated' | 'paused'>): string {
  const parts: string[] = []
  if (s.paused) parts.push('Paused: nothing is written down until you resume.')
  const { runs, offers, habits } = s.counts
  if (runs === 0 && offers === 0) parts.push('Nothing written down yet. Run a Routine and Klip starts learning.')
  else {
    const what = [runs > 0 ? plural(runs, 'run') : null, offers > 0 ? plural(offers, 'offer') : null].filter(Boolean).join(' and ')
    parts.push(`Knows ${what}${habits > 0 ? `, ${plural(habits, 'habit')}` : ''}.`)
  }
  if (s.lastUpdated) parts.push(`Updated ${updatedWords(s.lastUpdated)}.`)
  return parts.join(' ')
}

/** "Forget the forgotten" explained, with the count. */
export function forgottenLine(n: number): string {
  return `Klip won’t offer ${n === 1 ? 'the 1 pattern' : `the ${n} patterns`} you deleted. Clear this to let ${n === 1 ? 'it' : 'them'} come back.`
}

/**
 * habits.md without the What Klip noticed line `[id]`, every other byte kept, for the Forget
 * button (saving it is what makes the id a tombstone). Null when there is no such line.
 */
export function withoutNoticed(source: string, id: string): string | null {
  const lines = source.split(/(?<=\n)/)
  let section: string | null = null
  let hit = false
  const head = `[${id}]`
  const kept = lines.filter((raw) => {
    const line = raw.replace(/\r?\n$/, '')
    const h = /^##\s+(.+?)\s*$/.exec(line)
    if (h) section = h[1]!.toLowerCase()
    else if (section === 'what klip noticed' && /^\s*[-*]\s+\[/.test(line) && line.trim().replace(/^[-*]\s+/, '').startsWith(head)) {
      hit = true
      return false
    }
    return true
  })
  return hit ? kept.join('') : null
}

/** How sure Klip is, in words a person says. */
function sureWords(c: number): string {
  if (c >= 0.85) return 'Klip is quite sure about this one'
  if (c >= 0.7) return 'Klip is fairly sure about this one'
  return 'Klip isn’t very sure about this one yet'
}

/** "Why am I seeing this?": the log summary behind the offer, and how sure Klip is, as plain sentences. */
export function whySentence(h: Pick<HabitOfferView, 'whyLine' | 'confidence'>): string {
  const base = h.whyLine.replace(/\s*\(confidence \d+%\)\s*\.?\s*$/, '.').trim()
  if (h.confidence === null) return base
  const pct = Math.round(Math.min(1, Math.max(0, h.confidence)) * 100)
  return `${base} ${sureWords(h.confidence)} (${pct}%).`
}

/**
 * The Routine file in an agent's reply to Write it for me: the last ```markdown (or plain ```)
 * block, as text. Null when there is none. The caller still parses it before offering it.
 */
export function routineFromReply(reply: string): string | null {
  const blocks = [...reply.replace(/\r\n?/g, '\n').matchAll(/^```[ \t]*(markdown|md)?[ \t]*\n([\s\S]*?)\n```[ \t]*$/gm)]
  const last = blocks.at(-1)
  if (!last) return null
  const text = last[2]!.trim()
  return text ? `${text}\n` : null
}
