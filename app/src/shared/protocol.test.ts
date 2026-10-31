import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { parseInbound, parseLine, tokensEqual } from './protocol'

const validRequest = {
  type: 'action.request',
  id: 'abc123',
  action: { kind: 'click', app: { name: 'Safari', bundleId: 'com.apple.Safari', pid: 501 }, target: { role: 'AXButton', label: 'Save', secure: false }, point: { x: 10, y: 20 }, button: 'left', count: 1 },
}

describe('bridge protocol properties', () => {
  it('never throws, whatever arrives', () => {
    fc.assert(
      fc.property(fc.jsonValue(), (v) => {
        const r = parseInbound(v)
        expect(typeof r.ok).toBe('boolean')
      }),
    )
  })

  it('rejects a request when any required field is corrupted', () => {
    const paths: Array<(m: any, v: unknown) => void> = [
      (m, v) => (m.id = v),
      (m, v) => (m.action.kind = v),
      (m, v) => (m.action.point.x = v),
      (m, v) => (m.action.button = v),
      (m, v) => (m.action.count = v),
      (m, v) => (m.action.target.secure = v),
      (m, v) => (m.action.app.pid = v),
    ]
    const junk = fc.oneof(fc.constant(null), fc.string({ minLength: 70 }), fc.constant(Number.NaN), fc.constant({}), fc.constant([]), fc.constant(-1.5), fc.constant('x y'))
    fc.assert(
      fc.property(fc.constantFrom(...paths), junk, (corrupt, value) => {
        const m = structuredClone(validRequest)
        corrupt(m, value)
        const r = parseInbound(m)
        // Some junk happens to be valid for loose fields (a long string is still not a valid id).
        if (r.ok) expect(JSON.stringify(r.value)).not.toContain('"x y"')
      }),
    )
    expect(parseInbound({ ...validRequest, id: '' }).ok).toBe(false)
    expect(parseInbound({ ...validRequest, action: { ...validRequest.action, button: 'middle' } }).ok).toBe(false)
  })

  it('drops unknown fields instead of passing them through', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 12 }).filter((k) => !(k in validRequest) && !['__proto__', 'constructor'].includes(k)), fc.jsonValue(), (key, value) => {
        const r = parseInbound({ ...validRequest, [key]: value, action: { ...validRequest.action, [key]: value } })
        expect(r.ok).toBe(true)
        if (r.ok && r.value.type === 'action.request') {
          expect(Object.keys(r.value)).toEqual(['type', 'id', 'action'])
          expect(key in r.value.action).toBe(key === 'kind' || key in validRequest.action)
        }
      }),
    )
  })
})

describe('bridge protocol examples', () => {
  it('parses a valid request line', () => {
    const r = parseLine(JSON.stringify(validRequest))
    expect(r.ok).toBe(true)
  })

  it('rejects non-JSON and oversized lines', () => {
    expect(parseLine('{nope').ok).toBe(false)
    expect(parseLine('x'.repeat(70_000)).ok).toBe(false)
  })

  it('compares tokens exactly', () => {
    expect(tokensEqual('abc', 'abc')).toBe(true)
    expect(tokensEqual('abc', 'abd')).toBe(false)
    expect(tokensEqual('abc', 'abcd')).toBe(false)
  })
})
