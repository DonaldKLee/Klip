import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { INITIAL_GHOST, WORKING, actingWord, eyesFor, formatClock, isPossessing, reduceGhost, type GhostEvent, type GhostState, type GhostStatus } from './ghost-state'

const ids = fc.constantFrom('r1', 'r2', 'r3')
const point = fc.option(fc.record({ x: fc.integer({ min: 0, max: 2000 }), y: fc.integer({ min: 0, max: 1200 }) }))

const eventArb: fc.Arbitrary<GhostEvent> = fc.oneof(
  fc.constant({ type: 'backend.ready' as const }),
  fc.constant({ type: 'backend.offline' as const, message: 'gone' }),
  fc.constant({ type: 'task.started' as const }),
  fc.constantFrom('ok' as const, 'error' as const, 'cancelled' as const).map((outcome) => ({ type: 'task.ended' as const, outcome })),
  fc.record({ type: fc.constant('action.requested' as const), id: ids, kind: fc.constantFrom('observe', 'click', 'type') }),
  fc.record({ type: fc.constant('action.decided' as const), id: ids, decision: fc.constantFrom('allow' as const, 'ask' as const, 'deny' as const) }),
  fc.record({ type: fc.constant('action.progress' as const), id: ids, phase: fc.constantFrom('moving' as const, 'acting' as const), to: point, durationMs: fc.option(fc.integer({ min: 0, max: 1000 })) }),
  fc.record({
    type: fc.constant('action.progress' as const),
    id: ids,
    phase: fc.constant('scanning' as const),
    to: fc.constant(null),
    durationMs: fc.constant(null),
    scan: fc.record({
      region: fc.record({ x: fc.integer({ min: 0, max: 800 }), y: fc.integer({ min: 0, max: 600 }), width: fc.integer({ min: 100, max: 1200 }), height: fc.integer({ min: 100, max: 800 }) }),
      fraction: fc.option(fc.double({ min: 0, max: 1, noNaN: true })),
      label: fc.option(fc.constant('page 2 of 9')),
    }),
  }),
  fc.record({ type: fc.constant('action.finished' as const), id: ids, ok: fc.boolean() }),
  fc.record({ type: fc.constant('approval.resolved' as const), id: ids, approved: fc.boolean() }),
  fc.record({ type: fc.constant('question.asked' as const) }),
  fc.record({ type: fc.constant('question.closed' as const), answered: fc.boolean() }),
  fc.constantFrom('user_key', 'user_mouse', 'stop_button').map((reason) => ({ type: 'aborted' as const, reason })),
  fc.constant({ type: 'settle' as const }),
)

const run = (events: GhostEvent[], start: GhostState = INITIAL_GHOST): GhostState[] => {
  const states = [start]
  for (const e of events) states.push(reduceGhost(states[states.length - 1]!, e))
  return states
}

describe('ghost state machine properties', () => {
  it('never shows a working state without an active task', () => {
    fc.assert(
      fc.property(fc.array(eventArb, { maxLength: 60 }), (events) => {
        for (const s of run(events)) {
          if (WORKING.has(s.status)) expect(s.taskActive).toBe(true)
          if (!s.taskActive) expect(WORKING.has(s.status)).toBe(false)
        }
      }),
    )
  })

  it('abort always lands in aborted with no task', () => {
    fc.assert(
      fc.property(fc.array(eventArb, { maxLength: 40 }), fc.constantFrom('user_key', 'user_mouse'), (events, reason) => {
        const before = run(events).at(-1)!
        const after = reduceGhost(before, { type: 'aborted', reason })
        expect(after.status).toBe('aborted')
        expect(after.taskActive).toBe(false)
        expect(after.target).toBeNull()
      }),
    )
  })

  it('only targets the screen while moving or acting', () => {
    fc.assert(
      fc.property(fc.array(eventArb, { maxLength: 60 }), (events) => {
        for (const s of run(events)) if (s.target !== null) expect(['moving', 'acting', 'asking', 'thinking']).toContain(s.status)
      }),
    )
  })
})

describe('ghost perch', () => {
  it('rests at the dock whenever it is not working or showing a result', () => {
    fc.assert(
      fc.property(fc.array(eventArb, { maxLength: 60 }), (events) => {
        for (const s of run(events)) {
          if (s.status === 'idle' || s.status === 'offline') expect(s.perch).toBeNull()
          if (!s.taskActive && s.status !== 'done' && s.status !== 'error') expect(s.perch).toBeNull()
        }
      }),
    )
  })

  it('never goes home between actions of one task', () => {
    fc.assert(
      fc.property(fc.array(eventArb, { maxLength: 60 }), (events) => {
        let seen: GhostState | null = null
        for (const s of run(events)) {
          // Within one task, once it has worked somewhere it keeps a perch until the task is over.
          if (seen && seen.taskActive && s.taskActive && seen.perch) expect(s.perch).not.toBeNull()
          seen = s
        }
      }),
    )
  })

  it('a new task starts without a perch, and an abort lets go at once', () => {
    fc.assert(
      fc.property(fc.array(eventArb, { maxLength: 40 }), (events) => {
        const before = run(events).at(-1)!
        const started = reduceGhost({ ...before, status: 'idle' }, { type: 'task.started' })
        expect(started.perch).toBeNull()
        expect(reduceGhost(before, { type: 'aborted', reason: 'user_key' }).perch).toBeNull()
      }),
    )
  })
})

describe('ghost state machine examples', () => {
  it('stays at the last target through thinking, and until the result has settled', () => {
    const states = run([
      { type: 'backend.ready' },
      { type: 'task.started' },
      { type: 'action.requested', id: 'r1', kind: 'click' },
      { type: 'action.progress', id: 'r1', phase: 'moving', to: { x: 10, y: 20 }, durationMs: 400 },
      { type: 'action.finished', id: 'r1', ok: true },
      { type: 'action.requested', id: 'r2', kind: 'observe' },
      { type: 'task.ended', outcome: 'ok' },
      { type: 'settle' },
    ])
    expect(states.map((s) => s.perch)).toEqual([null, null, null, null, { x: 10, y: 20 }, { x: 10, y: 20 }, { x: 10, y: 20 }, { x: 10, y: 20 }, null])
  })

  it('follows a click from request to result', () => {
    const states = run([
      { type: 'backend.ready' },
      { type: 'task.started' },
      { type: 'action.requested', id: 'r1', kind: 'click' },
      { type: 'action.decided', id: 'r1', decision: 'allow' },
      { type: 'action.progress', id: 'r1', phase: 'moving', to: { x: 10, y: 20 }, durationMs: 400 },
      { type: 'action.progress', id: 'r1', phase: 'acting', to: { x: 10, y: 20 }, durationMs: null },
      { type: 'action.finished', id: 'r1', ok: true },
      { type: 'task.ended', outcome: 'ok' },
    ])
    expect(states.map((s) => s.status)).toEqual(['offline', 'idle', 'thinking', 'thinking', 'thinking', 'moving', 'acting', 'thinking', 'done'])
  })

  it('ignores progress for a different request', () => {
    const states = run([{ type: 'backend.ready' }, { type: 'task.started' }, { type: 'action.requested', id: 'r1', kind: 'click' }, { type: 'action.progress', id: 'r2', phase: 'moving', to: null, durationMs: null }])
    expect(states.at(-1)!.status).toBe('thinking')
  })
})

describe('name tag words and eyes', () => {
  it('says what the hands are doing only while acting', () => {
    expect(actingWord({ status: 'acting', actionKind: 'type' })).toBe('Typing')
    expect(actingWord({ status: 'acting', actionKind: 'click' })).toBe('Clicking')
    expect(actingWord({ status: 'acting', actionKind: 'keys' })).toBe('Pressing keys')
    expect(actingWord({ status: 'moving', actionKind: 'type' })).toBeNull()
    expect(actingWord({ status: 'acting', actionKind: null })).toBeNull()
    expect(actingWord({ status: 'acting', actionKind: 'observe' })).toBeNull()
  })

  it('gives every state eyes', () => {
    const all: GhostStatus[] = ['offline', 'idle', 'thinking', 'observing', 'moving', 'acting', 'asking', 'done', 'error', 'aborted']
    for (const s of all) expect(['open', 'wide', 'happy', 'asleep', 'dizzy']).toContain(eyesFor(s))
    expect(eyesFor('done')).toBe('happy')
    expect(eyesFor('asking')).toBe('wide')
    expect(eyesFor('error')).toBe('dizzy')
  })

  it('never claims typing for a state that is not acting', () => {
    fc.assert(
      fc.property(fc.constantFrom<GhostStatus>('offline', 'idle', 'thinking', 'observing', 'moving', 'asking', 'done', 'error', 'aborted'), fc.option(fc.string()), (status, kind) => {
        expect(actingWord({ status, actionKind: kind })).toBeNull()
      }),
    )
  })
})

describe('watching', () => {
  const run = (events: GhostEvent[]) => events.reduce(reduceGhost, INITIAL_GHOST)
  const start: GhostEvent[] = [{ type: 'backend.ready' }, { type: 'task.started' }, { type: 'action.requested', id: 'w1', kind: 'watch' }, { type: 'action.decided', id: 'w1', decision: 'allow' }]

  it('shows the real elapsed time and never claims to hold the mouse', () => {
    const s = run([...start, { type: 'action.progress', id: 'w1', phase: 'acting', to: null, durationMs: null, elapsedMs: 42_000 }])
    expect(s.status).toBe('observing')
    expect(s.message).toBe('Watching · 0:42')
    expect(isPossessing(s)).toBe(false)
  })

  it('formats the clock as minutes and seconds', () => {
    expect(formatClock(0)).toBe('0:00')
    expect(formatClock(61_000)).toBe('1:01')
    expect(formatClock(59_999)).toBe('0:59')
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 600_000 }), (ms) => {
        expect(formatClock(ms)).toMatch(/^\d+:[0-5]\d$/)
      }),
    )
  })

  it('without an active task it ignores a watch', () => {
    expect(run([{ type: 'backend.ready' }, { type: 'action.progress', id: 'w1', phase: 'acting', to: null, durationMs: null, elapsedMs: 5000 }]).status).toBe('idle')
  })
})


describe('a read made visible (D60)', () => {
  const scan = { region: { x: 100, y: 80, width: 900, height: 700 }, fraction: null, label: null }
  const reading = (kind = 'read_document') => run([{ type: 'backend.ready' }, { type: 'task.started' }, { type: 'action.requested', id: 'r1', kind }]).at(-1)!

  it('a scan keeps the ghost observing, never possessing, and perches it on the window', () => {
    const s = reduceGhost(reading(), { type: 'action.progress', id: 'r1', phase: 'scanning', to: null, durationMs: null, scan })
    expect(s.status).toBe('observing')
    expect(isPossessing(s)).toBe(false)
    expect(s.scan).toEqual(scan)
    expect(s.perch).toEqual({ x: 550, y: 430 })
  })

  it('real progress shows in the one-line message', () => {
    const s = reduceGhost(reading(), { type: 'action.progress', id: 'r1', phase: 'scanning', to: null, durationMs: null, scan: { ...scan, fraction: 0.4, label: 'page 4 of 10' } })
    expect(s.message).toBe('Reading the document · page 4 of 10')
  })

  it('ends with the action, and a stray or wrong-id scan changes nothing', () => {
    const during = reduceGhost(reading(), { type: 'action.progress', id: 'r1', phase: 'scanning', to: null, durationMs: null, scan })
    expect(reduceGhost(during, { type: 'action.finished', id: 'r1', ok: true }).scan).toBeNull()
    expect(reduceGhost(reading(), { type: 'action.progress', id: 'other', phase: 'scanning', to: null, durationMs: null, scan })).toEqual(reading())
    const idle = run([{ type: 'backend.ready' }]).at(-1)!
    expect(reduceGhost(idle, { type: 'action.progress', id: 'r1', phase: 'scanning', to: null, durationMs: null, scan })).toEqual(idle)
  })

  it('a scan message without a region is ignored, and Esc or the end of the task clears it', () => {
    expect(reduceGhost(reading(), { type: 'action.progress', id: 'r1', phase: 'scanning', to: null, durationMs: null })).toEqual(reading())
    const during = reduceGhost(reading(), { type: 'action.progress', id: 'r1', phase: 'scanning', to: null, durationMs: null, scan })
    expect(reduceGhost(during, { type: 'aborted', reason: 'user_key' }).scan).toBeNull()
    expect(reduceGhost(during, { type: 'task.ended', outcome: 'ok' }).scan).toBeNull()
  })

  it('no event sequence leaves a scan on a ghost that has no task (property)', () => {
    fc.assert(
      fc.property(fc.array(eventArb, { maxLength: 40 }), (events) => {
        for (const st of run(events)) if (!st.taskActive) expect(st.scan).toBeNull()
      }),
    )
  })
})

describe('follow-up questions (D82)', () => {
  it('asks during a task, and thinks again once answered', () => {
    let st = reduceGhost(reduceGhost(reduceGhost(INITIAL_GHOST, { type: 'backend.ready' }), { type: 'task.started' }), { type: 'question.asked' })
    expect(st.status).toBe('asking')
    st = reduceGhost(st, { type: 'question.closed', answered: true })
    expect(st.status).toBe('thinking')
  })
  it('a question outside a task changes nothing', () => {
    const idle = reduceGhost(INITIAL_GHOST, { type: 'backend.ready' })
    expect(reduceGhost(idle, { type: 'question.asked' })).toEqual(idle)
  })
})
