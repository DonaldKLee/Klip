import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { BUILTIN_RECIPES } from './builtin-recipes'
import { summarize } from './routine-summary'

describe('routine summaries', () => {
  it('never shows a placeholder or braces, for every built-in routine', () => {
    for (const r of BUILTIN_RECIPES) {
      const s = summarize(r)
      expect(s, r.id).not.toMatch(/[{}]/)
      expect(s, r.id).toMatch(/^When |^At |minutes? before/)
      expect(s, r.id).toMatch(/At most every /)
    }
  })

  it('never shows braces for any say text', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 140 }), fc.integer({ min: 5, max: 10080 }), (text, cooldownMin) => {
        const s = summarize({ when: { on: 'copyLoop' }, conditions: [], steps: [{ do: 'say', text }], cooldownMin })
        return !/[{}]/.test(s)
      }),
    )
  })

  it('reads as one plain sentence', () => {
    expect(
      summarize({ when: { on: 'agent', agent: 'any', event: 'stop' }, conditions: [{ if: 'idleAtLeast', seconds: 30 }], steps: [{ do: 'say', text: '{agent} is done.' }], cooldownMin: 15 }),
    ).toBe('When an agent finishes and you’ve been idle 30 seconds, says “Your AI app is done”. At most every 15 minutes.')
  })
})
