import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { DEFAULT_POLICY, evaluate, matchRiskyWord, type ApprovalMode, type PolicyContext } from './policy'
import type { Action, AppRef, TargetRef } from './protocol'

const SAFE_APPS: AppRef[] = [
  { name: 'Safari', bundleId: 'com.apple.Safari', pid: 501 },
  { name: 'Finder', bundleId: 'com.apple.finder', pid: 502 },
  { name: 'Preview', bundleId: 'com.apple.Preview', pid: 503 },
]
const SELF_PID = 900

const appArb = fc.oneof(
  fc.constantFrom(...SAFE_APPS),
  fc.constantFrom(...DEFAULT_POLICY.blockedApps).map((bundleId) => ({ name: 'Blocked', bundleId, pid: 600 })),
  fc.constantFrom(...DEFAULT_POLICY.askApps).map((bundleId) => ({ name: 'Chatty', bundleId, pid: 700 })),
  fc.record({ name: fc.string(), bundleId: fc.string(), pid: fc.integer({ min: 0, max: 99_999 }) }),
)
const targetArb: fc.Arbitrary<TargetRef | null> = fc.option(
  fc.record({ role: fc.constantFrom('AXButton', 'AXTextField', 'AXLink'), label: fc.oneof(fc.string(), fc.constantFrom('Send', 'Submit order', 'Save', 'Next')), secure: fc.boolean() }),
)
const pointArb = fc.record({ x: fc.double({ min: 0, max: 3000, noNaN: true }), y: fc.double({ min: 0, max: 2000, noNaN: true }) })

const actionArb: fc.Arbitrary<Action> = fc.oneof(
  fc.record({ kind: fc.constant('observe' as const), app: fc.option(appArb), screenshot: fc.boolean() }),
  fc.record({ kind: fc.constant('click' as const), app: fc.option(appArb), target: targetArb, point: pointArb, button: fc.constantFrom('left' as const, 'right' as const), count: fc.constantFrom(1 as const, 2 as const) }),
  fc.record({ kind: fc.constant('type' as const), app: fc.option(appArb), target: targetArb, textLength: fc.integer({ min: 1, max: 2000 }), hasNewline: fc.boolean() }),
  fc.record({ kind: fc.constant('keys' as const), app: fc.option(appArb), target: targetArb, keys: fc.constantFrom('return', 'cmd+a', 'tab', 'cmd+q', 'cmd+shift+n') }),
  fc.record({ kind: fc.constant('scroll' as const), app: fc.option(appArb), point: pointArb, direction: fc.constantFrom('up' as const, 'down' as const), amount: fc.integer({ min: 1, max: 25 }) }),
  fc.record({
    kind: fc.constant('drag' as const),
    app: fc.option(appArb),
    target: targetArb,
    dropApp: fc.option(appArb),
    dropTarget: targetArb,
    from: pointArb,
    to: pointArb,
    holdMs: fc.integer({ min: 0, max: 5000 }),
    durationMs: fc.integer({ min: 50, max: 5000 }),
    endHoldMs: fc.integer({ min: 0, max: 5000 }),
  }),
  fc.record({ kind: fc.constant('open_app' as const), app: appArb }),
  fc.record({ kind: fc.constant('wait' as const), app: fc.constant(null), seconds: fc.double({ min: 0.01, max: 10, noNaN: true }) }),
)

const okCtx = (over: Partial<PolicyContext> = {}): PolicyContext => ({
  taskActive: true,
  actionsThisTask: 0,
  taskStartedAt: 0,
  now: 1000,
  consecutiveErrors: 0,
  selfPids: [SELF_PID],
  mode: 'ask_risky',
  desktopBusy: false,
  ...over,
})

describe('policy engine properties', () => {
  it('never allows anything in a blocked app', () => {
    fc.assert(
      fc.property(actionArb, fc.constantFrom(...DEFAULT_POLICY.blockedApps), (action, bundleId) => {
        const a = { ...action, app: { name: 'X', bundleId, pid: 1 } } as Action
        expect(evaluate(a, DEFAULT_POLICY, okCtx()).decision).toBe('deny')
      }),
    )
  })

  it('never allows an action on a secure target', () => {
    fc.assert(
      fc.property(actionArb, (action) => {
        if (!('target' in action) || !action.target?.secure) return
        expect(evaluate(action, DEFAULT_POLICY, okCtx()).decision).toBe('deny')
      }),
    )
  })

  it('never allows acting on KiroGo itself', () => {
    fc.assert(
      fc.property(actionArb, (action) => {
        if (!action.app) return
        const a = { ...action, app: { ...action.app, pid: SELF_PID } } as Action
        expect(evaluate(a, DEFAULT_POLICY, okCtx()).decision).toBe('deny')
      }),
    )
  })

  it('denies everything once a limit is exceeded or no task runs', () => {
    const limits = DEFAULT_POLICY.limits
    const badCtx = fc.oneof(
      fc.constant(okCtx({ taskActive: false })),
      fc.integer({ min: limits.maxActionsPerTask, max: 10_000 }).map((n) => okCtx({ actionsThisTask: n })),
      fc.integer({ min: limits.maxTaskMs + 1, max: 10 ** 9 }).map((ms) => okCtx({ now: ms })),
      fc.integer({ min: limits.maxConsecutiveErrors, max: 100 }).map((n) => okCtx({ consecutiveErrors: n })),
    )
    fc.assert(
      fc.property(actionArb, badCtx, (action, ctx) => {
        expect(evaluate(action, DEFAULT_POLICY, ctx).decision).toBe('deny')
      }),
    )
  })

  it('always allows observing a non-blocked app', () => {
    fc.assert(
      fc.property(fc.constantFrom(...SAFE_APPS), fc.boolean(), (app, screenshot) => {
        expect(evaluate({ kind: 'observe', app, screenshot }, DEFAULT_POLICY, okCtx()).decision).toBe('allow')
      }),
    )
  })

  it('every verdict has a rule id, and every ask or deny explains itself', () => {
    fc.assert(
      fc.property(actionArb, (action) => {
        const v = evaluate(action, DEFAULT_POLICY, okCtx())
        expect(v.rule.length).toBeGreaterThan(0)
        if (v.decision !== 'allow') expect(v.reason.length).toBeGreaterThan(0)
      }),
    )
  })
})

const modeArb = fc.constantFrom<ApprovalMode>('ask_every', 'ask_risky', 'run_free')

describe('approval mode properties', () => {
  it('no mode ever allows what ask-when-risky denies', () => {
    fc.assert(
      fc.property(actionArb, modeArb, (action, mode) => {
        const base = evaluate(action, DEFAULT_POLICY, okCtx())
        const moded = evaluate(action, DEFAULT_POLICY, okCtx({ mode }))
        if (base.decision === 'deny') expect(moded).toEqual(base)
        else expect(moded.decision).not.toBe('deny')
      }),
    )
  })

  it('hard limits hold in every mode', () => {
    fc.assert(
      fc.property(actionArb, modeArb, fc.constantFrom(...DEFAULT_POLICY.blockedApps), (action, mode, bundleId) => {
        const blocked = { ...action, app: { name: 'X', bundleId, pid: 1 } } as Action
        expect(evaluate(blocked, DEFAULT_POLICY, okCtx({ mode })).decision).toBe('deny')
        expect(evaluate(action, DEFAULT_POLICY, okCtx({ mode, taskActive: false })).decision).toBe('deny')
        if ('target' in action && action.target?.secure) expect(evaluate(action, DEFAULT_POLICY, okCtx({ mode })).decision).toBe('deny')
      }),
    )
  })

  it('a glance task can only look, in every mode', () => {
    fc.assert(
      fc.property(actionArb, modeArb, (action, mode) => {
        const v = evaluate(action, DEFAULT_POLICY, okCtx({ mode, observeOnly: true }))
        if (action.kind !== 'observe' && action.kind !== 'wait') expect(v.decision).toBe('deny')
      }),
    )
  })

  it('run free never asks, and ask every time never allows input', () => {
    fc.assert(
      fc.property(actionArb, (action) => {
        expect(evaluate(action, DEFAULT_POLICY, okCtx({ mode: 'run_free' })).decision).not.toBe('ask')
        const every = evaluate(action, DEFAULT_POLICY, okCtx({ mode: 'ask_every' })).decision
        if (action.kind !== 'observe' && action.kind !== 'wait') expect(every).not.toBe('allow')
      }),
    )
  })

  it('a ghost without the desktop can do nothing on it, in any mode', () => {
    fc.assert(
      fc.property(actionArb, modeArb, (action, mode) => {
        const v = evaluate(action, DEFAULT_POLICY, okCtx({ mode, desktopBusy: true, desktopHolder: 'Pumpkin' }))
        expect(v.decision).toBe('deny')
        expect(v.rule).toBe('desktop_busy')
      }),
    )
  })

  it('observation is treated the same in every mode', () => {
    fc.assert(
      fc.property(fc.constantFrom(...SAFE_APPS), fc.boolean(), modeArb, (app, screenshot, mode) => {
        expect(evaluate({ kind: 'observe', app, screenshot }, DEFAULT_POLICY, okCtx({ mode })).decision).toBe('allow')
      }),
    )
  })
})

describe('policy engine examples', () => {
  const safari = SAFE_APPS[0]!
  const click = (label: string): Action => ({ kind: 'click', app: safari, target: { role: 'AXButton', label, secure: false }, point: { x: 1, y: 1 }, button: 'left', count: 1 })

  it('asks before risky clicks and allows ordinary ones', () => {
    expect(evaluate(click('Submit expense'), DEFAULT_POLICY, okCtx()).decision).toBe('ask')
    expect(evaluate(click('Send'), DEFAULT_POLICY, okCtx()).decision).toBe('ask')
    expect(evaluate(click('Amount'), DEFAULT_POLICY, okCtx()).decision).toBe('allow')
  })

  it('matches whole words only', () => {
    expect(matchRiskyWord('Sender name', DEFAULT_POLICY.riskyWords)).toBeNull()
    expect(matchRiskyWord('Postal code', DEFAULT_POLICY.riskyWords)).toBeNull()
    expect(matchRiskyWord('Delete receipt', DEFAULT_POLICY.riskyWords)).toBe('delete')
  })

  it('asks before Return and before text that ends in a newline', () => {
    expect(evaluate({ kind: 'keys', app: safari, target: null, keys: 'return' }, DEFAULT_POLICY, okCtx()).decision).toBe('ask')
    expect(evaluate({ kind: 'type', app: safari, target: null, textLength: 3, hasNewline: true }, DEFAULT_POLICY, okCtx()).decision).toBe('ask')
    expect(evaluate({ kind: 'type', app: safari, target: null, textLength: 3, hasNewline: false }, DEFAULT_POLICY, okCtx()).decision).toBe('allow')
  })

  const mirroring: AppRef = { name: 'iPhone Mirroring', bundleId: 'com.apple.ScreenContinuity', pid: 510 }
  const drag = (over: Partial<Extract<Action, { kind: 'drag' }>> = {}): Action => ({
    kind: 'drag',
    app: mirroring,
    target: null,
    dropApp: mirroring,
    dropTarget: null,
    from: { x: 100, y: 200 },
    to: { x: 300, y: 200 },
    holdMs: 1200,
    durationMs: 900,
    endHoldMs: 600,
    ...over,
  })

  it('allows rearranging iPhone Home Screen icons and judges both ends of a drag', () => {
    expect(evaluate(drag(), DEFAULT_POLICY, okCtx()).decision).toBe('allow')
    expect(evaluate(drag({ dropTarget: { role: 'AXButton', label: 'Trash', secure: false } }), DEFAULT_POLICY, okCtx()).decision).toBe('ask')
    expect(evaluate(drag({ dropApp: { name: 'Terminal', bundleId: 'com.apple.Terminal', pid: 520 } }), DEFAULT_POLICY, okCtx({ mode: 'run_free' })).decision).toBe('deny')
    expect(evaluate(drag({ dropApp: { name: 'KiroGo', bundleId: 'x', pid: SELF_PID } }), DEFAULT_POLICY, okCtx({ mode: 'run_free' })).decision).toBe('deny')
    expect(evaluate(drag({ dropTarget: { role: 'AXTextField', label: 'Password', secure: true } }), DEFAULT_POLICY, okCtx({ mode: 'run_free' })).decision).toBe('deny')
    expect(evaluate(drag({ dropApp: { name: 'Mail', bundleId: 'com.apple.mail', pid: 530 } }), DEFAULT_POLICY, okCtx()).decision).toBe('ask')
  })
})
