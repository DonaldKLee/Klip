import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { KEEP_MS, MAX_KEPT, SentImages } from './sent-images'

const JPEG = '/9j/4AAQSkZJRg=='

function clock() {
  let now = 1_000_000
  let timers: { at: number; fn: () => void; id: number }[] = []
  let id = 0
  return {
    now: () => now,
    setTimer: (fn: () => void, ms: number) => (timers.push({ at: now + ms, fn, id: ++id }), id),
    clearTimer: (h: unknown) => (timers = timers.filter((t) => t.id !== h)),
    advance(ms: number) {
      now += ms
      for (const t of timers.filter((x) => x.at <= now)) {
        timers = timers.filter((x) => x !== t)
        t.fn()
      }
    },
    pending: () => timers.length,
  }
}

describe('SentImages (sent-image-preview)', () => {
  it('keeps a copy for 30 minutes, then says it was deleted', () => {
    const c = clock()
    let changes = 0
    const s = new SentImages(c, () => changes++)
    s.put('m1', 'chat1', JPEG)
    expect(s.view('m1')).toEqual({ state: 'kept', src: `data:image/jpeg;base64,${JPEG}`, until: c.now() + KEEP_MS })
    c.advance(KEEP_MS)
    expect(s.view('m1')).toEqual({ state: 'gone', why: 'expired' })
    expect(changes).toBe(1)
    expect(c.pending()).toBe(0)
  })

  it('a message this session never held is null (the chat then says: deleted when Klip quit)', () => {
    expect(new SentImages(clock(), () => {}).view('old')).toBeNull()
  })

  it('deleting a chat or a wipe lets go at once', () => {
    const s = new SentImages(clock(), () => {})
    s.put('a', 'chat1', JPEG)
    s.put('b', 'chat2', JPEG)
    s.dropChat('chat1')
    expect(s.view('a')).toEqual({ state: 'gone', why: 'deleted' })
    expect(s.view('b')?.state).toBe('kept')
    s.wipe()
    expect(s.view('b')).toEqual({ state: 'gone', why: 'deleted' })
    expect(s.size()).toBe(0)
  })

  it('never holds more than 20, or anything older than 30 minutes (property)', () => {
    fc.assert(
      fc.property(fc.array(fc.oneof(fc.record({ put: fc.nat({ max: 40 }) }), fc.record({ wait: fc.integer({ min: 0, max: KEEP_MS }) })), { maxLength: 60 }), (ops) => {
        const c = clock()
        const s = new SentImages(c, () => {})
        const putAt = new Map<string, number>()
        for (const op of ops) {
          if ('put' in op) {
            s.put(`m${op.put}`, 'chat', JPEG)
            putAt.set(`m${op.put}`, c.now())
          } else c.advance(op.wait)
          expect(s.size()).toBeLessThanOrEqual(MAX_KEPT)
          for (const [id, at] of putAt) if (s.view(id)?.state === 'kept') expect(c.now() - at).toBeLessThan(KEEP_MS)
        }
      }),
    )
  })
})
