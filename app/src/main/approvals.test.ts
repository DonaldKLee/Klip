import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { APPROVAL_TTL_MS, Approvals } from './approvals'
import type { Action } from './../shared/protocol'

const action: Action = { kind: 'keys', app: null, target: null, keys: 'return' }

describe('approval previews (security rule 8)', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  const typing: Action = { kind: 'type', app: null, target: null, textLength: 11, hasNewline: false }
  const SENTINEL = 'sentinel-text'
  const holdsText = (a: Approvals) => JSON.stringify(a.current ?? null).includes(SENTINEL)

  it('shows the text while the card is up, and holds nothing after any outcome', async () => {
    for (const end of ['approve', 'decline', 'expire', 'cancel'] as const) {
      const a = new Approvals(() => {})
      const p = a.request('r1', typing, 'why', SENTINEL)
      expect(a.current?.preview).toBe(SENTINEL)
      if (end === 'approve') a.resolve('r1', true)
      else if (end === 'decline') a.resolve('r1', false)
      else if (end === 'cancel') a.cancelAll()
      else vi.advanceTimersByTime(APPROVAL_TTL_MS + 1)
      await p
      expect(a.current).toBeNull()
      expect(holdsText(a)).toBe(false)
    }
  })

  it('leaves no preview key when there is none', () => {
    const a = new Approvals(() => {})
    void a.request('r1', action, 'why')
    expect(a.current && 'preview' in a.current).toBe(false)
  })
})

describe('approval cards (security rule 5)', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  it('expire after 60 seconds, and an expiry is not an approval', async () => {
    expect(APPROVAL_TTL_MS).toBe(60_000)
    const a = new Approvals(() => {})
    const outcome = a.request('r1', action, 'why')
    vi.advanceTimersByTime(59_999)
    expect(a.current?.id).toBe('r1')
    vi.advanceTimersByTime(2)
    await expect(outcome).resolves.toBe('expired')
    expect(a.current).toBeNull()
  })

  it('carry the time they expire, for the countdown', () => {
    const a = new Approvals(() => {})
    void a.request('r1', action, 'why', null, 1000)
    expect(a.current?.expiresAt).toBe(61_000)
  })

  it('resolve once: an answer after the expiry, or a second answer, does nothing', async () => {
    const a = new Approvals(() => {})
    const p = a.request('r1', action, 'why')
    a.resolve('r1', true)
    await expect(p).resolves.toBe('approved')
    a.resolve('r1', false)
    vi.advanceTimersByTime(2 * APPROVAL_TTL_MS)
    await expect(p).resolves.toBe('approved')
    const q = a.request('r2', action, 'why')
    vi.advanceTimersByTime(APPROVAL_TTL_MS + 1)
    a.resolve('r2', true)
    await expect(q).resolves.toBe('expired')
  })

  it('are all cancelled by an abort, which is not an approval either', async () => {
    const a = new Approvals(() => {})
    const p1 = a.request('r1', action, 'why')
    const p2 = a.request('r2', action, 'why')
    a.cancelAll()
    await expect(p1).resolves.toBe('cancelled')
    await expect(p2).resolves.toBe('cancelled')
    expect(a.current).toBeNull()
  })

  it('show the oldest first and tell the panel when they change', async () => {
    let changes = 0
    const a = new Approvals(() => changes++)
    void a.request('r1', action, 'why')
    void a.request('r2', action, 'why')
    expect(a.current?.id).toBe('r1')
    const before = changes
    a.resolve('r1', false)
    expect(a.current?.id).toBe('r2')
    expect(changes).toBeGreaterThan(before)
  })
})
