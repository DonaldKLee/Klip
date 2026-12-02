import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { DEFAULT_HIDE_FROM_CAPTURE, parseHideFromCapture } from './capture'

describe('hide from capture', () => {
  it('defaults to hidden', () => {
    expect(DEFAULT_HIDE_FROM_CAPTURE).toBe(true)
  })

  it('reads the saved value safely: hidden unless exactly false', () => {
    expect(parseHideFromCapture(undefined)).toBe(true)
    expect(parseHideFromCapture(null)).toBe(true)
    expect(parseHideFromCapture(true)).toBe(true)
    expect(parseHideFromCapture('false')).toBe(true)
    expect(parseHideFromCapture(0)).toBe(true)
    expect(parseHideFromCapture(false)).toBe(false)
  })

  it('only the boolean false turns it off (property)', () => {
    fc.assert(
      fc.property(fc.anything(), (raw) => {
        expect(parseHideFromCapture(raw)).toBe(raw !== false)
      }),
    )
  })
})
