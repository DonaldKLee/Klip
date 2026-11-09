/**
 * When an idle ghost may stroll, and where (docs/12-proactive-settings-and-motion.md,
 * section 6). Tenet 1 lets idle ghosts play and makes them stop the moment they get work,
 * and motion at the edge of your eye is the easiest thing to find distracting, so a stroll
 * needs everything to be calm: nothing happening on any ghost, nobody typing or moving the
 * mouse, and a fresh read of the screen to prove it. With no read it fails closed.
 * Pure: main decides whether, the overlay picks the waypoints.
 */

import type { ActivityState } from './activity'
import type { Wander } from './nudge'

/** Nothing from the keyboard, mouse or trackpad for this long. */
export const AMBIENT_MIN_IDLE_S = 20

/** States where a slow walk at the screen's edge costs nothing: not focused, not in a call, not away. */
const CALM_STATES: readonly ActivityState[] = ['active', 'idle', 'distracted', 'winding_down']

/** A calm walking pace, in points per millisecond (40 per second). */
export const STROLL_SPEED = 0.04

export interface AmbientFacts {
  level: Wander
  /** A fresh read of the screen is coming in (proactive mode is on). */
  sensing: boolean
  state: ActivityState
  fullScreen: boolean
  inCall: boolean
  /** Seconds since any input at all. */
  idleS: number
  /** Any ghost has a task. */
  working: boolean
  /** Any ghost is asking for approval. */
  asking: boolean
  /** A tip is showing, or waiting for the user's direction. */
  tipping: boolean
  /** Any ghost has a reply the user hasn't read. */
  unread: boolean
}

export function ambientAllowed(f: AmbientFacts): boolean {
  if (f.level === 'off' || !f.sensing) return false
  if (f.working || f.asking || f.tipping || f.unread) return false
  if (f.fullScreen || f.inCall) return false
  if (!CALM_STATES.includes(f.state)) return false
  return f.idleS >= AMBIENT_MIN_IDLE_S
}

/** Minutes between strolls. `r` is a random number in [0, 1). */
export function nextStrollDelayMs(level: Wander, r: number): number {
  const [lo, hi] = level === 'playful' ? [1, 3] : [4, 8]
  return Math.round((lo + (hi - lo) * clamp01(r)) * 60_000)
}

export interface Pt {
  x: number
  y: number
}
interface Box {
  x: number
  y: number
  width: number
  height: number
}

/** How far up from the dock a stroll may go, and how much of the display's width it may cover. */
export const STROLL_RISE = 120
export const STROLL_REACH = 0.4
const EDGE = 12

/**
 * Where to stroll to: along the bottom strip, inward from the dock, never past 40% of the
 * display's width from where it started, so never across the middle of the screen.
 */
export function pickStroll(home: Pt, area: Box, size: number, r1: number, r2: number): Pt {
  const inward = home.x + size / 2 < area.x + area.width / 2 ? 1 : -1
  const dx = inward * (0.15 + 0.25 * clamp01(r1)) * area.width
  const x = Math.min(area.x + area.width - size - EDGE, Math.max(area.x + EDGE, home.x + dx))
  const y = Math.min(area.y + area.height - size - EDGE, Math.max(area.y + EDGE, home.y - STROLL_RISE * clamp01(r2)))
  return { x, y }
}

/** How long a walk between two points takes at a calm pace, at least a couple of seconds. */
export function strollMs(from: Pt, to: Pt): number {
  return Math.round(Math.min(20_000, Math.max(2_000, Math.hypot(to.x - from.x, to.y - from.y) / STROLL_SPEED)))
}

function clamp01(n: number): number {
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0
}
