import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { DesktopLease, OWN_ESCAPE_INFLIGHT_MS, OWN_ESCAPE_MS, isOwnEscape, pressesEscape, type EscapeKey } from './lease'

function fakeEscape(refuse = false) {
  const state = { registered: false, registrations: 0, refuse, handler: null as null | (() => void) }
  const key: EscapeKey = {
    register: (fn) => {
      state.registrations += 1
      if (state.refuse) return false
      state.registered = true
      state.handler = fn
      return true
    },
    unregister: () => {
      state.registered = false
      state.handler = null
    },
  }
  return { state, key }
}

describe('the desktop lease', () => {
  it('goes to the first ghost that asks and refuses everyone else', () => {
    const { key } = fakeEscape()
    const lease = new DesktopLease(key)
    expect(lease.take('a', () => {})).toMatchObject({ ok: true, changed: true })
    expect(lease.take('b', () => {})).toEqual({ ok: false, heldBy: 'a' })
    expect(lease.take('a', () => {})).toMatchObject({ ok: true, changed: false })
    expect(lease.holder).toBe('a')
  })

  it('is released by its holder only, and Esc goes with it', () => {
    const { state, key } = fakeEscape()
    const lease = new DesktopLease(key)
    lease.take('a', () => {})
    expect(state.registered).toBe(true)
    expect(lease.release('b')).toBe(false)
    expect(lease.holder).toBe('a')
    expect(state.registered).toBe(true)
    expect(lease.release('a')).toBe(true)
    expect(lease.holder).toBeNull()
    expect(state.registered).toBe(false)
    expect(lease.take('b', () => {})).toMatchObject({ ok: true })
  })

  it('says when Esc is not available, and tries again on the next request', () => {
    const { state, key } = fakeEscape(true)
    const lease = new DesktopLease(key)
    expect(lease.take('a', () => {})).toMatchObject({ ok: true, escapeOk: false })
    expect(lease.take('a', () => {})).toMatchObject({ ok: true, escapeOk: false })
    expect(state.registrations).toBe(2)
    state.refuse = false
    expect(lease.take('a', () => {})).toMatchObject({ ok: true, escapeOk: true })
    expect(lease.take('a', () => {})).toMatchObject({ escapeOk: true })
    // Registered once it worked, not again on every request.
    expect(state.registrations).toBe(3)
  })

  it('treats an Esc registration that throws as unavailable', () => {
    const lease = new DesktopLease({ register: () => { throw new Error('boom') }, unregister: () => {} })
    expect(lease.take('a', () => {})).toMatchObject({ ok: true, escapeOk: false })
  })

  it('passes the handler to Esc, so a press reaches the controller', () => {
    const { state, key } = fakeEscape()
    let pressed = 0
    new DesktopLease(key).take('a', () => pressed++)
    state.handler?.()
    expect(pressed).toBe(1)
  })

  it('never has two holders, and never leaves Esc on without one, for any sequence', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(fc.constantFrom('take', 'release'), fc.constantFrom('a', 'b', 'c')), { maxLength: 40 }), fc.boolean(), (ops, refuse) => {
        const { state, key } = fakeEscape(refuse)
        const lease = new DesktopLease(key)
        for (const [op, id] of ops) {
          if (op === 'take') lease.take(id, () => {})
          else lease.release(id)
          if (lease.holder === null) expect(state.registered).toBe(false)
        }
      }),
    )
  })
})

describe("the agent's own Esc", () => {
  it('is ignored for 1.5 seconds after it pressed it, and the user’s counts after', () => {
    const t0 = 10_000
    const until = t0 + OWN_ESCAPE_MS
    expect(isOwnEscape(t0 + 1, until)).toBe(true)
    expect(isOwnEscape(until - 1, until)).toBe(true)
    expect(isOwnEscape(until, until)).toBe(false)
    expect(isOwnEscape(5, 0)).toBe(false)
  })
})

describe('the agent pressing Esc itself', () => {
  it('recognises Esc in a combo, however it is written', () => {
    expect(pressesEscape('escape')).toBe(true)
    expect(pressesEscape('esc')).toBe(true)
    expect(pressesEscape('Escape')).toBe(true)
    expect(pressesEscape('cmd+escape')).toBe(true)
    expect(pressesEscape('cmd+l')).toBe(false)
    expect(pressesEscape('return')).toBe(false)
  })

  it('covers the wait before the key is sent, which is longer than the old 1.5 s', () => {
    const decided = 1_000
    const until = decided + OWN_ESCAPE_INFLIGHT_MS
    expect(isOwnEscape(decided + 3_000, until)).toBe(true)
    expect(isOwnEscape(decided + OWN_ESCAPE_INFLIGHT_MS, until)).toBe(false)
  })

  it('goes back to the user quickly once the press is done', () => {
    const done = 10_000
    expect(isOwnEscape(done + OWN_ESCAPE_MS - 1, done + OWN_ESCAPE_MS)).toBe(true)
    expect(isOwnEscape(done + OWN_ESCAPE_MS, done + OWN_ESCAPE_MS)).toBe(false)
  })
})

describe('Esc kept for another reason', () => {
  it('stays registered after the lease is let go while it is wanted, and goes when it is not', () => {
    const { state, key } = fakeEscape()
    let keep = true
    const lease = new DesktopLease(key, () => keep)
    lease.take('a', () => {})
    lease.release('a')
    expect(state.registered).toBe(true)
    keep = false
    lease.settle()
    expect(state.registered).toBe(false)
    expect(lease.escapeRegistered).toBe(false)
  })

  it('settle never drops Esc while someone holds the lease', () => {
    const { state, key } = fakeEscape()
    const lease = new DesktopLease(key)
    lease.take('a', () => {})
    lease.settle()
    expect(state.registered).toBe(true)
  })

  it('register works with no holder (paused, or marks on screen)', () => {
    const { state, key } = fakeEscape()
    const lease = new DesktopLease(key, () => true)
    expect(lease.register(() => {})).toBe(true)
    expect(lease.holder).toBeNull()
    expect(state.registered).toBe(true)
  })
})
