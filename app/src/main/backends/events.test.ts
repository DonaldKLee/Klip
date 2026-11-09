import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { applyStep, parseJsonLine, type BackendStep } from './events'
import type { TurnHandlers } from './types'

function recorder() {
  const calls: string[] = []
  const handlers: TurnHandlers = {
    onAgentText: (seg, text, append) => calls.push(`text:${seg}:${text}:${append}`),
    onNotice: (t) => calls.push(`notice:${t}`),
    onUsage: (n) => calls.push(`usage:${n}`),
    onLimits: () => calls.push('limits'),
    onEnd: (r) => calls.push(`end:${r.outcome}`),
  }
  return { calls, handlers }
}

describe('applying steps to a turn', () => {
  it('maps each step to the handler it names', () => {
    const { calls, handlers } = recorder()
    const sessions: string[] = []
    const segments: string[] = []
    const steps: BackendStep[] = [
      { type: 'session', id: 's1' },
      { type: 'text', id: 'a', text: 'hi', append: false },
      { type: 'segment', id: 'seg2' },
      { type: 'usage', tokens: 5 },
      { type: 'end', outcome: 'ok' },
    ]
    for (const s of steps) applyStep(s, handlers, { session: (id) => sessions.push(id), segment: (id) => segments.push(id), end: (r) => handlers.onEnd(r) })
    expect(calls).toEqual(['text:a:hi:false', 'usage:5', 'end:ok'])
    expect(sessions).toEqual(['s1'])
    expect(segments).toEqual(['seg2'])
  })

  it('leaves a message out of the end when the step has none', () => {
    let got: unknown
    applyStep({ type: 'end', outcome: 'ok' }, recorder().handlers, { end: (r) => (got = r) })
    expect(got).toEqual({ outcome: 'ok' })
    applyStep({ type: 'end', outcome: 'error', message: 'no' }, recorder().handlers, { end: (r) => (got = r) })
    expect(got).toEqual({ outcome: 'error', message: 'no' })
  })
})

describe('reading a line of CLI output', () => {
  it('gives an object for an object and null for everything else', () => {
    expect(parseJsonLine(' {"a":1} ')).toEqual({ a: 1 })
    for (const bad of ['', '   ', 'null', '7', '"x"', '[]', '[{"a":1}]', '{broken', 'true']) expect(parseJsonLine(bad), bad).toBeNull()
  })

  it('never throws, whatever the line', () => {
    fc.assert(
      fc.property(fc.string(), (line) => {
        const r = parseJsonLine(line)
        expect(r === null || (typeof r === 'object' && !Array.isArray(r))).toBe(true)
      }),
    )
  })
})
