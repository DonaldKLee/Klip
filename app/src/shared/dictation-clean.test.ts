import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { acceptTidy, tidyTranscript } from './dictation-clean'

describe('tidyTranscript', () => {
  it.each([
    ['um so can you uh open the the calendar', 'Can you open the calendar'],
    ['okay so, you know, send it to Sam', 'Send it to Sam'],
    ['hmm I I think it works', 'I think it works'],
    ['I like this one', 'I like this one'],
    ['you know what I mean', 'You know what I mean'],
    ['call 1 1 and wait', 'Call 1 1 and wait'],
    ['um', ''],
    ['', ''],
  ])('%s', (input, out) => expect(tidyTranscript(input)).toBe(out))

  it('only removes words: nothing is added', () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom('um', 'the', 'open', 'uh', 'file', 'send', 'it', 'Sam', 'you know,'), { maxLength: 12 }), (w) => {
        const out = tidyTranscript(w.join(' ')).toLowerCase().replace(/[^a-z ]/g, '').split(' ').filter(Boolean)
        const inp = new Set(w.join(' ').toLowerCase().replace(/[^a-z ]/g, '').split(' '))
        expect(out.every((x) => inp.has(x))).toBe(true)
      }),
    )
  })
})

describe('acceptTidy', () => {
  const original = 'Can you open the calendar and add lunch with Sam on Friday'
  it('takes a plausible polish', () => expect(acceptTidy(original, 'Can you open the calendar and add lunch with Sam on Friday?')).toBe('Can you open the calendar and add lunch with Sam on Friday?'))
  it('rejects an answer, a list, a runaway or a stub', () => {
    expect(acceptTidy(original, 'Sure, I opened the calendar for you.')).toBeNull()
    expect(acceptTidy(original, 'Open calendar\nAdd lunch')).toBeNull()
    expect(acceptTidy(original, original.repeat(3))).toBeNull()
    expect(acceptTidy(original, 'Open.')).toBeNull()
    expect(acceptTidy(original, '')).toBeNull()
  })
})
