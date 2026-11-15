/**
 * "What Klip learned": up to three plain lines that sum up how the user answers tips, built only
 * from the reaction counts already kept (preference memory). No new data, no model, nothing
 * about what the user was doing. Pure.
 */

import type { LearnedView } from './ipc'

export const SUMMARY_MIN_SHOWN = 3
export const SUMMARY_MAX_LINES = 3

export interface SummaryLine {
  /** The tip the line is about; the card's Forget button clears its answers. */
  id: string
  text: string
}

/** Times a tip was shown, read back from its stored line ("Shown 5 times, tapped 2."). */
function shownOf(l: LearnedView): number {
  const m = /^Shown (\d+) time/.exec(l.line)
  return m ? Number(m[1]) : 0
}

const declined = (l: LearnedView) => /^(Retired|Resting)|usually say no/.test(l.line)

/**
 * One line for the tip tapped most (at least half of 3 or more showings), one for the tip turned
 * down most, and one general line when there is enough to say it. Empty until something has been
 * shown at least 3 times, so a first day says nothing.
 */
export function summarizeLearned(learned: readonly LearnedView[]): SummaryLine[] {
  const out: SummaryLine[] = []
  const liked = learned
    .filter((l) => !declined(l) && l.tapRate !== null && l.tapRate >= 50 && shownOf(l) >= SUMMARY_MIN_SHOWN)
    .sort((a, b) => (b.tapRate ?? 0) - (a.tapRate ?? 0) || shownOf(b) - shownOf(a) || a.id.localeCompare(b.id))[0]
  if (liked) out.push({ id: liked.id, text: `You usually tap “${liked.name}”.` })
  const turned = learned.filter(declined).sort((a, b) => a.id.localeCompare(b.id))[0]
  if (turned) out.push({ id: turned.id, text: `You usually say no to “${turned.name}”, so Klip shows it less.` })
  const shown = learned.reduce((n, l) => n + shownOf(l), 0)
  if (out.length > 0 && shown >= SUMMARY_MIN_SHOWN * 2) out.push({ id: '', text: 'Klip adjusts to your answers. Forget any of them below.' })
  return out.slice(0, SUMMARY_MAX_LINES)
}
