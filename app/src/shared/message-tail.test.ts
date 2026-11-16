import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { AppSnapshot, ChatMessage, SessionView } from './ipc'
import { mergeTails, TAIL_MIN_PREFIX, withoutUnchanged, withTails, type SentChats } from './message-tail'

const msg = (i: number, text = `m${i}`): ChatMessage => ({ id: `m${i}`, role: i % 2 ? 'ghost' : 'user', text, at: i })
const sess = (id: string, messages: ChatMessage[], chatId = 'c1'): SessionView => ({ id, chatId, messages }) as unknown as SessionView
const snap = (sessions: SessionView[]): AppSnapshot => ({ sessions }) as unknown as AppSnapshot

describe('sending the panel only the changed end of a chat', () => {
  it('sends a streaming reply as its tail, and the panel puts it back together', () => {
    const sent: SentChats = new Map()
    const base = Array.from({ length: 100 }, (_, i) => msg(i))
    const first = snap([sess('a', base)])
    const p1 = withTails(first, sent)
    expect(p1.sessions[0]!.messagesFrom).toBeUndefined()
    const streamed = [...base.slice(0, 99), msg(99, 'longer now')]
    const second = snap([sess('a', streamed)])
    const p2 = withTails(second, sent)
    expect(p2.sessions[0]!.messagesFrom).toBe(99)
    expect(p2.sessions[0]!.messages).toHaveLength(1)
    expect(mergeTails(p1, p2)).toEqual(second)
  })
  it('sends a short chat, another chat, or a shrunk chat whole', () => {
    const sent: SentChats = new Map()
    const short = Array.from({ length: TAIL_MIN_PREFIX - 1 }, (_, i) => msg(i))
    withTails(snap([sess('a', short)]), sent)
    expect(withTails(snap([sess('a', [...short, msg(50)])]), sent).sessions[0]!.messagesFrom).toBeUndefined()
    const long = Array.from({ length: 60 }, (_, i) => msg(i))
    withTails(snap([sess('b', long)]), sent)
    expect(withTails(snap([sess('b', long, 'c2')]), sent).sessions[0]!.messagesFrom).toBeUndefined()
    expect(withTails(snap([sess('b', long.slice(1), 'c2')]), sent).sessions[0]!.messagesFrom).toBeUndefined()
  })
  it('asks for a full snapshot when a tail does not fit what the panel holds', () => {
    const tail = snap([{ ...sess('a', [msg(5)]), messagesFrom: 50 }])
    expect(mergeTails(null, tail)).toBeNull()
    expect(mergeTails(snap([sess('a', [msg(1)])]), tail)).toBeNull()
    expect(mergeTails(snap([sess('a', Array.from({ length: 60 }, (_, i) => msg(i)), 'other')]), tail)).toBeNull()
  })
  it('property: for any run of chat changes, what the panel rebuilds equals what main holds', () => {
    const op = fc.oneof(
      fc.record({ kind: fc.constant('stream' as const), text: fc.string({ maxLength: 5 }) }),
      fc.record({ kind: fc.constant('add' as const) }),
      fc.record({ kind: fc.constant('cap' as const) }),
      fc.record({ kind: fc.constant('switch' as const) }),
    )
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 80 }), fc.array(op, { maxLength: 30 }), (start, ops) => {
        const sent: SentChats = new Map()
        let messages = Array.from({ length: start }, (_, i) => msg(i))
        let chat = 'c1'
        let next = start
        let panel: AppSnapshot | null = mergeTails(null, withTails(snap([sess('a', messages, chat)]), sent))
        for (const o of ops) {
          if (o.kind === 'stream' && messages.length) messages = [...messages.slice(0, -1), { ...messages.at(-1)!, text: messages.at(-1)!.text + o.text }]
          else if (o.kind === 'add') messages = [...messages, msg(next++)]
          else if (o.kind === 'cap') messages = messages.slice(1)
          else if (o.kind === 'switch') {
            chat = chat === 'c1' ? 'c2' : 'c1'
            messages = []
          }
          const truth = snap([sess('a', messages, chat)])
          const merged = mergeTails(panel, withTails(truth, sent))
          expect(merged).toEqual(truth)
          panel = merged
        }
      }),
    )
  })
  it('property: an approval card on any session always reaches the panel, whatever the chats did', () => {
    const op = fc.oneof(
      fc.record({ kind: fc.constant('stream' as const), who: fc.nat(2) }),
      fc.record({ kind: fc.constant('add' as const), who: fc.nat(2) }),
      fc.record({ kind: fc.constant('approval' as const), who: fc.nat(2), on: fc.boolean() }),
    )
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 60 }), fc.array(op, { maxLength: 25 }), (start, ops) => {
        const sent: SentChats = new Map()
        const ids = ['a', 'b', 'c']
        const chats = ids.map(() => Array.from({ length: start }, (_, i) => msg(i)))
        const approvals: Array<{ id: string } | null> = ids.map(() => null)
        let n = start
        const truth = () => snap(ids.map((id, i) => ({ ...sess(id, chats[i]!), approval: approvals[i] }) as unknown as SessionView))
        let panel: AppSnapshot | null = mergeTails(null, withTails(truth(), sent))
        for (const o of ops) {
          const c = chats[o.who]!
          if (o.kind === 'stream' && c.length) chats[o.who] = [...c.slice(0, -1), { ...c.at(-1)!, text: c.at(-1)!.text + 'x' }]
          else if (o.kind === 'add') chats[o.who] = [...c, msg(n++)]
          else if (o.kind === 'approval') approvals[o.who] = o.on ? { id: `ap${n++}` } : null
          const t = truth()
          const merged = mergeTails(panel, withTails(t, sent)) ?? mergeTails(null, t)
          for (let i = 0; i < ids.length; i++) {
            expect((merged!.sessions[i] as unknown as { approval: unknown }).approval).toEqual(approvals[i])
          }
          panel = merged
        }
      }),
    )
  })
  it('drops a tail that builds on an older full snapshot, and asks again for one that builds on a newer', () => {
    const held = { ...snap([sess('a', Array.from({ length: 60 }, (_, i) => msg(i)))]), tailBase: 2 }
    const stale = { ...snap([{ ...sess('a', [msg(59, 'old')]), messagesFrom: 59 }]), tailBase: 1 }
    expect(mergeTails(held, stale)).toBe(held)
    const ahead = { ...stale, tailBase: 3 }
    expect(mergeTails(held, ahead)).toBeNull()
  })
  it('leaves out parts that did not change, and the panel fills them back in', () => {
    const parts = new Map<string, string>()
    const full = { sessions: [], skills: { on: true, byAgent: { kiro: [{ name: 'x' }] } }, proactive: { a: 1 } } as unknown as AppSnapshot
    const first = withoutUnchanged(full, parts)
    expect(first.unchanged).toBeUndefined()
    const changed = { ...full, proactive: { a: 2 } } as unknown as AppSnapshot
    const second = withoutUnchanged(changed, parts)
    expect(second.unchanged).toContain('skills')
    expect((second as unknown as Record<string, unknown>).skills).toBeUndefined()
    expect(mergeTails(first, second)).toEqual(changed)
    expect(mergeTails(null, second)).toBeNull()
  })
})
