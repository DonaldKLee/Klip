import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { chatAfterDelete, chatTitle, closeConfirmText, MAX_TITLE_CHARS, relativeTime } from './chats'

describe('chat title properties', () => {
  it('is one short line with no Markdown marks', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 400 }), (s) => {
        const t = chatTitle(s)
        expect([...t].length).toBeLessThanOrEqual(MAX_TITLE_CHARS)
        expect(t).not.toMatch(/[\n\r\t*_~`#]/)
        expect(t).toBe(t.trim())
      }),
    )
  })

  it('keeps short plain text as it is', () => {
    fc.assert(fc.property(fc.stringMatching(/^[A-Za-z0-9,.?!]( ?[A-Za-z0-9,.?!]){0,40}$/), (s) => {
        expect(chatTitle(s)).toBe(s)
      }))
  })
})

describe('choosing a chat after a delete', () => {
  const ids = fc.uniqueArray(fc.constantFrom('a', 'b', 'c', 'd', 'e'), { minLength: 1 })

  it('never picks the deleted chat, and keeps the current one if it survives', () => {
    fc.assert(
      fc.property(ids, fc.nat(), fc.nat(), (list, i, j) => {
        const chats = list.map((id) => ({ id }))
        const deleted = list[i % list.length]!
        const current = list[j % list.length]!
        const next = chatAfterDelete(chats, deleted, current)
        expect(next).not.toBe(deleted)
        if (deleted !== current) expect(next).toBe(current)
        if (list.length === 1) expect(next).toBeNull()
        else expect(list).toContain(next)
      }),
    )
  })
})

describe('relative time', () => {
  it('reads naturally', () => {
    const now = Date.UTC(2026, 10, 1, 12)
    expect(relativeTime(now - 10_000, now, 'en')).toBe('just now')
    expect(relativeTime(now - 5 * 60_000, now, 'en')).toBe('5 min. ago')
    expect(relativeTime(now - 26 * 3_600_000, now, 'en')).toBe('yesterday')
  })
})

describe('closeConfirmText', () => {
  it('says what is lost, with the real count', () => {
    expect(closeConfirmText([])).toBe('Close?')
    expect(closeConfirmText([{ title: '' }])).toBe('Close?')
    expect(closeConfirmText([{ title: 'Receipts' }])).toBe('Close and delete 1 chat?')
    expect(closeConfirmText([{ title: 'a' }, { title: 'b' }, { title: '' }, { title: 'c' }, { title: 'd' }])).toBe('Close and delete 4 chats?')
  })

  it('counts exactly the chats with a title', () => {
    fc.assert(
      fc.property(fc.array(fc.record({ title: fc.oneof(fc.constant(''), fc.constant('  '), fc.string({ minLength: 1 }).filter((t) => t.trim() !== '')) })), (chats) => {
        const n = chats.filter((c) => c.title.trim() !== '').length
        const text = closeConfirmText(chats)
        expect(text).toBe(n === 0 ? 'Close?' : `Close and delete ${n} chat${n === 1 ? '' : 's'}?`)
      }),
    )
  })
})
