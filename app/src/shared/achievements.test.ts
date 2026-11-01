import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { COSTUMES, EMPTY_BANK, HAIRSTYLES, ITEMS, MAX_TURN_TOKENS, addUsage, balance, buy, formatTokens, parseBank, type ItemId, type TokenBank } from './achievements'

const itemArb = fc.constantFrom(...ITEMS.map((i) => i.id))
const step = fc.oneof(fc.record({ use: fc.oneof(fc.nat(300_000), fc.double(), fc.constant(-5)) }), fc.record({ buy: fc.oneof(itemArb, fc.string()) }))

describe('wardrobe properties', () => {
  it('the bank never goes negative, never pays twice, and spends exactly the prices of what was bought', () => {
    fc.assert(
      fc.property(fc.array(step, { maxLength: 40 }), (steps) => {
        let bank: TokenBank = EMPTY_BANK
        let owned: ItemId[] = []
        for (const s of steps) {
          if ('use' in s) bank = addUsage(bank, s.use)
          else {
            const before = balance(bank)
            const r = buy(bank, owned, s.buy)
            if (r.ok) {
              expect(before).toBeGreaterThanOrEqual(ITEMS.find((i) => i.id === s.buy)!.price)
              bank = r.bank
              owned = r.owned
            }
          }
          expect(balance(bank)).toBeGreaterThanOrEqual(0)
          expect(bank.earned).toBeGreaterThanOrEqual(bank.spent)
        }
        expect(new Set(owned).size).toBe(owned.length)
        expect(bank.spent).toBe(owned.reduce((sum, id) => sum + ITEMS.find((i) => i.id === id)!.price, 0))
      }),
    )
  })

  it('a usage report adds at most the per-turn cap', () => {
    fc.assert(
      fc.property(fc.anything(), (v) => {
        const after = addUsage(EMPTY_BANK, v)
        expect(after.earned).toBeGreaterThanOrEqual(0)
        expect(after.earned).toBeLessThanOrEqual(MAX_TURN_TOKENS)
      }),
    )
  })

  it('parsing a stored bank never gives negative or fractional counts', () => {
    fc.assert(
      fc.property(fc.anything(), (v) => {
        const b = parseBank(v)
        expect(Number.isInteger(b.earned) && b.earned >= 0).toBe(true)
        expect(Number.isInteger(b.spent) && b.spent >= 0).toBe(true)
      }),
    )
  })
})

describe('wardrobe examples', () => {
  it('has at least ten costumes and five hairstyles, all with distinct ids', () => {
    expect(COSTUMES.length).toBeGreaterThanOrEqual(10)
    expect(HAIRSTYLES.length).toBeGreaterThanOrEqual(5)
    expect(new Set(ITEMS.map((i) => i.id)).size).toBe(ITEMS.length)
  })

  it('says how many tokens are missing', () => {
    const r = buy({ earned: 3_000, spent: 0 }, [], 'bow-tie')
    expect(r).toEqual({ ok: false, error: 'You need 2k more tokens.' })
  })

  it('formats token counts compactly', () => {
    expect(formatTokens(950)).toBe('950')
    expect(formatTokens(12_540)).toBe('12.5k')
    expect(formatTokens(250_000)).toBe('250k')
    expect(formatTokens(1_250_000)).toBe('1.2M')
  })
})
