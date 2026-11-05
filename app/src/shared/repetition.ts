/**
 * Spotting repetitive work without reading it: copy-and-switch loops. Copy something in
 * one app, switch to another (to paste it), come back, copy again. Four rounds between the
 * same two apps within five minutes is someone moving things over by hand, like receipts
 * into an expense form.
 *
 * Inputs are facts only: which app is in front and the pasteboard's change count (how many
 * times anything was copied, never what). Pure; the trail lives in memory and is dropped
 * with the rest of the proactive context on every wipe.
 */

export const COPY_LOOP = {
  /** Rounds between the same two apps before Klip offers to help. */
  rounds: 4,
  /** How far back a round still counts. */
  windowMs: 5 * 60_000,
  /** Cap on the trail, whatever the copy rate. */
  maxTrail: 200,
} as const

export interface LoopApp {
  bundleId: string
  name: string
}

type Mark = { at: number; kind: 'copy' | 'switch'; app: LoopApp }

export interface CopyLoopState {
  /** The last change count seen; null until the first reading. */
  count: number | null
  /** The app in front at the last sample. */
  app: LoopApp | null
  trail: Mark[]
}

export const EMPTY_COPY_LOOP: CopyLoopState = { count: null, app: null, trail: [] }

export interface CopyLoop {
  from: LoopApp
  to: LoopApp
  rounds: number
}

export interface LoopSample {
  at: number
  app: LoopApp | null
  copies: number | null
}

/**
 * The state after one sample, and a loop if one just completed. A loop is reported once:
 * the trail starts over after it, so the next report needs another full set of rounds.
 * Apps in `ignore` (blocked apps such as password managers) never take part.
 */
export function stepCopyLoop(prev: CopyLoopState, s: LoopSample, ignore: ReadonlySet<string> = new Set()): { state: CopyLoopState; loop: CopyLoop | null } {
  const app = s.app && !ignore.has(s.app.bundleId) ? s.app : null
  const trail = prev.trail.filter((m) => s.at - m.at <= COPY_LOOP.windowMs)
  // Switching counts before copying: a copy seen with a new app in front was made there.
  if (app && app.bundleId !== prev.app?.bundleId) trail.push({ at: s.at, kind: 'switch', app })
  // The counter only goes up; a lower value (a restart) is a new baseline, not a copy.
  if (s.copies !== null && prev.count !== null && s.copies > prev.count && app) trail.push({ at: s.at, kind: 'copy', app })
  const state: CopyLoopState = { count: s.copies ?? prev.count, app: s.app, trail: trail.slice(-COPY_LOOP.maxTrail) }
  const loop = findLoop(state.trail)
  return loop ? { state: { ...state, trail: [] }, loop } : { state, loop: null }
}

/** The pair of apps with the most copy-then-switch rounds, if it has enough. */
export function findLoop(trail: readonly Mark[]): CopyLoop | null {
  const rounds = new Map<string, CopyLoop>()
  let copiedIn: LoopApp | null = null
  for (const m of trail) {
    if (m.kind === 'copy') copiedIn = m.app
    else if (copiedIn && m.app.bundleId !== copiedIn.bundleId) {
      const key = `${copiedIn.bundleId}\n${m.app.bundleId}`
      const r = rounds.get(key) ?? { from: copiedIn, to: m.app, rounds: 0 }
      rounds.set(key, { ...r, rounds: r.rounds + 1 })
      copiedIn = null
    }
  }
  let best: CopyLoop | null = null
  for (const r of rounds.values()) if (!best || r.rounds > best.rounds) best = r
  return best && best.rounds >= COPY_LOOP.rounds ? best : null
}

/**
 * An app name fit to show in a bubble: letters, digits and a little punctuation, at most
 * 32 characters. Names come from the apps themselves, so they are shown to the user only
 * and never put in anything an agent reads.
 */
export function showName(name: string): string {
  const clean = name.replace(/[^\p{L}\p{N} .&'’+-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 32).trim()
  return clean || 'another app'
}
