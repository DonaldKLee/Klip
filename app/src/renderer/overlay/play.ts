/**
 * Idle play: ghosts that have nothing to do drift around their resting spot and now and
 * then visit each other. Only ghosts whose status is `idle` play, and a ghost that gets
 * work leaves play at once, so motion during work still means real work (tenet 1).
 * Pure functions; Overlay.tsx runs the clock.
 */

import type { Pos } from './motion'

export type Emote = 'chat' | 'heart' | 'boo' | 'startle'

export interface PlayState {
  /** Offset from the ghost's home, in points. */
  offset: Pos
  emote: Emote | null
  /** Who the ghost is visiting, if anyone. */
  partner: string | null
}

export const REST: PlayState = { offset: { x: 0, y: 0 }, emote: null, partner: null }

export interface Player {
  id: string
  home: Pos
}

const DRIFT_RADIUS = 80
const VISIT_GAP = 78

/**
 * Next play beat for the idle ghosts. `rand` returns [0, 1). Returns new states only for
 * the ghosts that change this beat.
 */
export function nextBeat(players: readonly Player[], current: Readonly<Record<string, PlayState>>, rand: () => number): Record<string, PlayState> {
  const out: Record<string, PlayState> = {}
  if (players.length === 0) return out
  // Anyone mid-visit or showing an emote goes back home first.
  const busy = players.filter((p) => {
    const s = current[p.id]
    return s && (s.partner !== null || s.emote !== null)
  })
  if (busy.length > 0) {
    for (const p of busy) out[p.id] = REST
    return out
  }

  const roll = rand()
  if (players.length >= 2 && roll < 0.45) {
    // A visit: the visitor floats over beside its friend and they say something.
    const a = players[Math.floor(rand() * players.length)]!
    const others = players.filter((p) => p.id !== a.id)
    const b = others[Math.floor(rand() * others.length)]!
    const side = a.home.x < b.home.x ? -1 : 1
    const offset = { x: b.home.x + side * VISIT_GAP - a.home.x, y: b.home.y - a.home.y - 6 }
    const kind = rand()
    const [ea, eb]: [Emote, Emote] = kind < 0.45 ? ['chat', 'chat'] : kind < 0.75 ? ['heart', 'chat'] : ['boo', 'startle']
    out[a.id] = { offset, emote: ea, partner: b.id }
    out[b.id] = { offset: current[b.id]?.offset ?? REST.offset, emote: eb, partner: a.id }
    return out
  }

  // A drift: one ghost wanders a little way from home.
  const p = players[Math.floor(rand() * players.length)]!
  const angle = rand() * Math.PI * 2
  const r = DRIFT_RADIUS * (0.4 + rand() * 0.6)
  out[p.id] = { offset: { x: Math.cos(angle) * r, y: Math.sin(angle) * r * 0.6 - 10 }, emote: null, partner: null }
  return out
}

/** Seconds until the next beat: unhurried, and a little irregular. */
export function beatDelayMs(rand: () => number): number {
  return 3800 + rand() * 4200
}
