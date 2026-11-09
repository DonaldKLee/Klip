import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { IdleWatch, type IdleTimers } from './idle'

function clock() {
  let now = 0
  let next = 1
  const timers = new Map<number, { at: number; fn: () => void }>()
  const t: IdleTimers = {
    setTimer: (fn, ms) => {
      const id = next++
      timers.set(id, { at: now + ms, fn })
      return id
    },
    clearTimer: (h) => void timers.delete(h as number),
  }
  const advance = (ms: number) => {
    const end = now + ms
    for (;;) {
      const due = [...timers.entries()].filter(([, v]) => v.at <= end).sort((a, b) => a[1].at - b[1].at)[0]
      if (!due) break
      now = due[1].at
      timers.delete(due[0])
      due[1].fn()
    }
    now = end
  }
  return { t, advance }
}

const MS = 120_000

describe('IdleWatch', () => {
  it('stays quiet at 119 seconds and speaks once at 121', () => {
    const c = clock()
    let n = 0
    const w = new IdleWatch(MS, () => n++, c.t)
    w.touch()
    c.advance(119_000)
    expect(n).toBe(0)
    c.advance(2_000)
    expect(n).toBe(1)
    c.advance(10 * MS)
    expect(n).toBe(1)
  })

  it('hearing anything starts the count over, and allows another notice later', () => {
    const c = clock()
    let n = 0
    const w = new IdleWatch(MS, () => n++, c.t)
    w.touch()
    c.advance(100_000)
    w.touch()
    c.advance(100_000)
    expect(n).toBe(0)
    c.advance(30_000)
    expect(n).toBe(1)
    w.touch()
    c.advance(MS + 1)
    expect(n).toBe(2)
  })

  it('does not count time spent waiting for an approval or a desktop action', () => {
    const c = clock()
    let n = 0
    const w = new IdleWatch(MS, () => n++, c.t)
    w.touch()
    w.pause()
    c.advance(10 * MS)
    expect(n).toBe(0)
    w.resume()
    c.advance(MS - 1)
    expect(n).toBe(0)
    c.advance(2)
    expect(n).toBe(1)
  })

  it('nested pauses only resume when the last one ends', () => {
    const c = clock()
    let n = 0
    const w = new IdleWatch(MS, () => n++, c.t)
    w.touch()
    w.pause()
    w.pause()
    w.resume()
    c.advance(5 * MS)
    expect(n).toBe(0)
    w.resume()
    c.advance(MS + 1)
    expect(n).toBe(1)
  })

  it('says nothing after it is stopped, and never ends a turn by itself', () => {
    const c = clock()
    let n = 0
    const w = new IdleWatch(MS, () => n++, c.t)
    w.touch()
    w.stop()
    c.advance(10 * MS)
    w.touch()
    c.advance(10 * MS)
    expect(n).toBe(0)
  })

  it('never speaks more than once between two sounds, whatever the sequence', () => {
    fc.assert(
      fc.property(fc.array(fc.oneof(fc.constant('touch'), fc.constant('pause'), fc.constant('resume'), fc.integer({ min: 1, max: 300_000 })), { maxLength: 40 }), (ops) => {
        const c = clock()
        let spoke = 0
        const w = new IdleWatch(MS, () => spoke++, c.t)
        w.touch()
        let sinceSound = 0
        for (const op of ops) {
          if (op === 'touch') {
            w.touch()
            sinceSound = spoke
          } else if (op === 'pause') w.pause()
          else if (op === 'resume') w.resume()
          else c.advance(op)
          expect(spoke - sinceSound).toBeLessThanOrEqual(1)
        }
      }),
    )
  })
})
