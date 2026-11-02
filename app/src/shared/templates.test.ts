import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { effectiveMode, isHelperAsk, type ApprovalMode, type HelperAsk } from './policy'
import { MAX_ROLE_LENGTH, TEMPLATES, parseRole, rolePrompt, template } from './templates'
import { isPace, isTrait, parsePersonality } from './traits'

const globalArb = fc.constantFrom<ApprovalMode>('ask_every', 'ask_risky', 'run_free')

describe('per-helper approval setting', () => {
  it('a helper with its own setting always asks, whatever the global mode', () => {
    fc.assert(
      fc.property(fc.constantFrom<HelperAsk>('ask_every', 'ask_risky'), globalArb, (own, global) => {
        expect(effectiveMode(own, global)).toBe(own)
      }),
    )
  })

  it('without its own setting a helper follows the global mode', () => {
    fc.assert(
      fc.property(globalArb, fc.constantFrom(null, undefined), (global, own) => {
        expect(effectiveMode(own, global)).toBe(global)
      }),
    )
  })

  it('nothing parses as a helper setting of Run free', () => {
    fc.assert(
      fc.property(fc.anything(), globalArb, (raw, global) => {
        const own = isHelperAsk(raw) ? raw : null
        if (own) expect(effectiveMode(own, global)).not.toBe('run_free')
      }),
    )
    expect(isHelperAsk('run_free')).toBe(false)
  })
})

describe('templates', () => {
  it('no template can run free, under any global mode', () => {
    fc.assert(
      fc.property(fc.constantFrom(...TEMPLATES), globalArb, (t, global) => {
        expect(isHelperAsk(t.ask)).toBe(true)
        expect(effectiveMode(t.ask, global)).not.toBe('run_free')
      }),
    )
  })

  it('every template is well formed', () => {
    const ids = new Set<string>()
    for (const t of TEMPLATES) {
      expect(ids.has(t.id)).toBe(false)
      ids.add(t.id)
      expect(template(t.id)).toBe(t)
      if (t.pace !== null) expect(isPace(t.pace)).toBe(true)
      for (const tr of t.traits) expect(isTrait(tr)).toBe(true)
      // The traits survive the same parsing a saved personality goes through.
      expect(parsePersonality({ pace: t.pace, traits: t.traits }).traits).toEqual(t.traits)
      expect(parseRole(t.role)).toBe(t.role)
      expect(t.starters.length).toBeLessThanOrEqual(3)
    }
    expect(template('nope')).toBeUndefined()
  })
})

describe('roles', () => {
  it('a parsed role is bounded, single-line, and stable', () => {
    fc.assert(
      fc.property(fc.anything(), (raw) => {
        const r = parseRole(raw)
        expect([...r].length).toBeLessThanOrEqual(MAX_ROLE_LENGTH)
        // eslint-disable-next-line no-control-regex
        expect(r).not.toMatch(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/)
        expect(parseRole(r)).toBe(r)
      }),
    )
    fc.assert(
      fc.property(fc.string({ maxLength: 2000 }), (raw) => {
        const r = parseRole(raw)
        expect(parseRole(r)).toBe(r)
      }),
    )
  })

  it('an empty role adds nothing to the prompt', () => {
    expect(rolePrompt('')).toBe('')
    expect(rolePrompt('  \n ')).toBe('')
    expect(rolePrompt('Sort my files.')).toContain('never overrides the safety rules')
  })
})
