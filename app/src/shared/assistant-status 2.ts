/**
 * "Why is it quiet?" in plain words. A proactive assistant that says nothing looks the same
 * whether it is working as designed (full screen, a call, today's limit used up) or broken
 * (no Accessibility, no readings), so Settings says which one it is. Pure.
 */

import type { ActivityState } from './activity'

/** The reasons nudge.ts gives for holding a suggestion back, and the one the pause gate adds. */
export type HeldWhy = 'paused' | 'study' | 'focus_session' | 'meeting' | 'away' | 'unknown' | 'busy' | 'quiet_hours' | 'grace' | 'quiet_day' | 'wrong_time' | 'budget' | 'typing'


export interface HeldBack {
  name: string
  why: HeldWhy
  at: number
}

const WORDS: Record<HeldWhy, string> = {
  paused: 'you paused it',
  study: 'study mode is on',
  focus_session: 'a focus session is running',
  meeting: 'you were in a meeting',
  away: 'you were away',
  unknown: 'Klip could not tell what you were doing',
  busy: 'your screen was busy (full screen, a call, a task, or another bubble)',
  quiet_hours: 'it was quiet hours',
  grace: 'it waits a while after a “Not now” or after your Mac wakes',
  quiet_day: 'you turned most tips down today',
  wrong_time: 'you usually say “Not now” at this time of day',
  budget: 'today’s limit was used up',
  typing: 'you were typing, and it waits for a pause',
}

export function heldWords(why: HeldWhy): string {
  return WORDS[why]
}

/**
 * Whether a reason from allowNudge is one to explain. The user's own choices (a tip or group
 * switched off, a snooze) and ordinary pacing (a cooldown) are not: only reasons with words are.
 */
export function worthSaying(why: string): why is HeldWhy {
  return Object.prototype.hasOwnProperty.call(WORDS, why)
}

export interface StatusInput {
  on: boolean
  sensing: boolean
  problem: string | null
  lastSampleAt: number | null
  now: number
  /** null: not read yet. */
  accessibility: boolean | null
  state: ActivityState
  heldBack: HeldBack | null
}

export interface AssistantStatus {
  tone: 'ok' | 'warn'
  line: string
  /** What it last held back and why, if that was recent. */
  held: string | null
}

const FRESH_MS = 15_000
const HELD_FOR_MS = 30 * 60_000

function ago(ms: number): string {
  const m = Math.round(ms / 60_000)
  return m < 1 ? 'just now' : m === 1 ? '1 minute ago' : `${m} minutes ago`
}

/** Null while the assistant is off: there is nothing to explain. */
export function assistantStatus(i: StatusInput): AssistantStatus | null {
  if (!i.on) return null
  if (i.problem) return { tone: 'warn', line: i.problem, held: null }
  if (i.accessibility === false) return { tone: 'warn', line: 'Accessibility is off, so Klip can’t tell which window is open. Allow it under This Mac.', held: null }
  if (!i.sensing || i.lastSampleAt === null) return { tone: 'warn', line: 'Klip hasn’t started watching yet. This can take a few seconds after switching on.', held: null }
  if (i.now - i.lastSampleAt > FRESH_MS) return { tone: 'warn', line: 'Klip has had no reading from your Mac for a moment, so it stays quiet.', held: null }
  const held = i.heldBack && i.now - i.heldBack.at < HELD_FOR_MS ? `Last held back: ${i.heldBack.name}, because ${heldWords(i.heldBack.why)} (${ago(i.now - i.heldBack.at)}).` : null
  return { tone: 'ok', line: 'Listening.', held }
}
