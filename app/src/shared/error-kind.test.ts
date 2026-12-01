import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { ERROR_WORDS, errorKindOf } from './error-kind'

describe('errorKindOf', () => {
  it('says nothing for pages that only mention errors (bug condition)', () => {
    expect(errorKindOf('Error handling in JavaScript – MDN Web Docs')).toBeNull()
    expect(errorKindOf('Error - Google Search')).toBeNull()
    expect(errorKindOf('Errors and exceptions in Python')).toBeNull()
    expect(errorKindOf('error')).toBeNull()
    expect(errorKindOf(null)).toBeNull()
  })

  it('names specific errors in its own words', () => {
    expect(errorKindOf('404 Not Found')?.words).toBe('a page not found (404) error')
    expect(errorKindOf('502 Bad Gateway')?.words).toBe('a bad gateway (502) error')
    expect(errorKindOf('localhost — This site can’t be reached')?.words).toBe('a connection error')
    expect(errorKindOf('ERR_CONNECTION_REFUSED')?.words).toBe('a connection error')
    expect(errorKindOf("TypeError: Cannot read properties of undefined (reading 'x')")?.words).toBe('a TypeError')
    expect(errorKindOf('Traceback (most recent call last):')?.words).toBe('a Python traceback')
    expect(errorKindOf('Error: ENOENT: no such file or directory')?.words).toBe('an ENOENT error (file not found)')
    expect(errorKindOf('CI · Build failed · repo')?.words).toBe('a failed build or test run')
  })

  it('a number that only looks like a status code is not one', () => {
    expect(errorKindOf('Top 500 songs of all time')).toBeNull()
    expect(errorKindOf('Order #4041 · Shop')).toBeNull()
  })

  it('only ever returns words from its own list', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 120 }), fc.constantFrom('', '404 not found', 'TypeError', 'ECONNREFUSED', 'build failed'), (noise, phrase) => {
        const k = errorKindOf(`${noise} ${phrase}`)
        return k === null || ERROR_WORDS.has(k.words)
      }),
    )
  })

  it('text with no known error is null', () => {
    const words = fc.constantFrom('error', 'handling', 'guide', 'docs', 'my', 'page', 'how', 'to', 'fix', 'errors', 'the', 'app')
    fc.assert(fc.property(fc.array(words, { maxLength: 10 }), (ws) => errorKindOf(ws.join(' ')) === null))
  })
})
