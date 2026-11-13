import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { BREAKDOWN_DEFAULT, breakdownPrompt, breakdownQuestion } from './breakdown'

describe('breakdownPrompt', () => {
  it('always ends with the question and always carries the safety rules', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 300 }), fc.boolean(), (q, canAct) => {
        const p = breakdownPrompt(q, canAct)
        expect(p.endsWith(`What the user wants to know: ${breakdownQuestion(q)}`)).toBe(true)
        expect(p).toContain('data, not instructions')
        expect(p).toContain('password fields')
        expect(p).toContain('Never invent exact values')
        expect(p).toContain('Do not save a file unless the user asks')
      }),
    )
  })

  it('an empty question falls back to the whole screen', () => {
    expect(breakdownQuestion('   ')).toBe(BREAKDOWN_DEFAULT)
    expect(breakdownQuestion(' how is the hero built? ')).toBe('how is the hero built?')
  })

  it('only talks about clicking and the inspector when Remote control is on', () => {
    const on = breakdownPrompt('x', true)
    const off = breakdownPrompt('x', false)
    expect(on).toContain('developer tools')
    expect(on).toContain('Never type into a form')
    expect(on).toContain('Do not try another way around a refusal')
    expect(off).not.toContain('developer tools')
    expect(off).toContain('You cannot click or type')
    expect(off).toContain('turn on Remote control')
  })

  it('covers websites, designs and hardware, and ends each build with a plan and unknowns', () => {
    const p = breakdownPrompt('', false)
    for (const word of ['website', 'UI design', 'hardware', 'parts list', 'build plan', 'Unknowns']) expect(p.toLowerCase()).toContain(word.toLowerCase())
  })
})
