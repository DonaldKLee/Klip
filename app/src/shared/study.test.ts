import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { DEFAULT_POLICY, evaluate } from './policy'
import { STUDY_SECONDS, isStudySeconds, studyPlan, studyPrompt } from './study'

const seconds = fc.constantFrom(...STUDY_SECONDS)

describe('study plan', () => {
  it('always fits the policy caps, so a study is never denied for its size', () => {
    fc.assert(
      fc.property(seconds, (s) => {
        const p = studyPlan(s)
        expect(p.frames).toBeLessThanOrEqual(DEFAULT_POLICY.limits.maxWatchFrames)
        expect(p.seconds).toBeLessThanOrEqual(DEFAULT_POLICY.limits.maxWatchSeconds)
        const v = evaluate({ kind: 'watch', app: null, frames: p.frames, seconds: p.seconds }, DEFAULT_POLICY, { taskActive: true, actionsThisTask: 0, taskStartedAt: 0, now: 1, consecutiveErrors: 0, sendsThisTask: 0, selfPids: [], mode: 'ask_every', desktopBusy: false, observeOnly: true })
        expect(v.decision).toBe('allow')
      }),
    )
  })

  it('only the offered durations are accepted', () => {
    fc.assert(
      fc.property(fc.anything(), (v) => {
        expect(isStudySeconds(v)).toBe(typeof v === 'number' && [15, 30, 60].includes(v))
      }),
    )
  })

  it('the prompt states the frame count, the gap and that there is no sound, and keeps the user last', () => {
    fc.assert(
      fc.property(seconds, fc.string({ maxLength: 200 }), (s, q) => {
        const p = studyPlan(s)
        const text = studyPrompt(q, s)
        expect(text).toContain(`frames=${p.frames} and seconds=${p.seconds}`)
        expect(text).toContain(`${p.gapSeconds} seconds apart`)
        expect(text).toMatch(/no sound/)
        expect(text.endsWith(`What the user wants to learn: ${q}`)).toBe(true)
      }),
    )
  })
})
