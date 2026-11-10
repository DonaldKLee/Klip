/**
 * "Needs you": when a helper asks for approval and Klip isn't in front, play a soft chime and
 * post a macOS notification. Pure rules; the sound and the banner are in main/notify.ts.
 * The banner says what is asked in plain words from the action's structured fields, so it never
 * holds typed text (only a length) or anything from the screen.
 */

import { describeAction } from './describe-action'
import type { Action } from './protocol'

export interface NotifyPrefs {
  sound: boolean
  banner: boolean
}

export const DEFAULT_NOTIFY: NotifyPrefs = { sound: true, banner: true }

/** Saved preferences from untrusted storage: each switch is on unless it is exactly false. */
export function parseNotifyPrefs(v: unknown): NotifyPrefs {
  const o = (typeof v === 'object' && v !== null ? v : {}) as Record<string, unknown>
  return { sound: o.sound !== false, banner: o.banner !== false }
}

/** What to do when an approval starts. Nothing while a Klip window is in front: the card is already seen. */
export function needsYouPlan(klipInFront: boolean, prefs: NotifyPrefs): NotifyPrefs {
  return klipInFront ? { sound: false, banner: false } : { sound: prefs.sound, banner: prefs.banner }
}

export function needsYouBanner(who: string, action: Action): { title: string; body: string } {
  return { title: `${who} needs you`, body: `${describeAction(action)}?` }
}
