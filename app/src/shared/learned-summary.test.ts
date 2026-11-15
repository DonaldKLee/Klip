import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import type { LearnedView } from './ipc'
import { SUMMARY_MAX_LINES, summarizeLearned } from './learned-summary'

const view = (id: string, line: string, tapRate: number | null): LearnedView => ({ id, name: id, line, tapRate })

describe('summarizeLearned', () => {
  it('says nothing on a first day', () => {
    expect(summarizeLearned([])).toEqual([])
    expect(summarizeLearned([view('a', 'Shown 2 times, tapped 2.', 100)])).toEqual([])
  })
  it('names the tip tapped most and the tip turned down', () => {
    const lines = summarizeLearned([view('copy', 'Shown 5 times, tapped 4.', 80), view('clip', 'You usually say no to this in the morning.', 10)])
    expect(lines.map((l) => l.id)).toEqual(['copy', 'clip'])
    expect(lines[0]!.text).toContain('tap')
    expect(lines[1]!.text).toContain('say no')
  })
  it('never exceeds three lines and never invents an id', () => {
    const arb = fc.array(
      fc.record({
        id: fc.stringMatching(/^[a-z]{1,6}$/),
        line: fc.oneof(fc.constant('Retired: you said never.'), fc.constant('Resting until 2026-01-01.'), fc.nat(50).map((n) => `Shown ${n} times, tapped 1.`)),
        tapRate: fc.option(fc.integer({ min: 0, max: 100 }), { nil: null }),
      }),
      { maxLength: 20 },
    )
    fc.assert(
      fc.property(arb, (rows) => {
        const learned = rows.map((r) => view(r.id, r.line, r.tapRate))
        const out = summarizeLearned(learned)
        expect(out.length).toBeLessThanOrEqual(SUMMARY_MAX_LINES)
        for (const l of out) expect(l.id === '' || learned.some((x) => x.id === l.id)).toBe(true)
        expect(summarizeLearned(learned)).toEqual(out)
      }),
    )
  })
})
