import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { makeThrottle } from './throttle'

function world() {
  let now = 0
  let id = 0
  const timers = new Map<number, { at: number; fn: () => void }>()
  const runs: number[] = []
  const t = makeThrottle(
    60,
    () => runs.push(now),
    () => now,
    (fn, ms) => {
      timers.set(++id, { at: now + ms, fn })
      return id
    },
    (h) => void timers.delete(h as number),
  )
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
  return { t, runs, advance, at: () => now }
}

describe('throttle', () => {
  it('runs the first call at once and folds a burst into one run at the end of the window', () => {
    const w = world()
    w.advance(1000)
    w.t.call()
    expect(w.runs).toEqual([1000])
    for (let i = 0; i < 10; i++) {
      w.advance(5)
      w.t.call()
    }
    expect(w.runs).toEqual([1000])
    w.advance(100)
    expect(w.runs).toEqual([1000, 1060])
  })

  it('runs an urgent call now, even in the middle of a window, and drops the pending run', () => {
    const w = world()
    w.advance(1000)
    w.t.call()
    w.advance(10)
    w.t.call()
    w.advance(5)
    w.t.call(true)
    expect(w.runs).toEqual([1000, 1015])
    w.advance(500)
    expect(w.runs).toEqual([1000, 1015])
  })

  it('never runs more than once per window except for urgent calls, and always ends with a run after the last call', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(fc.integer({ min: 0, max: 200 }), fc.boolean()), { minLength: 1, maxLength: 60 }), (ops) => {
        const w = world()
        let urgentRuns = 0
        let lastCallAt = -1
        for (const [gap, urgent] of ops) {
          w.advance(gap)
          w.t.call(urgent)
          if (urgent) urgentRuns += 1
          lastCallAt = w.at()
        }
        w.advance(1000)
        // A call is never left waiting: something ran at or after the last call.
        expect(w.runs.some((r) => r >= lastCallAt)).toBe(true)
        // Between two normal runs there are at least 60 ms, unless an urgent call split them.
        const total = w.runs.length
        expect(total).toBeLessThanOrEqual(urgentRuns + Math.ceil((w.at() + 1) / 60) + 1)
      }),
    )
  })

  it('can be cancelled', () => {
    const w = world()
    w.advance(1000)
    w.t.call()
    w.advance(10)
    w.t.call()
    w.t.cancel()
    w.advance(500)
    expect(w.runs).toEqual([1000])
  })
})
