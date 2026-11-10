import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { declinedNotice, retryMessageId } from './retry'

const message = fc.record({ id: fc.uuid(), role: fc.constantFrom('user', 'ghost', 'system'), retry: fc.option(fc.boolean(), { nil: undefined }) })

describe('retryMessageId', () => {
  it('is never offered once the user has written after it, and is always a system notice that asks for it', () => {
    fc.assert(
      fc.property(fc.array(message, { maxLength: 12 }), (messages) => {
        const id = retryMessageId(messages)
        if (id === null) return
        const i = messages.findIndex((m) => m.id === id)
        expect(messages[i]!.role).toBe('system')
        expect(messages[i]!.retry).toBe(true)
        expect(messages.slice(i + 1).some((m) => m.role === 'user')).toBe(false)
      }),
    )
  })

  it('finds the latest notice even with replies after it, and none after the user speaks', () => {
    const a = { id: 'a', role: 'system', retry: true }
    const b = { id: 'b', role: 'ghost' }
    expect(retryMessageId([a, b])).toBe('a')
    expect(retryMessageId([a, b, { id: 'c', role: 'user' }])).toBeNull()
    expect(retryMessageId([a, { id: 'd', role: 'system', retry: true }])).toBe('d')
  })
})

describe('declinedNotice', () => {
  it('offers Try again for a timeout only', () => {
    expect(declinedNotice('expired')).toEqual({ text: 'Declined: timed out. Nobody answered in 60 seconds.', retry: true })
    expect(declinedNotice('declined')).toEqual({ text: 'Declined.', retry: false })
  })
})
