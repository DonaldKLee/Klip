/**
 * Shortcut tips (docs/12-proactive-settings-and-motion.md, section 3.5). Klip can't see
 * keystrokes in other apps and doesn't try. It can see how its own windows get opened and
 * stopped, so it teaches only Klip's own shortcuts, and only to someone who does the same
 * thing the long way over and over. Counts live in memory with the rest of the proactive
 * context and go with every wipe. Pure.
 */

import type { KlipEvent } from './recipes'

export const TEACHES = ['panel', 'hide', 'stop'] as const
export type Teach = (typeof TEACHES)[number]
export type How = 'long' | 'short'

export interface Uses {
  /** The long way: clicking the ghost, a menu item, a Stop button. */
  long: number
  /** The shortcut. */
  short: number
}
export type ShortcutUse = Record<Teach, Uses>

export const NO_USE: ShortcutUse = { panel: { long: 0, short: 0 }, hide: { long: 0, short: 0 }, stop: { long: 0, short: 0 } }

/** The long way this many times before a tip is worth saying. */
export const LONG_BEFORE_TIP = 3
/** The shortcut this many times and the tip is retired: they know it. */
export const SHORT_TO_RETIRE = 2
const CAP = 1000

export const EVENT_OF: Readonly<Record<Teach, KlipEvent>> = { panel: 'panel_clicks', hide: 'hide_menu', stop: 'stop_button' }

export function recordUse(u: ShortcutUse, teach: Teach, how: How): ShortcutUse {
  return { ...u, [teach]: { ...u[teach], [how]: Math.min(CAP, u[teach][how] + 1) } }
}

/** Whether to teach this shortcut now: they keep doing it the long way and haven't picked the shortcut up. */
export function shouldTeach(u: ShortcutUse, teach: Teach): boolean {
  return u[teach].long >= LONG_BEFORE_TIP && u[teach].short < SHORT_TO_RETIRE
}
