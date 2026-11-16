import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { MAX_DRAFTS, MAX_DRAFT_CHARS, parseDrafts, pruneDrafts, putDraft, type SavedDraft } from './drafts'

const draft = fc.record({ key: fc.string({ minLength: 1, maxLength: 12 }), text: fc.string({ minLength: 1, maxLength: 50 }), at: fc.integer({ min: 0, max: 2e12 }) })

describe('drafts', () => {
  it('round-trips a valid list', () => {
    fc.assert(fc.property(fc.array(draft, { maxLength: MAX_DRAFTS }), (list) => {
      expect(parseDrafts(JSON.stringify(list))).toEqual(list)
    }))
  })
  it('returns [] for anything off-schema', () => {
    for (const raw of [null, '', 'nope', '{}', '[1]', '[{"key":"a"}]', '[{"key":"a","text":"","at":1}]', JSON.stringify([{ key: 'a', text: 'x'.repeat(MAX_DRAFT_CHARS + 1), at: 1 }])]) {
      expect(parseDrafts(raw)).toEqual([])
    }
  })
  it('never keeps more than 20 drafts or a text over 4,000 characters', () => {
    fc.assert(fc.property(fc.array(fc.tuple(fc.string({ minLength: 1, maxLength: 4 }), fc.string({ maxLength: 5000 })), { maxLength: 60 }), (puts) => {
      let list: SavedDraft[] = []
      puts.forEach(([k, t], i) => { list = putDraft(list, k, t, i) })
      expect(list.length).toBeLessThanOrEqual(MAX_DRAFTS)
      expect(new Set(list.map((d) => d.key)).size).toBe(list.length)
      for (const d of list) expect(d.text.length).toBeLessThanOrEqual(MAX_DRAFT_CHARS)
    }))
  })
  it('drops the least recently changed first', () => {
    let list: SavedDraft[] = []
    for (let i = 0; i < MAX_DRAFTS + 1; i++) list = putDraft(list, `k${i}`, 'x', i)
    expect(list.some((d) => d.key === 'k0')).toBe(false)
    expect(list[0]!.key).toBe(`k${MAX_DRAFTS}`)
  })
  it('removes a draft when its text is emptied', () => {
    expect(putDraft(putDraft([], 'a', 'hi', 1), 'a', '  ', 2)).toEqual([])
  })
  it('prune keeps only live keys', () => {
    fc.assert(fc.property(fc.array(draft, { maxLength: MAX_DRAFTS }), fc.array(fc.string({ maxLength: 12 })), (list, live) => {
      const keys = new Set(live)
      for (const d of pruneDrafts(list, keys)) expect(keys.has(d.key)).toBe(true)
    }))
  })
})
