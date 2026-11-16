import fc from 'fast-check'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QUESTION_WAIT_MS, Questions } from './questions'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('follow-up questions (D82)', () => {
  it('an answer while the agent waits goes back into its call', async () => {
    const q = new Questions(() => undefined)
    const p = q.ask('q1', 'Which file?', ['A', 'B'])
    expect(q.current).toEqual({ id: 'q1', question: 'Which file?', options: ['A', 'B'], late: false })
    expect(q.answer('q1', 'B', 1)).toBe('live')
    expect(await p).toEqual({ status: 'answered', answer: 'B', choice: 1 })
    expect(q.current).toBeNull()
  })

  it('after the wait the call returns waiting, the question stays, and a later answer is late', async () => {
    const q = new Questions(() => undefined)
    const p = q.ask('q1', 'Which file?', ['A', 'B'])
    await vi.advanceTimersByTimeAsync(QUESTION_WAIT_MS + 1)
    expect(await p).toEqual({ status: 'waiting', answer: null, choice: null })
    expect(q.current?.late).toBe(true)
    // The task ending does not take it away; the user can still answer.
    q.cancel()
    expect(q.current?.late).toBe(true)
    expect(q.answer('q1', 'my own words', null)).toBe('late')
    expect(q.current).toBeNull()
  })

  it('stopping the task ends a waiting call as stopped, and a stray answer does nothing', async () => {
    const q = new Questions(() => undefined)
    const p = q.ask('q1', 'Which file?', ['A', 'B'])
    expect(q.answer('other', 'A', 0)).toBeNull()
    q.cancel()
    expect(await p).toEqual({ status: 'stopped', answer: null, choice: null })
    expect(q.answer('q1', 'A', 0)).toBeNull()
  })

  it('a newer question replaces an older one, which reads as stopped', async () => {
    const q = new Questions(() => undefined)
    const first = q.ask('q1', 'One?', ['A', 'B'])
    void q.ask('q2', 'Two?', ['C', 'D'])
    expect(await first).toEqual({ status: 'stopped', answer: null, choice: null })
    expect(q.current?.id).toBe('q2')
  })

  it('property: every question settles exactly once, whatever happens to it', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(fc.constantFrom('answer', 'stray', 'cancel', 'cancelAll', 'wait', 'ask'), { maxLength: 12 }), async (ops) => {
        const q = new Questions(() => undefined, 1000)
        const settled: string[][] = []
        const ask = (n: number) => {
          const id = `q${n}`
          settled[n] = []
          void q.ask(id, 'Q?', ['A', 'B']).then((a) => settled[n]!.push(a.status))
        }
        let n = 0
        ask(n)
        for (const op of ops) {
          const id = q.current?.id ?? 'none'
          if (op === 'answer') q.answer(id, 'A', 0)
          else if (op === 'stray') q.answer('nope', 'A', 0)
          else if (op === 'cancel') q.cancel()
          else if (op === 'cancelAll') q.cancel(true)
          else if (op === 'wait') await vi.advanceTimersByTimeAsync(1001)
          else ask(++n)
        }
        q.cancel(true)
        await vi.advanceTimersByTimeAsync(1001)
        for (const s of settled) expect(s).toHaveLength(1)
      }),
    )
  })
})
