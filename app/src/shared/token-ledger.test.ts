import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { LEDGER_MAX, parseLedger, record, summarize, type LedgerEntry } from './token-ledger'

const e = (over: Partial<LedgerEntry> = {}): LedgerEntry => ({ at: 1, feature: 'chat', agent: 'claude', promptTokens: 100, reportedTokens: 50, ...over })

describe('token ledger', () => {
  it('keeps only the newest entries', () => {
    let l: LedgerEntry[] = []
    for (let i = 0; i < LEDGER_MAX + 20; i++) l = record(l, e({ at: i }))
    expect(l).toHaveLength(LEDGER_MAX)
    expect(l[0]!.at).toBe(20)
  })

  it('totals per feature, biggest first, and honours since', () => {
    const l = [e({ at: 1, feature: 'chat', promptTokens: 100 }), e({ at: 5, feature: 'glance', promptTokens: 900 }), e({ at: 6, feature: 'glance', promptTokens: 300 })]
    const s = summarize(l)
    expect(s.map((t) => t.feature)).toEqual(['glance', 'chat'])
    expect(s[0]).toMatchObject({ tasks: 2, promptTokens: 1200, avgPrompt: 600 })
    expect(summarize(l, 5).map((t) => t.feature)).toEqual(['glance'])
  })

  it('drops malformed stored entries and never throws', () => {
    expect(parseLedger('nope')).toEqual([])
    expect(parseLedger([e(), { at: 'x' }, null, e({ feature: 'bogus' as never }), e({ agent: 'gpt' as never }), e({ promptTokens: -1 })])).toEqual([e()])
    fc.assert(fc.property(fc.anything(), (v) => Array.isArray(parseLedger(v))))
  })
})
