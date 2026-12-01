import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { hideOnBlur } from './quickbar-blur'

describe('hideOnBlur', () => {
  it('stays open only while a ghost holds the desktop', () => {
    expect(hideOnBlur(true)).toBe(false)
    expect(hideOnBlur(false)).toBe(true)
  })

  it('is exactly "hide unless held"', () => {
    fc.assert(fc.property(fc.boolean(), (held) => hideOnBlur(held) === !held))
  })
})
