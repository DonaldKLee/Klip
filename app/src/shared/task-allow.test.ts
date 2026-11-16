import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { allowChip, allowPhrase, isAllowKey } from './task-allow'

describe('task allowance words', () => {
  it('names the app and the scope', () => {
    expect(allowPhrase('ask_app', 'Slack')).toBe('Don’t ask again in Slack during this task.')
    expect(allowPhrase('type_newline', 'Slack')).toContain('Return')
    expect(allowChip('ask_app', 'Slack')).toBe('Not asking in Slack')
  })
})

describe('isAllowKey', () => {
  it('accepts rule|bundle and nothing else', () => {
    expect(isAllowKey('ask_app|com.tinyspeck.slackmacgap')).toBe(true)
    for (const bad of ['', 'ask_app', 'Ask|x', 'a|b c', 'a|b|c', 'x'.repeat(201), 42, null, undefined, {}]) expect(isAllowKey(bad)).toBe(false)
  })
  it('property: an accepted key is short, has one bar, and no spaces', () => {
    fc.assert(fc.property(fc.string(), (k) => {
      if (isAllowKey(k)) {
        expect(k.length).toBeLessThanOrEqual(200)
        expect(k.split('|')).toHaveLength(2)
        expect(/\s/.test(k)).toBe(false)
      }
    }))
  })
})
