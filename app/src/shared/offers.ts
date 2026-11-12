/**
 * Two offers that need no content: "a window has been waiting on you" and "you were filling
 * in a form and stopped". Both are decided from facts the sensor already sends (which app,
 * a browser tab's title, seconds since a key press) plus one new structural bit: whether
 * the front window is a dialog or sheet. Nothing here reads a window's text, a page, or
 * what was typed. Pure; the state lives in memory and goes with every wipe.
 */

import { BROWSERS } from './activity'

// ---- a dialog nobody has answered ---------------------------------------------------

export interface DialogState {
  /** The app whose dialog this is, and when it first showed (ms). Null: none open. */
  app: string | null
  since: number
  /** Whole minutes already reported, so each minute mark fires once. */
  reported: number
}

export const EMPTY_DIALOG: DialogState = { app: null, since: 0, reported: 0 }

/** A dialog open this long is probably not being read. */
export const DIALOG_MIN_MIN = 2

/**
 * The state after one sample, and the whole minutes the same dialog has now been open when a
 * new minute mark is reached. An unknown reading (`null`) or a different app starts over, and
 * so does a dialog that went away: the next one is a new episode.
 */
export function stepDialog(prev: DialogState, s: { at: number; app: string | null; dialog: boolean | null }): { state: DialogState; forMin: number | null } {
  if (s.dialog !== true || !s.app) return { state: EMPTY_DIALOG, forMin: null }
  if (prev.app !== s.app) return { state: { app: s.app, since: s.at, reported: 0 }, forMin: null }
  const minutes = Math.floor((s.at - prev.since) / 60_000)
  if (minutes > prev.reported) return { state: { ...prev, reported: minutes }, forMin: minutes }
  return { state: prev, forMin: null }
}

// ---- a form you stopped filling in --------------------------------------------------

/** Words that make a page title look like a form. A guess: typing is what makes it count. */
const FORM_WORDS = /\b(apply|application|applications|checkout|check out|sign ?up|register|registration|form|forms|survey|questionnaire|expense|expenses|reimbursement|payment|billing|shipping|booking|reservation|intake|enroll|enrollment|onboarding)\b/i

export function looksLikeForm(title: string | null): boolean {
  return title !== null && FORM_WORDS.test(title)
}

export const FORM = {
  /** Samples (2 s apart) with a key pressed in the last few seconds: about 30 seconds of typing. */
  typedSamples: 15,
  /** A key pressed within this many seconds counts as typing. */
  typingKeyIdleS: 3,
  /** Stopped for this long before an offer. */
  quietMs: 90_000,
  /** After this long the moment has passed. */
  staleMs: 10 * 60_000,
} as const

export interface FormState {
  /** The tab title being watched; a different title is a different form. */
  title: string | null
  typed: number
  lastTypedAt: number
  /** A bubble about this title was shown (the service sets this); until then the offer is retried. */
  offered: boolean
  /** When the offer was last sent to the service, so a busy screen is retried without a flood. */
  lastOfferAt: number
}

export const EMPTY_FORM: FormState = { title: null, typed: 0, lastTypedAt: 0, offered: false, lastOfferAt: 0 }

/** A blocked offer (full screen, a call, a bubble already up) is tried again this often while the moment lasts. */
export const FORM_RETRY_MS = 20_000

export interface FormSample {
  at: number
  /** Front app's bundle id and its tab title (the sensor reads titles for browsers only). */
  app: string | null
  title: string | null
  keyIdleS: number
}

/**
 * Typed into a form-looking page, then stopped. The offer is repeated every FORM_RETRY_MS
 * while the moment lasts, until the caller marks the state `offered` because a bubble really
 * showed (a busy screen must not lose it for good). A different page title, or being away
 * from the form for longer than the stale window, starts over. Only a browser's tab title is
 * ever considered.
 */
export function stepForm(prev: FormState, s: FormSample): { state: FormState; offer: boolean } {
  const inForm = s.app !== null && BROWSERS.includes(s.app) && looksLikeForm(s.title)
  if (!inForm) {
    // Leaving for another app keeps the state for a few minutes, so a quick look elsewhere doesn't forget the form.
    return { state: prev.title !== null && s.at - prev.lastTypedAt > FORM.staleMs ? EMPTY_FORM : prev, offer: false }
  }
  let state: FormState = prev.title === s.title ? prev : { ...EMPTY_FORM, title: s.title }
  if (s.keyIdleS < FORM.typingKeyIdleS) state = { ...state, typed: state.typed + 1, lastTypedAt: s.at }
  const quietFor = s.at - state.lastTypedAt
  if (!state.offered && state.typed >= FORM.typedSamples && quietFor >= FORM.quietMs && quietFor <= FORM.staleMs && s.at - state.lastOfferAt >= FORM_RETRY_MS) return { state: { ...state, lastOfferAt: s.at }, offer: true }
  return { state, offer: false }
}
