import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { clip, collapseRepeats, estimateTokens, fitTokens, keepAround, redactSecrets, stripNoise, truncateMiddle } from './text-budget'

describe('clip', () => {
  it('leaves short text alone and marks a cut', () => {
    expect(clip('hello', 10)).toBe('hello')
    expect(clip('hello world', 6)).toBe('hello…')
    expect(clip('abc', 0)).toBe('')
  })
  it('never exceeds max', () => {
    fc.assert(fc.property(fc.string(), fc.integer({ min: 0, max: 50 }), (s, n) => clip(s, n).length <= Math.max(n, 0)))
  })
})

describe('stripNoise', () => {
  it('drops colour codes, control characters and extra blank lines', () => {
    expect(stripNoise('\u001b[31mred\u001b[0m  \n\n\n\nnext\u0007')).toBe('red\n\nnext')
  })
  it('replaces long blobs with a marker', () => {
    expect(stripNoise(`a ${'A'.repeat(300)} b`)).toBe('a [blob 300 chars] b')
  })
})

describe('collapseRepeats', () => {
  it('counts identical consecutive lines', () => {
    expect(collapseRepeats('a\na\na\nb')).toBe('a (x3)\nb')
  })
  it('keeps blank lines and non-adjacent repeats', () => {
    expect(collapseRepeats('a\n\n\na')).toBe('a\n\n\na')
  })
  it('is the identity when nothing repeats', () => {
    fc.assert(
      fc.property(fc.uniqueArray(fc.string({ minLength: 1 }).filter((s) => !s.includes('\n')), { maxLength: 8 }), (lines) => {
        const t = lines.join('\n')
        expect(collapseRepeats(t)).toBe(t)
      }),
    )
  })
})

describe('truncateMiddle', () => {
  it('keeps both ends and never exceeds max', () => {
    const t = 'START' + 'x'.repeat(500) + 'END'
    const r = truncateMiddle(t, 120)
    expect(r.length).toBeLessThanOrEqual(120)
    expect(r.startsWith('START')).toBe(true)
    expect(r.endsWith('END')).toBe(true)
    expect(r).toContain('chars cut')
  })
  it('bounds length for any input', () => {
    fc.assert(fc.property(fc.string({ maxLength: 400 }), fc.integer({ min: 0, max: 200 }), (s, n) => truncateMiddle(s, n).length <= Math.max(n, s.length <= n ? s.length : 0)))
  })
})

describe('keepAround', () => {
  it('keeps matches with context and marks the gaps', () => {
    const t = ['a', 'b', 'c', 'ERROR x', 'd', 'e', 'f', 'g'].join('\n')
    expect(keepAround(t, /ERROR/, 1)).toBe(['[… 2 lines …]', 'c', 'ERROR x', 'd', '[… 3 lines …]'].join('\n'))
  })
})

describe('redactSecrets', () => {
  it('hides keys, tokens and password assignments', () => {
    const out = redactSecrets('key sk-abcdefghijklmnop1234 token ghp_' + 'a'.repeat(36) + ' password=hunter2 AKIAABCDEFGHIJKLMNOP')
    expect(out).not.toMatch(/sk-abc|ghp_|hunter2|AKIA/)
    expect(out).toContain('password=[hidden]')
  })
  it('hides card-like numbers but not short numbers', () => {
    expect(redactSecrets('card 4111 1111 1111 1111 ok')).toBe('card [number] ok')
    expect(redactSecrets('room 12345')).toBe('room 12345')
  })
})

describe('fitTokens', () => {
  it('stays within the budget', () => {
    const noisy = ('line of text\n'.repeat(50) + 'unique ' + 'z '.repeat(2000)).trim()
    const out = fitTokens(noisy, 100)
    expect(estimateTokens(out)).toBeLessThanOrEqual(100)
  })
  it('redacts before it cuts', () => {
    expect(fitTokens('password=hunter2', 50)).toBe('password=[hidden]')
  })
})
