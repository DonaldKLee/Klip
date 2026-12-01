import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { asksAboutScreen } from './screen-intent'

describe('asksAboutScreen', () => {
  it('is true for the reported questions (bug condition)', () => {
    expect(asksAboutScreen('how do I do this?')).toBe(true)
    expect(asksAboutScreen('What did I do wrong?')).toBe(true)
    expect(asksAboutScreen('what am i doing wrong')).toBe(true)
    expect(asksAboutScreen('why isn’t this working')).toBe(true)
    expect(asksAboutScreen('what does this mean?')).toBe(true)
    expect(asksAboutScreen('what is this?')).toBe(true)
    expect(asksAboutScreen('what should I click next')).toBe(true)
    expect(asksAboutScreen('explain what I’m looking at')).toBe(true)
  })

  it('is false for tasks that only mention this or here (preservation)', () => {
    expect(asksAboutScreen('rename this file to notes.txt')).toBe(false)
    expect(asksAboutScreen('put it here: ~/Desktop')).toBe(false)
    expect(asksAboutScreen('send this to Sam')).toBe(false)
    expect(asksAboutScreen('what is the capital of France')).toBe(false)
    expect(asksAboutScreen('how do I make pancakes')).toBe(false)
    expect(asksAboutScreen('')).toBe(false)
  })

  it('a path or URL makes a screen-sounding question a task', () => {
    expect(asksAboutScreen('what is this https://example.com')).toBe(false)
    expect(asksAboutScreen('how do I fix this in ~/code/app')).toBe(false)
  })

  it('text with none of the screen phrases is never a screen question', () => {
    const words = fc.constantFrom('pancakes', 'weather', 'tomorrow', 'list', 'my', 'the', 'a', 'plan', 'trip', 'budget', 'hello', 'summarize', 'email')
    fc.assert(fc.property(fc.array(words, { maxLength: 12 }), (ws) => !asksAboutScreen(ws.join(' '))))
  })

  it('a screen phrase stays one with neutral words around it', () => {
    const pre = fc.constantFrom('', 'hey', 'ok so', 'quick question,', 'um')
    const ask = fc.constantFrom('how do I do this', 'what did I do wrong', 'what’s wrong here', 'is this right')
    fc.assert(fc.property(pre, ask, (p, a) => asksAboutScreen(`${p} ${a}?`)))
  })
})
