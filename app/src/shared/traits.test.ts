import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { GENERAL, MAX_TRAITS, PACES, TRAITS, parsePersonality, personalityLabel, personalityPrompt, toggleTrait, type TraitId } from './traits'

const traitArb = fc.constantFrom(...TRAITS.map((t) => t.id))

describe('trait properties', () => {
  it('any sequence of toggles keeps a valid personality', () => {
    fc.assert(
      fc.property(fc.array(traitArb, { maxLength: 30 }), (ids) => {
        let p = GENERAL
        for (const id of ids) p = toggleTrait(p, id)
        expect(p.traits.length).toBeLessThanOrEqual(MAX_TRAITS)
        expect(new Set(p.traits).size).toBe(p.traits.length)
        expect(p.traits.includes('thrifty') && p.traits.includes('curious')).toBe(false)
        expect(parsePersonality(p)).toEqual(p)
      }),
    )
  })

  it('parsing untrusted input always gives a valid personality', () => {
    fc.assert(
      fc.property(fc.anything(), (v) => {
        const p = parsePersonality(v)
        expect(p.pace === null || PACES.some((x) => x.id === p.pace)).toBe(true)
        expect(p.traits.length).toBeLessThanOrEqual(MAX_TRAITS)
        expect(p.traits.every((t) => TRAITS.some((x) => x.id === t))).toBe(true)
      }),
    )
  })
})

describe('trait examples', () => {
  it('General adds nothing to the prompt', () => {
    expect(personalityPrompt(GENERAL)).toBe('')
    expect(personalityLabel(GENERAL)).toBe('General')
  })

  it('turning on an opposite drops the other', () => {
    const p = toggleTrait(toggleTrait(GENERAL, 'thrifty'), 'curious')
    expect(p.traits).toEqual(['curious'])
  })

  it('a fourth trait pushes out the oldest', () => {
    const ids: TraitId[] = ['blunt', 'picky', 'creative', 'thorough']
    const p = ids.reduce(toggleTrait, GENERAL)
    expect(p.traits).toEqual(['picky', 'creative', 'thorough'])
  })

  it('labels and prompts name the pace and traits', () => {
    const p = parsePersonality({ pace: 'deep', traits: ['thrifty', 'blunt', 'bogus'] })
    expect(personalityLabel(p)).toBe('Smartest · Thrifty · Blunt')
    expect(personalityPrompt(p)).toContain('fewest tool calls')
    expect(personalityPrompt(p)).toContain('never overrides the safety rules')
  })
})
