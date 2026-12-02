/**
 * One source of truth for a Klip's status word, its corner badge, and whether its name tag shows.
 * Pure: the overlay, the panel and the quick bar all read from here, so they never disagree.
 * Tenet 1: every status is derived from real runtime state (ghost status, action in flight,
 * streaming reply, mood), never decoration.
 */

import type { GhostStatus } from './ghost-state'
import type { Mood } from './usage'

export type TagStatus =
  | 'ready'
  | 'looking'
  | 'moving'
  | 'acting'
  | 'typing'
  | 'asking'
  | 'chatting'
  | 'thinking'
  | 'napping'
  | 'done'
  | 'stopped'
  | 'error'
  | 'setup'

export type TagBadge = 'live' | 'ask' | 'look' | 'done' | 'stop' | null

/** The words shown on the name tag, the panel and the quick bar. One map, everywhere. */
export const TAG_WORDS: Record<TagStatus, string> = {
  ready: 'Ready',
  looking: 'Looking',
  moving: 'Moving',
  acting: 'Using your mouse',
  typing: 'Typing',
  asking: 'Needs you',
  chatting: 'Chatting',
  thinking: 'Thinking',
  napping: 'Napping',
  done: 'Done',
  stopped: 'Stopped',
  error: 'Hit a problem',
  setup: 'Needs setup',
}

/** How long the corner badge lingers after a task finishes or is stopped. */
export const TAG_LINGER_MS = 8000

export interface TagInput {
  status: GhostStatus
  /** The kind of action in flight (`type`, `keys`, `click`, …), or null. */
  actionKind: string | null
  /** The last ghost message is a streaming text reply, with no desktop action in flight. */
  streaming: boolean
  mood: Mood
}

/**
 * Map the live ghost state to one status word. Total over every GhostStatus, so the switch
 * has no default: TypeScript's exhaustiveness check keeps it complete if GhostStatus grows.
 */
export function tagStatus(i: TagInput): TagStatus {
  switch (i.status) {
    case 'asking':
      return 'asking'
    case 'acting':
      return i.actionKind === 'type' || i.actionKind === 'keys' ? 'typing' : 'acting'
    case 'moving':
      return 'moving'
    case 'observing':
      return 'looking'
    case 'thinking':
      return i.streaming ? 'chatting' : 'thinking'
    case 'done':
      return 'done'
    case 'aborted':
      return 'stopped'
    case 'error':
      return 'error'
    case 'offline':
      return 'setup'
    case 'idle':
      return i.mood === 'sleeping' ? 'napping' : 'ready'
  }
}

/** The corner badge for a status, or null when none should show. */
export function tagBadge(s: TagStatus): TagBadge {
  if (s === 'acting' || s === 'typing' || s === 'moving') return 'live'
  if (s === 'asking') return 'ask'
  if (s === 'looking') return 'look'
  if (s === 'done') return 'done'
  if (s === 'stopped') return 'stop'
  return null
}

export interface TagVisibleInput {
  /** The Klip is out of its dock: following an action target or perched at its work. */
  away: boolean
  /** The user is dragging the Klip. */
  dragging: boolean
}

/**
 * The name tag shows only while a Klip is out of its dock (moving/working) or being dragged.
 * Docked — at home, arrived, tucked or not — is always silent, including on hover.
 */
export function tagVisible(i: TagVisibleInput): boolean {
  return i.away || i.dragging
}

/**
 * The badge lingers after a task ends. Given the previous and next status and the clock,
 * return when the lingering badge should stop showing, or null when there is nothing to linger.
 * Pure, so the overlay's timer logic is testable.
 */
export function lingerUntil(prev: TagStatus, next: TagStatus, now: number): number | null {
  const ended = (next === 'done' || next === 'stopped') && prev !== next
  return ended ? now + TAG_LINGER_MS : null
}
