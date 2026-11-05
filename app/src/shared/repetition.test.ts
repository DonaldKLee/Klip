import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { COPY_LOOP, EMPTY_COPY_LOOP, showName, stepCopyLoop, type CopyLoop, type CopyLoopState, type LoopApp } from './repetition'

const PREVIEW: LoopApp = { bundleId: 'com.apple.Preview', name: 'Preview' }
const SAFARI: LoopApp = { bundleId: 'com.apple.Safari', name: 'Safari' }
const NOTES: LoopApp = { bundleId: 'com.apple.Notes', name: 'Notes' }

/** Runs samples 2 s apart; returns every loop reported and the last state. */
function run(steps: { app: LoopApp | null; copy?: boolean }[], start = 0, ignore?: ReadonlySet<string>) {
  let state: CopyLoopState = EMPTY_COPY_LOOP
  let count = 100
  const loops: CopyLoop[] = []
  steps.forEach((s, i) => {
    if (s.copy) count++
    const r = stepCopyLoop(state, { at: start + i * 2000, app: s.app, copies: count }, ignore)
    state = r.state
    if (r.loop) loops.push(r.loop)
  })
  return { loops, state }
}

/** One round: copy in `from`, switch to `to` (to paste), come back. */
const round = (from: LoopApp, to: LoopApp) => [{ app: from, copy: true }, { app: to }, { app: from }]

describe('copy-and-switch loops', () => {
  it('four rounds from Preview into Safari is a loop, reported once', () => {
    const { loops } = run([{ app: PREVIEW }, ...Array.from({ length: 4 }, () => round(PREVIEW, SAFARI)).flat()])
    expect(loops).toEqual([{ from: PREVIEW, to: SAFARI, rounds: 4 }])
  })

  it('three rounds is not enough, and a fifth round right after a report starts a new count', () => {
    expect(run([{ app: PREVIEW }, ...Array.from({ length: 3 }, () => round(PREVIEW, SAFARI)).flat()]).loops).toEqual([])
    expect(run([{ app: PREVIEW }, ...Array.from({ length: 5 }, () => round(PREVIEW, SAFARI)).flat()]).loops).toHaveLength(1)
  })

  it('switching without copying, or copying without switching, is not a loop', () => {
    expect(run(Array.from({ length: 20 }, (_, i) => ({ app: i % 2 ? SAFARI : PREVIEW }))).loops).toEqual([])
    expect(run(Array.from({ length: 20 }, () => ({ app: PREVIEW, copy: true }))).loops).toEqual([])
  })

  it('rounds spread over more than five minutes do not add up', () => {
    // 3 samples per round, 2 s each, with a long pause after every round.
    let state: CopyLoopState = EMPTY_COPY_LOOP
    let count = 0
    let at = 0
    let loops = 0
    for (let r = 0; r < 8; r++) {
      for (const s of round(PREVIEW, SAFARI)) {
        if (s.copy) count++
        const out = stepCopyLoop(state, { at, app: s.app, copies: count })
        state = out.state
        if (out.loop) loops++
        at += 2000
      }
      at += 2 * 60_000
    }
    expect(loops).toBe(0)
  })

  it('a blocked app (a password manager) never takes part', () => {
    const vault: LoopApp = { bundleId: 'com.1password.1password', name: '1Password' }
    const steps = [{ app: vault }, ...Array.from({ length: 6 }, () => round(vault, SAFARI)).flat()]
    expect(run(steps, 0, new Set([vault.bundleId])).loops).toEqual([])
  })

  it('a counter that goes down (a restart) is a new baseline, not a copy', () => {
    let s = stepCopyLoop(EMPTY_COPY_LOOP, { at: 0, app: PREVIEW, copies: 500 }).state
    s = stepCopyLoop(s, { at: 2000, app: PREVIEW, copies: 3 }).state
    expect(s.trail.filter((m) => m.kind === 'copy')).toEqual([])
    expect(s.count).toBe(3)
  })

  it('an unknown counter changes nothing', () => {
    const s = stepCopyLoop({ ...EMPTY_COPY_LOOP, count: 9 }, { at: 0, app: PREVIEW, copies: null }).state
    expect(s.count).toBe(9)
  })

  it('never reports fewer rounds than needed, and the trail stays bounded', () => {
    const app = fc.constantFrom<LoopApp | null>(PREVIEW, SAFARI, NOTES, null)
    fc.assert(
      fc.property(fc.array(fc.record({ app, copy: fc.boolean() }), { maxLength: 400 }), (steps) => {
        const { loops, state } = run(steps)
        for (const l of loops) {
          expect(l.rounds).toBeGreaterThanOrEqual(COPY_LOOP.rounds)
          expect(l.from.bundleId).not.toBe(l.to.bundleId)
        }
        expect(state.trail.length).toBeLessThanOrEqual(COPY_LOOP.maxTrail)
      }),
    )
  })
})

describe('app names in bubbles', () => {
  it('keeps ordinary names and strips anything else', () => {
    expect(showName('Preview')).toBe('Preview')
    expect(showName('Google Chrome')).toBe('Google Chrome')
    expect(showName('Notes\u0000 {evil} <b>')).toBe('Notes evil b')
    expect(showName('')).toBe('another app')
    expect(showName('x'.repeat(80))).toHaveLength(32)
  })
})
