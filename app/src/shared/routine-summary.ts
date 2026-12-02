/**
 * A routine in one plain sentence, for the Routines list: "When an agent finishes and you’ve
 * been idle 30 seconds, says “…”. At most every 15 minutes." The full steps stay behind
 * "Details". Placeholders in the text ({agent}, {from}, {rounds}) become plain words, and
 * nothing in braces ever reaches the output.
 */
import { clip as cutTo } from './text-budget'
import { conditionClause, describeTrigger, targetWord, type Recipe } from './recipes'

const PLAIN: Record<string, string> = {
  agent: 'your AI app',
  from: 'one app',
  to: 'another',
  rounds: 'several',
  minutes: 'a few minutes',
  nextEventIn: 'a few minutes',
  shortcut: 'its shortcut',
}
const SAY_MAX = 70

/** Replaces `{name}` with a plain word; an unknown placeholder becomes "it". */
export function plainPlaceholders(text: string): string {
  return text.replace(/\{([^{}]*)\}/g, (_, key: string) => PLAIN[key] ?? 'it').replace(/[{}]/g, '')
}

function clip(text: string): string {
  const t = plainPlaceholders(text).replace(/\s+/g, ' ').trim().replace(/\.$/, '').replace(/^./, (c) => c.toUpperCase())
  return cutTo(t, SAY_MAX)
}

function stepPhrase(s: Recipe['steps'][number]): string {
  switch (s.do) {
    case 'say':
      return `says “${clip(s.text)}”`
    case 'mood':
      return 'changes your agent’s mood'
    case 'timer':
      return `starts a ${s.minutes}-minute timer`
    case 'open':
      return `opens ${targetWord(s.target)}`
    case 'shortcut':
      return `runs the Shortcut “${clip(s.name)}”`
    case 'task':
      return 'offers to ask an agent something'
    case 'glance':
      return 'offers to look at your screen'
    case 'show':
      return 'offers to show you on the screen'
    case 'routine':
      return 'offers to run the routine'
  }
}

function cooldownPhrase(min: number): string {
  if (min >= 1440 && min % 1440 === 0) return min === 1440 ? 'day' : `${min / 1440} days`
  if (min >= 60 && min % 60 === 0) return min === 60 ? 'hour' : `${min / 60} hours`
  return `${min} minutes`
}

export function summarize(r: Pick<Recipe, 'when' | 'conditions' | 'steps' | 'cooldownMin'>): string {
  const when = [describeTrigger(r.when), ...r.conditions.map(conditionClause)].join(' and ')
  const what = r.steps.length === 0 ? 'does nothing' : r.steps.map(stepPhrase).join(', then ')
  return plainPlaceholders(`${when}, ${what}. At most every ${cooldownPhrase(r.cooldownMin)}.`)
}
