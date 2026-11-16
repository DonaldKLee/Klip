import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { ApprovalRequest } from './ipc'
import { waitingElsewhere } from './waiting'

const ask = (expiresAt: number): ApprovalRequest => ({ id: `a${expiresAt}`, action: { kind: 'wait' } as ApprovalRequest['action'], reason: '', expiresAt })
const s = (id: string, approval: ApprovalRequest | null) => ({ id, name: id.toUpperCase(), look: 'mist' as const, approval })

describe('waitingElsewhere', () => {
  it('is null when nobody else is waiting', () => {
    expect(waitingElsewhere([s('a', null), s('b', ask(5))], 'b')).toBeNull()
    expect(waitingElsewhere([], null)).toBeNull()
  })
  it('picks the approval that expires first and counts the rest', () => {
    const w = waitingElsewhere([s('a', ask(30)), s('b', ask(10)), s('c', ask(20)), s('me', ask(1))], 'me')!
    expect([w.sessionId, w.others]).toEqual(['b', 1 + 0 + 1])
  })
  it('never names the selected agent', () => {
    fc.assert(fc.property(fc.array(fc.option(fc.integer({ min: 1, max: 100 }), { nil: null }), { maxLength: 6 }), fc.nat(5), (times, sel) => {
      const sessions = times.map((t, i) => s(`s${i}`, t === null ? null : ask(t)))
      const w = waitingElsewhere(sessions, `s${sel}`)
      const others = sessions.filter((x) => x.id !== `s${sel}` && x.approval)
      if (!w) expect(others).toHaveLength(0)
      else {
        expect(w.sessionId).not.toBe(`s${sel}`)
        expect(w.others).toBe(others.length - 1)
        expect(w.approval.expiresAt).toBe(Math.min(...others.map((x) => x.approval!.expiresAt)))
      }
    }))
  })
})
