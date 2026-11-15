import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { KLIP_NAME, LOOKS, validateName, withPrimary, type LookId } from './ghosts'

type R = { id: number; name: string; look: LookId; primary?: boolean }
const rec = fc.record({ id: fc.nat(), name: fc.constantFrom('Klip', 'klip', 'Boo', 'Wisp', 'Hex'), look: fc.constantFrom(...LOOKS.map((l) => l.id)), primary: fc.option(fc.boolean(), { nil: undefined }) })

describe('withPrimary', () => {
  it('leaves exactly one Klip, first, and no other agent called Klip', () => {
    fc.assert(
      fc.property(fc.array(rec, { minLength: 1, maxLength: 5 }), (rs: R[]) => {
        const out = withPrimary(rs)
        expect(out).toHaveLength(rs.length)
        expect(out.filter((r) => r.primary).length).toBe(1)
        expect(out[0]!.primary).toBe(true)
        expect(out[0]!.name).toBe(KLIP_NAME)
        expect(out.slice(1).some((r) => r.name.toLowerCase() === 'klip')).toBe(false)
        expect(out.map((r) => r.id).sort()).toEqual(rs.map((r) => r.id).sort())
      }),
    )
  })
  it('is stable: applying it twice changes nothing', () => {
    fc.assert(fc.property(fc.array(rec, { minLength: 1, maxLength: 5 }), (rs: R[]) => {
      expect(withPrimary(withPrimary(rs))).toEqual(withPrimary(rs))
    }))
  })
  it('keeps an existing primary and moves it first', () => {
    const out = withPrimary([{ name: 'Boo', look: 'frost' as LookId }, { name: 'Wisp', look: 'mist' as LookId, primary: true }])
    expect(out.map((r) => r.name)).toEqual(['Klip', 'Boo'])
  })
  it('handles no agents', () => expect(withPrimary([])).toEqual([]))
})

describe('validateName and Klip', () => {
  it('rejects renaming Klip, and taking the name Klip', () => {
    expect(validateName('Boo', 'mist', {}, true).ok).toBe(false)
    expect(validateName(' klip ', 'frost', {}).ok).toBe(false)
    expect(validateName('Boo', 'frost', {}).ok).toBe(true)
  })
})
