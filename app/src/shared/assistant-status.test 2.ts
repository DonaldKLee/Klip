import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { assistantStatus, heldWords, worthSaying, type HeldWhy, type StatusInput } from './assistant-status'

const base: StatusInput = { on: true, sensing: true, problem: null, lastSampleAt: 99_000, now: 100_000, accessibility: true, state: 'active', heldBack: null }
const WHYS: HeldWhy[] = ['paused', 'study', 'focus_session', 'meeting', 'away', 'unknown', 'busy', 'quiet_hours', 'grace', 'quiet_day', 'wrong_time', 'budget', 'typing']

describe('assistant status', () => {
  it('says nothing while the assistant is off', () => {
    expect(assistantStatus({ ...base, on: false })).toBeNull()
  })

  it('names what is broken before anything else', () => {
    expect(assistantStatus({ ...base, problem: 'Sensors stopped.' })).toMatchObject({ tone: 'warn', line: 'Sensors stopped.' })
    expect(assistantStatus({ ...base, accessibility: false })?.line).toMatch(/Accessibility/)
    expect(assistantStatus({ ...base, sensing: false })?.tone).toBe('warn')
    expect(assistantStatus({ ...base, lastSampleAt: null })?.tone).toBe('warn')
    expect(assistantStatus({ ...base, lastSampleAt: 50_000 })?.line).toMatch(/no reading/)
  })

  it('is healthy and listening otherwise, with the last thing it held back', () => {
    expect(assistantStatus(base)).toEqual({ tone: 'ok', line: 'Listening.', held: null })
    const s = assistantStatus({ ...base, now: 100_000 + 4 * 60_000, lastSampleAt: 100_000 + 4 * 60_000 - 1000, heldBack: { name: 'Unfinished form', why: 'busy', at: 100_000 } })
    expect(s?.held).toBe('Last held back: Unfinished form, because your screen was busy (full screen, a call, a task, or another bubble) (4 minutes ago).')
  })

  it('forgets a held-back suggestion after half an hour', () => {
    const s = assistantStatus({ ...base, now: 100_000 + 31 * 60_000, lastSampleAt: 100_000 + 31 * 60_000 - 1000, heldBack: { name: 'X', why: 'busy', at: 100_000 } })
    expect(s?.held).toBeNull()
  })

  it('every reason has words, and a user’s own choices are not explained (property)', () => {
    for (const w of WHYS) expect(heldWords(w).length).toBeGreaterThan(3)
    for (const own of ['off', 'group_off', 'no_session', 'snoozed', 'cooldown']) expect(worthSaying(own)).toBe(false)
    fc.assert(
      fc.property(fc.string(), (why) => {
        expect(worthSaying(why)).toBe(WHYS.includes(why as HeldWhy))
      }),
    )
  })
})
