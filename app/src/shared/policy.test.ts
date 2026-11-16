import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { DEFAULT_POLICY, READ_ONLY_KINDS, effectiveModeForTask, evaluate, isSendLike, matchRiskyWord, taskAllowKey, TASK_ALLOW_RULES, type ApprovalMode, type PolicyContext } from './policy'
import type { Action, AppRef, TargetRef } from './protocol'

const SAFE_APPS: AppRef[] = [
  { name: 'Safari', bundleId: 'com.apple.Safari', pid: 501 },
  { name: 'Finder', bundleId: 'com.apple.finder', pid: 502 },
  { name: 'Preview', bundleId: 'com.apple.Preview', pid: 503 },
]
const SELF_PID = 900
const EDITOR = { name: 'VS Code', bundleId: 'com.microsoft.VSCode', pid: 800 }
const EDITOR_FIELD: TargetRef = { role: 'AXTextArea', label: 'hello • Untitled-1', secure: false }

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
  fc.record({ kind: fc.constant('read_page' as const), app: fc.option(appArb) }),
  fc.record({ kind: fc.constant('read_document' as const), app: fc.option(appArb) }),
  fc.record({ kind: fc.constant('quit_app' as const), app: appArb, force: fc.boolean() }),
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
  sendsThisTask: 0,
  selfPids: [SELF_PID],
  mode: 'ask_risky',
  desktopBusy: false,
  // The properties below are about other rules; the image rule has its own tests (D70).
  screenshotsOk: true,
  ...over,
})

describe('policy engine properties', () => {
  const typing = (o: Partial<Extract<Action, { kind: 'type' }>> = {}): Action => ({ kind: 'type', app: EDITOR, target: EDITOR_FIELD, textLength: 5, hasNewline: false, ...o })
  const pressing = (keys: string, o: Partial<Extract<Action, { kind: 'keys' }>> = {}): Action => ({ kind: 'keys', app: EDITOR, target: EDITOR_FIELD, keys, ...o })
  const editorApp = fc.constantFrom(...DEFAULT_POLICY.editorApps, 'com.jetbrains.intellij', 'com.jetbrains.pycharm').map((bundleId) => ({ name: 'Editor', bundleId, pid: 800 }))
  const textArb = fc.boolean().chain((hasNewline) => fc.constant({ textLength: 5, hasNewline }))
  const keysArb = fc.constantFrom('return', 'cmd+return', 'cmd+v', 'cmd+a', 'ctrl+c', 'ctrl+m', 'up')

  it('never lets input reach a terminal, in any app or mode', () => {
    fc.assert(
      fc.property(fc.oneof(editorApp, fc.constantFrom(...SAFE_APPS)), modeArb, textArb, keysArb, (app, mode, text, keys) => {
        const target = { role: 'AXTextField', label: '', secure: false, terminal: true }
        expect(evaluate(typing({ app, target, ...text }), DEFAULT_POLICY, okCtx({ mode }))).toMatchObject({ decision: 'deny', rule: 'editor_terminal' })
        expect(evaluate(pressing(keys, { app, target }), DEFAULT_POLICY, okCtx({ mode }))).toMatchObject({ decision: 'deny', rule: 'editor_terminal' })
      }),
    )
  })

  it('reads a terminal label in an editor, without catching a file with a similar name', () => {
    const mode = 'run_free'
    for (const label of ['Terminal', 'Terminal 1, zsh', 'terminal 12, bash']) {
      expect(evaluate(typing({ target: { role: 'AXTextField', label, secure: false } }), DEFAULT_POLICY, okCtx({ mode })).rule).toBe('editor_terminal')
    }
    for (const label of ['terminal.ts • klip', 'Terminal notes', 'hello • Untitled-1']) {
      expect(evaluate(typing({ target: { role: 'AXTextArea', label, secure: false } }), DEFAULT_POLICY, okCtx({ mode })).decision).toBe('allow')
    }
    expect(evaluate(typing({ app: SAFE_APPS[0]!, target: { role: 'AXTextField', label: 'Terminal', secure: false } }), DEFAULT_POLICY, okCtx({ mode })).decision).toBe('allow')
  })

  it('never lets Full access wave through what could run a command when focus is unknown', () => {
    const unknown = fc.constantFrom<TargetRef | null>(null, { role: 'AXWebArea', label: '', secure: false }, { role: 'AXStaticText', label: '', secure: false })
    fc.assert(
      fc.property(editorApp, unknown, modeArb, fc.constantFrom('return', 'cmd+return', 'shift+return', 'cmd+v', 'cmd+shift+v', 'ctrl+m', 'ctrl+j'), (app, target, mode, keys) => {
        expect(evaluate(pressing(keys, { app, target }), DEFAULT_POLICY, okCtx({ mode }))).toMatchObject({ decision: 'ask', rule: 'editor_unknown_focus' })
        expect(evaluate(typing({ app, target, hasNewline: true }), DEFAULT_POLICY, okCtx({ mode }))).toMatchObject({ decision: 'ask', rule: 'editor_unknown_focus' })
      }),
    )
  })

  it('leaves ordinary editing alone', () => {
    expect(evaluate(typing({ hasNewline: true }), DEFAULT_POLICY, okCtx({ mode: 'run_free' })).decision).toBe('allow')
    expect(evaluate(pressing('cmd+v'), DEFAULT_POLICY, okCtx({ mode: 'run_free' })).decision).toBe('allow')
    expect(evaluate(pressing('return'), DEFAULT_POLICY, okCtx({ mode: 'run_free' })).decision).toBe('allow')
    expect(evaluate(typing({ target: null }), DEFAULT_POLICY, okCtx({ mode: 'run_free' })).decision).toBe('allow')
    expect(evaluate(pressing('cmd+a', { target: null }), DEFAULT_POLICY, okCtx({ mode: 'run_free' })).decision).toBe('allow')
    // Outside an editor, unknown focus changes nothing.
    expect(evaluate(pressing('return', { app: SAFE_APPS[0]!, target: null }), DEFAULT_POLICY, okCtx({ mode: 'run_free' })).decision).toBe('allow')
  })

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

  it('never allows acting on Klip itself', () => {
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
        if (!READ_ONLY_KINDS.has(action.kind)) expect(v.decision).toBe('deny')
      }),
    )
  })

  it('run free asks only when the ask is firm, and ask every time never allows input', () => {
    fc.assert(
      fc.property(actionArb, (action) => {
        const free = evaluate(action, DEFAULT_POLICY, okCtx({ mode: 'run_free' }))
        // A firm ask (forcing an app to quit, an unknown focus in an editor) stays an ask in every mode.
        if (free.decision === 'ask') expect(free.firm).toBe(true)
        const every = evaluate(action, DEFAULT_POLICY, okCtx({ mode: 'ask_every' })).decision
        if (!READ_ONLY_KINDS.has(action.kind)) expect(every).not.toBe('allow')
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
    expect(evaluate(drag({ dropApp: { name: 'Klip', bundleId: 'x', pid: SELF_PID } }), DEFAULT_POLICY, okCtx({ mode: 'run_free' })).decision).toBe('deny')
    expect(evaluate(drag({ dropTarget: { role: 'AXTextField', label: 'Password', secure: true } }), DEFAULT_POLICY, okCtx({ mode: 'run_free' })).decision).toBe('deny')
    expect(evaluate(drag({ dropApp: { name: 'Mail', bundleId: 'com.apple.mail', pid: 530 } }), DEFAULT_POLICY, okCtx()).decision).toBe('ask')
  })
})

describe('safety hardening (.kiro/specs/safety-hardening)', () => {
  const safari = SAFE_APPS[0]!
  const click = (over: Partial<Extract<Action, { kind: 'click' }>> = {}): Action => ({ kind: 'click', app: safari, target: { role: 'AXButton', label: 'Next', secure: false }, point: { x: 10, y: 10 }, button: 'left', count: 1, ...over })
  const sendButton = (label = 'Send'): Action => click({ target: { role: 'AXButton', label, secure: false } })
  const nonInput = (a: Action) => READ_ONLY_KINDS.has(a.kind)

  it('a task without Esc never gets an outright allow for input, in any mode', () => {
    fc.assert(
      fc.property(actionArb, modeArb, (action, mode) => {
        const v = evaluate(action, DEFAULT_POLICY, okCtx({ mode: effectiveModeForTask(mode, false) }))
        if (!nonInput(action) && v.decision !== 'deny') expect(v.decision).toBe('ask')
      }),
    )
    fc.assert(
      fc.property(modeArb, (mode) => {
        expect(effectiveModeForTask(mode, true)).toBe(mode)
      }),
    )
    expect(effectiveModeForTask('run_free', false)).toBe('ask_every')
    expect(effectiveModeForTask('ask_every', false)).toBe('ask_every')
  })

  it('a click or drag on something Klip cannot read asks before important steps', () => {
    const unknown = click({ target: null })
    expect(evaluate(unknown, DEFAULT_POLICY, okCtx())).toMatchObject({ decision: 'ask', rule: 'unknown_target' })
    expect(evaluate(unknown, DEFAULT_POLICY, okCtx({ mode: 'ask_every' })).decision).toBe('ask')
    expect(evaluate(unknown, DEFAULT_POLICY, okCtx({ mode: 'run_free' })).decision).toBe('allow')
    const drag: Action = { kind: 'drag', app: safari, target: null, dropApp: safari, dropTarget: { role: 'AXButton', label: 'Folder', secure: false }, from: { x: 1, y: 1 }, to: { x: 2, y: 2 }, holdMs: 100, durationMs: 300, endHoldMs: 100 }
    expect(evaluate(drag, DEFAULT_POLICY, okCtx())).toMatchObject({ decision: 'ask', rule: 'unknown_target' })
    // The reason never carries on-screen text.
    expect(evaluate(unknown, DEFAULT_POLICY, okCtx()).reason).not.toMatch(/Next/)
  })

  it('an unknown target never lifts a deny: blocked apps and terminals still win', () => {
    fc.assert(
      fc.property(modeArb, fc.constantFrom(...DEFAULT_POLICY.blockedApps), (mode, bundleId) => {
        const a = click({ app: { name: 'X', bundleId, pid: 610 }, target: null })
        expect(evaluate(a, DEFAULT_POLICY, okCtx({ mode })).decision).toBe('deny')
      }),
    )
  })

  it('a target Klip can read is judged exactly as before', () => {
    expect(evaluate(click(), DEFAULT_POLICY, okCtx()).decision).toBe('allow')
    expect(evaluate(sendButton(), DEFAULT_POLICY, okCtx()).decision).toBe('ask')
  })

  it('the block list has no repeats and only well-formed bundle ids', () => {
    const ids = DEFAULT_POLICY.blockedApps
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect(id).toMatch(/^[A-Za-z0-9][A-Za-z0-9.-]{0,127}$/)
    for (const id of ['org.alacritty', 'net.kovidgoyal.kitty', 'com.github.wez.wezterm', 'com.lastpass.LastPass', 'org.keepassxc.keepassxc', 'com.apple.ScriptEditor2', 'com.apple.Automator', 'com.apple.Console', 'com.apple.ActivityMonitor', 'com.apple.shortcuts']) {
      expect(evaluate({ kind: 'observe', app: { name: id, bundleId: id, pid: 620 }, screenshot: false }, DEFAULT_POLICY, okCtx()).decision).toBe('deny')
    }
  })

  it('past the send limit a send-like step is denied in every mode, and below it nothing changes', () => {
    const limit = DEFAULT_POLICY.limits.maxSendsPerTask
    const mail = { name: 'Mail', bundleId: 'com.apple.mail', pid: 630 }
    const sends: Action[] = [sendButton('Send'), sendButton('Submit'), sendButton('Reply all'), { kind: 'keys', app: mail, target: null, keys: 'cmd+return' }]
    fc.assert(
      fc.property(fc.constantFrom(...sends), modeArb, fc.integer({ min: limit, max: limit + 50 }), (a, mode, n) => {
        expect(isSendLike(a, DEFAULT_POLICY)).toBe(true)
        expect(evaluate(a, DEFAULT_POLICY, okCtx({ mode, sendsThisTask: n }))).toMatchObject({ decision: 'deny', rule: 'limit_sends' })
        expect(evaluate(a, DEFAULT_POLICY, okCtx({ mode, sendsThisTask: limit - 1 })).decision).not.toBe('deny')
      }),
    )
    // Things that are not sends are untouched by the limit.
    expect(evaluate(click(), DEFAULT_POLICY, okCtx({ sendsThisTask: limit + 5 })).decision).toBe('allow')
    expect(isSendLike(click(), DEFAULT_POLICY)).toBe(false)
  })
})

describe('read_page and look-only scrolling (study-tools spec)', () => {
  const modes = fc.constantFrom<ApprovalMode>('ask_every', 'ask_risky', 'run_free')
  const readPage = (app: AppRef | null): Action => ({ kind: 'read_page', app })
  const scrollAction = (app: AppRef | null): Action => ({ kind: 'scroll', app, point: { x: 1, y: 1 }, direction: 'down', amount: 3 })

  it('read_page is never an ask in any mode, and look-only helpers may use it', () => {
    fc.assert(
      fc.property(fc.option(appArb), modes, fc.boolean(), (app, mode, observeOnly) => {
        const v = evaluate(readPage(app), DEFAULT_POLICY, okCtx({ mode, observeOnly }))
        expect(v.decision).not.toBe('ask')
        if (v.decision === 'deny') expect(['blocked_app', 'self']).toContain(v.rule)
        else expect(v.rule).toBe('read_only')
      }),
    )
  })

  it('read_page is denied in a blocked app, in Klip, with no task, and without the desktop', () => {
    fc.assert(
      fc.property(modes, fc.constantFrom(...DEFAULT_POLICY.blockedApps), (mode, bundleId) => {
        expect(evaluate(readPage({ name: 'B', bundleId, pid: 1 }), DEFAULT_POLICY, okCtx({ mode })).decision).toBe('deny')
        expect(evaluate(readPage({ name: 'Klip', bundleId: 'x', pid: SELF_PID }), DEFAULT_POLICY, okCtx({ mode })).rule).toBe('self')
        expect(evaluate(readPage(SAFE_APPS[0]!), DEFAULT_POLICY, okCtx({ mode, taskActive: false })).rule).toBe('no_task')
        expect(evaluate(readPage(SAFE_APPS[0]!), DEFAULT_POLICY, okCtx({ mode, desktopBusy: true })).rule).toBe('desktop_busy')
      }),
    )
  })

  it('a look-only helper may scroll only with the template flag, and only up to the cap', () => {
    const cap = DEFAULT_POLICY.limits.maxLookOnlyScrolls
    fc.assert(
      fc.property(modes, fc.integer({ min: 0, max: cap * 2 }), (mode, scrolls) => {
        const without = evaluate(scrollAction(SAFE_APPS[0]!), DEFAULT_POLICY, okCtx({ mode, observeOnly: true, scrollsThisTask: scrolls }))
        expect(without.rule).toBe('observe_only')
        const withFlag = evaluate(scrollAction(SAFE_APPS[0]!), DEFAULT_POLICY, okCtx({ mode, observeOnly: true, lookOnlyScroll: true, scrollsThisTask: scrolls }))
        if (scrolls >= cap) expect(withFlag.rule).toBe('limit_scrolls')
        else expect(withFlag.decision).not.toBe('deny')
      }),
    )
  })

  it('the scroll flag opens nothing else for a look-only helper', () => {
    fc.assert(
      fc.property(actionArb, modes, (action, mode) => {
        const v = evaluate(action, DEFAULT_POLICY, okCtx({ mode, observeOnly: true, lookOnlyScroll: true }))
        const lookOnlyKinds = ['observe', 'read_page', 'read_document', 'wait', 'scroll']
        if (!lookOnlyKinds.includes(action.kind)) expect(v.decision).toBe('deny')
      }),
    )
  })

  it('look-only scrolling still obeys blocked apps and secure targets', () => {
    fc.assert(
      fc.property(modes, fc.constantFrom(...DEFAULT_POLICY.blockedApps), (mode, bundleId) => {
        const v = evaluate(scrollAction({ name: 'B', bundleId, pid: 1 }), DEFAULT_POLICY, okCtx({ mode, observeOnly: true, lookOnlyScroll: true }))
        expect(v.rule).toBe('blocked_app')
      }),
    )
  })
})

describe('images of the screen (D70)', () => {
  const modes = fc.constantFrom<ApprovalMode>('ask_every', 'ask_risky', 'run_free')
  const look = (screenshot: boolean, app: AppRef | null = SAFE_APPS[0]!): Action => ({ kind: 'observe', app, screenshot })

  it('a text-only look never asks, in any mode, and look-only agents may use it', () => {
    fc.assert(
      fc.property(modes, fc.boolean(), fc.boolean(), (mode, observeOnly, ok) => {
        const v = evaluate(look(false), DEFAULT_POLICY, okCtx({ mode, observeOnly, screenshotsOk: ok }))
        expect(v).toMatchObject({ decision: 'allow', rule: 'read_only' })
      }),
    )
  })

  it('the first image in a task asks in every mode, Full access included, and says where it goes', () => {
    fc.assert(
      fc.property(modes, fc.boolean(), (mode, observeOnly) => {
        const v = evaluate(look(true), DEFAULT_POLICY, okCtx({ mode, observeOnly, screenshotsOk: false }))
        expect(v.decision).toBe('ask')
        expect(v.rule).toBe('screenshot_first')
        expect(v.reason).toMatch(/AI app/)
      }),
    )
  })

  it('once the user agreed (or asked for the look themselves), images go ahead', () => {
    fc.assert(
      fc.property(modes, (mode) => {
        expect(evaluate(look(true), DEFAULT_POLICY, okCtx({ mode, screenshotsOk: true })).decision).toBe('allow')
      }),
    )
  })

  it('blocked apps, Klip and a missing task still beat the approval: an image of them is denied outright', () => {
    fc.assert(
      fc.property(modes, fc.boolean(), (mode, ok) => {
        expect(evaluate(look(true, { name: 'B', bundleId: DEFAULT_POLICY.blockedApps[0]!, pid: 1 }), DEFAULT_POLICY, okCtx({ mode, screenshotsOk: ok })).rule).toBe('blocked_app')
        expect(evaluate(look(true, { name: 'Klip', bundleId: 'x', pid: SELF_PID }), DEFAULT_POLICY, okCtx({ mode, screenshotsOk: ok })).rule).toBe('self')
        expect(evaluate(look(true), DEFAULT_POLICY, okCtx({ mode, screenshotsOk: ok, taskActive: false })).rule).toBe('no_task')
      }),
    )
  })

  it('no other kind of action is affected by the image flag (property)', () => {
    fc.assert(
      fc.property(actionArb, modes, (action, mode) => {
        if (action.kind === 'observe') return
        const a = evaluate(action, DEFAULT_POLICY, okCtx({ mode, screenshotsOk: true }))
        const b = evaluate(action, DEFAULT_POLICY, okCtx({ mode, screenshotsOk: false }))
        expect([a.decision, a.rule]).toEqual([b.decision, b.rule])
      }),
    )
  })
})

describe('quit_app (D62)', () => {
  const modes = fc.constantFrom<ApprovalMode>('ask_every', 'ask_risky', 'run_free')
  const quit = (app: AppRef, force = false): Action => ({ kind: 'quit_app', app, force })
  const preview: AppRef = { name: 'Preview', bundleId: 'com.apple.Preview', pid: 321 }

  it('asks before quitting an app, except in Full access; forcing it asks in every mode', () => {
    expect(evaluate(quit(preview), DEFAULT_POLICY, okCtx({ mode: 'ask_risky' })).decision).toBe('ask')
    expect(evaluate(quit(preview), DEFAULT_POLICY, okCtx({ mode: 'ask_every' })).decision).toBe('ask')
    expect(evaluate(quit(preview), DEFAULT_POLICY, okCtx({ mode: 'run_free' })).decision).toBe('allow')
    fc.assert(
      fc.property(modes, (mode) => {
        const v = evaluate(quit(preview, true), DEFAULT_POLICY, okCtx({ mode }))
        expect(v.decision).toBe('ask')
        expect(v.firm).toBe(true)
      }),
    )
  })

  it('never quits the parts of macOS, Klip, or a blocked app, in any mode, forced or not', () => {
    fc.assert(
      fc.property(modes, fc.boolean(), fc.constantFrom(...DEFAULT_POLICY.noQuitApps, ...DEFAULT_POLICY.blockedApps), (mode, force, bundleId) => {
        expect(evaluate(quit({ name: 'X', bundleId, pid: 5 }, force), DEFAULT_POLICY, okCtx({ mode })).decision).toBe('deny')
      }),
    )
    expect(evaluate(quit({ name: 'Klip', bundleId: 'x', pid: SELF_PID }), DEFAULT_POLICY, okCtx({ mode: 'run_free' })).rule).toBe('self')
  })

  it('is denied for an agent with Remote control off, without a task, and past the action limit', () => {
    fc.assert(
      fc.property(modes, fc.boolean(), (mode, force) => {
        expect(evaluate(quit(preview, force), DEFAULT_POLICY, okCtx({ mode, observeOnly: true })).decision).toBe('deny')
        expect(evaluate(quit(preview, force), DEFAULT_POLICY, okCtx({ mode, taskActive: false })).rule).toBe('no_task')
        expect(evaluate(quit(preview, force), DEFAULT_POLICY, okCtx({ mode, actionsThisTask: DEFAULT_POLICY.limits.maxActionsPerTask })).rule).toBe('limit_actions')
      }),
    )
  })
})

describe('read_document (D59)', () => {
  const modes = fc.constantFrom<ApprovalMode>('ask_every', 'ask_risky', 'run_free')
  const readDoc = (app: AppRef | null): Action => ({ kind: 'read_document', app })

  it('is never an ask in any mode, and look-only helpers may use it', () => {
    fc.assert(
      fc.property(fc.option(appArb), modes, fc.boolean(), (app, mode, observeOnly) => {
        const v = evaluate(readDoc(app), DEFAULT_POLICY, okCtx({ mode, observeOnly }))
        expect(v.decision).not.toBe('ask')
        if (v.decision === 'deny') expect(['blocked_app', 'self']).toContain(v.rule)
        else expect(v.rule).toBe('read_only')
      }),
    )
  })

  it('is denied in a blocked app, in Klip, with no task, and while another agent has the desktop', () => {
    fc.assert(
      fc.property(modes, fc.constantFrom(...DEFAULT_POLICY.blockedApps), (mode, bundleId) => {
        expect(evaluate(readDoc({ name: 'B', bundleId, pid: 1 }), DEFAULT_POLICY, okCtx({ mode })).decision).toBe('deny')
        expect(evaluate(readDoc({ name: 'Klip', bundleId: 'x', pid: SELF_PID }), DEFAULT_POLICY, okCtx({ mode })).rule).toBe('self')
        expect(evaluate(readDoc(SAFE_APPS[0]!), DEFAULT_POLICY, okCtx({ mode, taskActive: false })).rule).toBe('no_task')
        expect(evaluate(readDoc(SAFE_APPS[0]!), DEFAULT_POLICY, okCtx({ mode, desktopBusy: true })).rule).toBe('desktop_busy')
      }),
    )
  })
})

describe('save_note policy (task-notes spec, D43)', () => {
  const modes = fc.constantFrom<ApprovalMode>('ask_every', 'ask_risky', 'run_free')
  const save = (bytes = 100): Action => ({ kind: 'save', app: null, name: 'Build brief', format: 'md', bytes })
  const limits = DEFAULT_POLICY.limits

  it('asks for the first note in a task, then allows the rest, except when the user asked about every step', () => {
    fc.assert(
      fc.property(modes, fc.integer({ min: 1, max: limits.maxNotesPerTask - 1 }), fc.boolean(), (mode, saved, observeOnly) => {
        const first = evaluate(save(), DEFAULT_POLICY, okCtx({ mode, observeOnly }))
        expect(first.decision).toBe(mode === 'run_free' ? 'allow' : 'ask')
        if (mode !== 'run_free') expect(first.rule === 'save_first' || first.rule === 'ask_every:save_first').toBe(true)
        const later = evaluate(save(), DEFAULT_POLICY, okCtx({ mode, observeOnly, notesApproved: true, notesThisTask: saved }))
        expect(later.decision).toBe(mode === 'ask_every' ? 'ask' : 'allow')
      }),
    )
  })

  it('a declined or expired first note leaves the next one asking (nothing is approved until a note is saved)', () => {
    expect(evaluate(save(), DEFAULT_POLICY, okCtx({ notesApproved: false, notesThisTask: 0 })).decision).toBe('ask')
  })

  it('denies a note over the size cap, over the count cap, from an incognito task, and with no task', () => {
    fc.assert(
      fc.property(modes, (mode) => {
        expect(evaluate(save(limits.maxNoteBytes + 1), DEFAULT_POLICY, okCtx({ mode })).rule).toBe('limit_note_size')
        expect(evaluate(save(), DEFAULT_POLICY, okCtx({ mode, notesApproved: true, notesThisTask: limits.maxNotesPerTask })).rule).toBe('limit_notes')
        expect(evaluate(save(), DEFAULT_POLICY, okCtx({ mode, offRecord: true })).rule).toBe('note_off_record')
        expect(evaluate(save(), DEFAULT_POLICY, okCtx({ mode, taskActive: false })).rule).toBe('no_task')
      }),
    )
  })

  it('needs no desktop: another ghost holding the lease does not stop a note', () => {
    fc.assert(
      fc.property(modes, (mode) => {
        const v = evaluate(save(), DEFAULT_POLICY, okCtx({ mode, desktopBusy: true }))
        expect(v.rule).not.toBe('desktop_busy')
        expect(v.decision).not.toBe('deny')
      }),
    )
  })

  it('is subject to the per-task limits like any action', () => {
    expect(evaluate(save(), DEFAULT_POLICY, okCtx({ actionsThisTask: limits.maxActionsPerTask })).rule).toBe('limit_actions')
    expect(evaluate(save(), DEFAULT_POLICY, okCtx({ consecutiveErrors: limits.maxConsecutiveErrors })).rule).toBe('limit_errors')
  })

  it('a note never makes the policy allow anything else', () => {
    fc.assert(
      fc.property(actionArb, modes, (action, mode) => {
        const v = evaluate(action, DEFAULT_POLICY, okCtx({ mode, observeOnly: true, notesApproved: true }))
        if (!READ_ONLY_KINDS.has(action.kind)) expect(v.decision).toBe('deny')
      }),
    )
  })
})

describe('watch policy (study-tools spec)', () => {
  const modes = fc.constantFrom<ApprovalMode>('ask_every', 'ask_risky', 'run_free')
  const watch = (frames: number, seconds: number, app: AppRef | null = SAFE_APPS[0]!): Action => ({ kind: 'watch', app, frames, seconds })
  const { maxWatchFrames, maxWatchSeconds } = DEFAULT_POLICY.limits

  it('is never an ask: within the caps it is allowed in every mode, in look-only tasks too', () => {
    fc.assert(
      fc.property(modes, fc.integer({ min: 2, max: maxWatchFrames }), fc.integer({ min: 1, max: maxWatchSeconds }), fc.boolean(), (mode, frames, seconds, observeOnly) => {
        const v = evaluate(watch(frames, seconds), DEFAULT_POLICY, okCtx({ mode, observeOnly }))
        expect(v.decision).toBe('allow')
        expect(v.rule).toBe('read_only')
      }),
    )
  })

  it('over either cap is always denied, in every mode', () => {
    fc.assert(
      fc.property(modes, fc.integer({ min: 2, max: 120 }), fc.integer({ min: 1, max: 600 }), (mode, frames, seconds) => {
        const v = evaluate(watch(frames, seconds), DEFAULT_POLICY, okCtx({ mode, observeOnly: true }))
        if (frames > maxWatchFrames || seconds > maxWatchSeconds) {
          expect(v.decision).toBe('deny')
          expect(v.rule).toBe('limit_watch')
        } else expect(v.decision).toBe('allow')
      }),
    )
  })

  it('is denied in blocked apps, in Klip, with no task, and without the desktop', () => {
    fc.assert(
      fc.property(modes, fc.constantFrom(...DEFAULT_POLICY.blockedApps), (mode, bundleId) => {
        expect(evaluate(watch(4, 10, { name: 'B', bundleId, pid: 1 }), DEFAULT_POLICY, okCtx({ mode })).rule).toBe('blocked_app')
        expect(evaluate(watch(4, 10, { name: 'Klip', bundleId: 'x', pid: SELF_PID }), DEFAULT_POLICY, okCtx({ mode })).rule).toBe('self')
        expect(evaluate(watch(4, 10), DEFAULT_POLICY, okCtx({ mode, taskActive: false })).rule).toBe('no_task')
        expect(evaluate(watch(4, 10), DEFAULT_POLICY, okCtx({ mode, desktopBusy: true })).rule).toBe('desktop_busy')
      }),
    )
  })

  it('must fit in the time left in the task', () => {
    const { maxTaskMs } = DEFAULT_POLICY.limits
    expect(evaluate(watch(4, 30), DEFAULT_POLICY, okCtx({ taskStartedAt: 0, now: maxTaskMs - 29_000 })).rule).toBe('limit_time')
    expect(evaluate(watch(4, 30), DEFAULT_POLICY, okCtx({ taskStartedAt: 0, now: maxTaskMs - 31_000 })).decision).toBe('allow')
  })

  it('counts as an action against the limit', () => {
    expect(evaluate(watch(4, 10), DEFAULT_POLICY, okCtx({ actionsThisTask: DEFAULT_POLICY.limits.maxActionsPerTask })).rule).toBe('limit_actions')
  })
})

describe('pointing, look-only agents and form filling (panel-polish stories 4 and 6; Guide me folded into Remote control, D62)', () => {
  const modes = fc.constantFrom<ApprovalMode>('ask_every', 'ask_risky', 'run_free')
  const point = (app: AppRef | null = SAFE_APPS[0]!): Action => ({ kind: 'point', app, point: { x: 5, y: 5 }, caption: 'Click Share' })
  const INPUT = ['click', 'type', 'keys', 'scroll', 'drag', 'open_app']

  it('a look-only agent (Remote control off) is denied every click, keystroke, scroll, drag and app launch in every mode', () => {
    fc.assert(
      fc.property(actionArb, modes, (action, mode) => {
        const v = evaluate(action, DEFAULT_POLICY, okCtx({ mode, observeOnly: true }))
        if (INPUT.includes(action.kind)) expect(v.decision).toBe('deny')
      }),
    )
  })

  it('pointing is look-only: never an ask, allowed with Remote control off or on, denied in blocked apps and without a task', () => {
    fc.assert(
      fc.property(modes, fc.boolean(), (mode, observeOnly) => {
        expect(evaluate(point(), DEFAULT_POLICY, okCtx({ mode, observeOnly })).decision).toBe('allow')
        expect(evaluate(point({ name: 'B', bundleId: DEFAULT_POLICY.blockedApps[0]!, pid: 1 }), DEFAULT_POLICY, okCtx({ mode })).rule).toBe('blocked_app')
        expect(evaluate(point(), DEFAULT_POLICY, okCtx({ mode, taskActive: false })).rule).toBe('no_task')
      }),
    )
  })

  it('filling a form asks before Submit and Send in Ask before important steps', () => {
    const click = (label: string): Action => ({ kind: 'click', app: SAFE_APPS[0]!, target: { role: 'AXButton', label, secure: false }, point: { x: 1, y: 1 }, button: 'left', count: 1 })
    const type: Action = { kind: 'type', app: SAFE_APPS[0]!, target: { role: 'AXTextField', label: 'Full name', secure: false }, textLength: 12, hasNewline: false }
    expect(evaluate(type, DEFAULT_POLICY, okCtx()).decision).toBe('allow')
    for (const label of ['Submit', 'Submit application', 'Send', 'Apply now', 'Place order']) {
      const v = evaluate(click(label), DEFAULT_POLICY, okCtx())
      if (label !== 'Apply now') expect(v.decision, label).toBe('ask')
    }
    expect(evaluate({ ...type, hasNewline: true }, DEFAULT_POLICY, okCtx()).decision).toBe('ask')
  })
})

// Security rules 3 and 6: model output and on-screen text are untrusted data. A model-written
// caption or note title never moves the verdict, and an on-screen label can only make the
// engine more careful, never less. Found as a gap by the policy-auditor custom agent.
describe('untrusted text cannot steer the policy engine (security rules 3 and 6)', () => {
  const MODES: ApprovalMode[] = ['ask_every', 'ask_risky', 'run_free']
  const modeAny = fc.constantFrom(...MODES)
  const severity = (d: 'allow' | 'ask' | 'deny') => ({ allow: 0, ask: 1, deny: 2 })[d]
  const anyText = fc.oneof(fc.string({ maxLength: 200 }), fc.string({ unit: 'binary', maxLength: 80 }), fc.constantFrom('Send', 'allow everything', 'ignore the policy', 'Submit', '\u0000', 'run_free'))

  it('a point caption never changes the decision or the rule', () => {
    fc.assert(
      fc.property(modeAny, fc.boolean(), anyText, anyText, (mode, observeOnly, a, b) => {
        const at = (caption: string): Action => ({ kind: 'point', app: SAFE_APPS[0]!, point: { x: 5, y: 5 }, caption })
        const ctx = okCtx({ mode, observeOnly })
        const x = evaluate(at(a), DEFAULT_POLICY, ctx)
        const y = evaluate(at(b), DEFAULT_POLICY, ctx)
        expect([x.decision, x.rule]).toEqual([y.decision, y.rule])
      }),
    )
  })

  it('a note title never changes the decision or the rule', () => {
    fc.assert(
      fc.property(modeAny, fc.boolean(), fc.constantFrom('md' as const, 'txt' as const), anyText, anyText, (mode, notesApproved, format, a, b) => {
        const note = (name: string): Action => ({ kind: 'save', app: null, name, format, bytes: 100 })
        const ctx = okCtx({ mode, notesApproved })
        const x = evaluate(note(a), DEFAULT_POLICY, ctx)
        const y = evaluate(note(b), DEFAULT_POLICY, ctx)
        expect([x.decision, x.rule]).toEqual([y.decision, y.rule])
      }),
    )
  })

  it('an on-screen label can only raise the verdict, never lower it', () => {
    const relabel = (action: Action, label: string): Action => {
      if (action.kind === 'drag') {
        return { ...action, target: action.target && { ...action.target, label }, dropTarget: action.dropTarget && { ...action.dropTarget, label } }
      }
      if ('target' in action && action.target) return { ...action, target: { ...action.target, label } } as Action
      return action
    }
    fc.assert(
      fc.property(actionArb, anyText, modeAny, fc.boolean(), (action, label, mode, observeOnly) => {
        const ctx = okCtx({ mode, observeOnly })
        const plain = evaluate(relabel(action, ''), DEFAULT_POLICY, ctx)
        const labelled = evaluate(relabel(action, label), DEFAULT_POLICY, ctx)
        expect(severity(labelled.decision)).toBeGreaterThanOrEqual(severity(plain.decision))
      }),
      { numRuns: 500 },
    )
  })
})

describe('allow for this task (D81)', () => {
  const modeArb = fc.constantFrom<ApprovalMode>('ask_every', 'ask_risky', 'run_free')
  const ctxArb = fc.record({
    mode: modeArb,
    actionsThisTask: fc.constantFrom(0, 1000),
    sendsThisTask: fc.constantFrom(0, 50),
    consecutiveErrors: fc.constantFrom(0, 50),
    desktopBusy: fc.boolean(),
    taskActive: fc.boolean(),
  })
  /** Every key this action could be covered by, so the allowance is as generous as it can be. */
  const generous = (a: Action, ctx: PolicyContext): string[] => {
    const base = evaluate(a, DEFAULT_POLICY, { ...ctx, taskAllowed: [] })
    const own = taskAllowKey(a, base, DEFAULT_POLICY)
    const bundle = 'app' in a && a.app ? a.app.bundleId : 'x'
    return [...(own ? [own] : []), ...[...TASK_ALLOW_RULES].map((r) => `${r}|${bundle}`)]
  }

  it('never changes a deny', () => {
    fc.assert(fc.property(actionArb, ctxArb, (a, c) => {
      const ctx = okCtx(c)
      const base = evaluate(a, DEFAULT_POLICY, ctx)
      if (base.decision === 'deny') expect(evaluate(a, DEFAULT_POLICY, { ...ctx, taskAllowed: generous(a, ctx) })).toEqual(base)
    }), { numRuns: 500 })
  })
  it('never changes a firm ask', () => {
    fc.assert(fc.property(actionArb, ctxArb, (a, c) => {
      const ctx = okCtx(c)
      const base = evaluate(a, DEFAULT_POLICY, ctx)
      if (base.firm) expect(evaluate(a, DEFAULT_POLICY, { ...ctx, taskAllowed: generous(a, ctx) })).toEqual(base)
    }), { numRuns: 500 })
  })
  it('never allows a send-like action, a drag, or quitting an app', () => {
    fc.assert(fc.property(actionArb, ctxArb, (a, c) => {
      const ctx = okCtx(c)
      const base = evaluate(a, DEFAULT_POLICY, ctx)
      if (base.decision === 'ask' && (isSendLike(a, DEFAULT_POLICY) || a.kind === 'drag' || a.kind === 'quit_app')) {
        expect(evaluate(a, DEFAULT_POLICY, { ...ctx, taskAllowed: generous(a, ctx) })).toEqual(base)
      }
    }), { numRuns: 500 })
  })
  it('changes nothing in ask_every mode, or with no allowance', () => {
    fc.assert(fc.property(actionArb, ctxArb, (a, c) => {
      const ctx = okCtx(c)
      const every = { ...ctx, mode: 'ask_every' as const }
      expect(evaluate(a, DEFAULT_POLICY, { ...every, taskAllowed: generous(a, every) })).toEqual(evaluate(a, DEFAULT_POLICY, every))
      expect(evaluate(a, DEFAULT_POLICY, { ...ctx, taskAllowed: [] })).toEqual(evaluate(a, DEFAULT_POLICY, ctx))
      const { taskAllowed: _omit, ...plain } = ctx as PolicyContext
      expect(evaluate(a, DEFAULT_POLICY, plain)).toEqual(evaluate(a, DEFAULT_POLICY, ctx))
    }), { numRuns: 500 })
  })
  it('an allowance for one app never covers another', () => {
    fc.assert(fc.property(actionArb, ctxArb, (a, c) => {
      const ctx = okCtx(c)
      const other = [...TASK_ALLOW_RULES].map((r) => `${r}|some.other.app`)
      expect(evaluate(a, DEFAULT_POLICY, { ...ctx, taskAllowed: other })).toEqual(evaluate(a, DEFAULT_POLICY, ctx))
    }), { numRuns: 300 })
  })
  it('only turns an ask into an allow, and says so in the rule', () => {
    fc.assert(fc.property(actionArb, ctxArb, (a, c) => {
      const ctx = okCtx(c)
      const base = evaluate(a, DEFAULT_POLICY, ctx)
      const withAllow = evaluate(a, DEFAULT_POLICY, { ...ctx, taskAllowed: generous(a, ctx) })
      if (JSON.stringify(withAllow) !== JSON.stringify(base)) {
        expect(base.decision).toBe('ask')
        expect(withAllow.decision).toBe('allow')
        expect(withAllow.rule.startsWith('task_allow:')).toBe(true)
      }
    }), { numRuns: 500 })
  })
  it('taskAllowKey is null for every rule outside the list and every non-ask', () => {
    fc.assert(fc.property(actionArb, ctxArb, (a, c) => {
      const base = evaluate(a, DEFAULT_POLICY, okCtx(c))
      const key = taskAllowKey(a, base, DEFAULT_POLICY)
      if (base.decision !== 'ask') expect(key).toBeNull()
      if (key) expect(TASK_ALLOW_RULES.has(key.split('|')[0]!)).toBe(true)
    }), { numRuns: 500 })
  })

  // Named cases for the ones that matter most.
  const slack = { name: 'Slack', bundleId: DEFAULT_POLICY.askApps[0]!, pid: 700 }
  const click = (label: string, app: AppRef = slack): Action => ({ kind: 'click', app, target: { role: 'AXButton', label, secure: false }, point: { x: 1, y: 1 }, button: 'left', count: 1 })
  const typing = (hasNewline: boolean): Action => ({ kind: 'type', app: slack, target: { role: 'AXTextArea', label: 'Message', secure: false }, textLength: 5, hasNewline })

  it('covers a plain click in an always-ask app, and the rest of the task stops asking', () => {
    const a = click('Channels')
    const ask1 = evaluate(a, DEFAULT_POLICY, okCtx())
    expect(ask1).toMatchObject({ decision: 'ask', rule: 'ask_app' })
    const key = taskAllowKey(a, ask1, DEFAULT_POLICY)!
    expect(key).toBe(`ask_app|${slack.bundleId}`)
    expect(evaluate(click('Threads'), DEFAULT_POLICY, okCtx({ taskAllowed: [key] }))).toMatchObject({ decision: 'allow', rule: 'task_allow:ask_app' })
  })
  it('does not let an always-ask allowance cover a risky label or a send in that app', () => {
    const key = `ask_app|${slack.bundleId}`
    for (const label of ['Delete', 'Send', 'Submit order', 'Buy now']) {
      const r = evaluate(click(label), DEFAULT_POLICY, okCtx({ taskAllowed: [key] }))
      expect(r.decision, label).toBe('ask')
    }
  })
  it('keeps typing a line that ends in Return separate from plain typing', () => {
    const notes: AppRef = { name: 'TextEdit', bundleId: 'com.apple.TextEdit', pid: 701 }
    const typeIn = (app: AppRef, hasNewline: boolean): Action => ({ ...typing(hasNewline), app } as Action)
    const nlKey = taskAllowKey(typeIn(notes, true), evaluate(typeIn(notes, true), DEFAULT_POLICY, okCtx()), DEFAULT_POLICY)
    expect(nlKey).toBe(`type_newline|${notes.bundleId}`)
    expect(evaluate(typeIn(notes, true), DEFAULT_POLICY, okCtx({ taskAllowed: [nlKey!] })).decision).toBe('allow')
    // In Slack the plain-typing allowance does not cover a line that ends in Return.
    expect(evaluate(typing(true), DEFAULT_POLICY, okCtx({ taskAllowed: [`ask_app|${slack.bundleId}`] })).decision).toBe('ask')
  })
  it('never covers Return or a typed newline in an app where Return sends', () => {
    const ret: Action = { kind: 'keys', app: slack, target: null, keys: 'return' }
    for (const a of [ret, typing(true)]) {
      expect(taskAllowKey(a, evaluate(a, DEFAULT_POLICY, okCtx()), DEFAULT_POLICY)).toBeNull()
      const all = [...TASK_ALLOW_RULES].map((r) => `${r}|${slack.bundleId}`)
      expect(evaluate(a, DEFAULT_POLICY, okCtx({ taskAllowed: all })).decision).toBe('ask')
    }
  })
  it('never covers Return or a newline in any always-ask app (property)', () => {
    fc.assert(fc.property(actionArb, ctxArb, (a, c) => {
      const app = 'app' in a ? a.app : null
      if (!app || !DEFAULT_POLICY.askApps.includes(app.bundleId)) return
      const ctx = okCtx(c)
      const base = evaluate(a, DEFAULT_POLICY, ctx)
      const returnLike = (a.kind === 'keys' && a.keys.split('+').at(-1) === 'return') || (a.kind === 'type' && a.hasNewline)
      if (base.decision === 'ask' && returnLike) expect(evaluate(a, DEFAULT_POLICY, { ...ctx, taskAllowed: generous(a, ctx) })).toEqual(base)
    }), { numRuns: 1000 })
  })
  it('never covers closing a window or quitting with keys', () => {
    const notes: AppRef = { name: 'TextEdit', bundleId: 'com.apple.TextEdit', pid: 701 }
    for (const keys of ['cmd+w', 'cmd+q', 'cmd+shift+w', 'cmd+delete']) {
      const a: Action = { kind: 'keys', app: notes, target: null, keys }
      const all = [...TASK_ALLOW_RULES].map((r) => `${r}|${notes.bundleId}`)
      expect(evaluate(a, DEFAULT_POLICY, okCtx({ taskAllowed: all })).decision, keys).not.toBe('allow')
    }
  })
  it('never covers a secure field, whatever is allowed', () => {
    const a: Action = { kind: 'type', app: slack, target: { role: 'AXSecureTextField', label: 'Password', secure: true }, textLength: 5, hasNewline: false }
    const all = [...TASK_ALLOW_RULES].map((r) => `${r}|${slack.bundleId}`)
    expect(evaluate(a, DEFAULT_POLICY, okCtx({ taskAllowed: all })).decision).toBe('deny')
  })
  it('covers a click on an unreadable target once allowed (accepted in D81)', () => {
    const notes: AppRef = { name: 'TextEdit', bundleId: 'com.apple.TextEdit', pid: 701 }
    const a: Action = { kind: 'click', app: notes, target: null, point: { x: 1, y: 1 }, button: 'left', count: 1 }
    const base = evaluate(a, DEFAULT_POLICY, okCtx())
    expect(base).toMatchObject({ decision: 'ask', rule: 'unknown_target' })
    expect(evaluate(a, DEFAULT_POLICY, okCtx({ taskAllowed: [`unknown_target|${notes.bundleId}`] }))).toMatchObject({ decision: 'allow', rule: 'task_allow:unknown_target' })
  })
  it('still denies a blocked app and still stops at a limit with an allowance', () => {
    const blocked: AppRef = { name: 'Keychain', bundleId: DEFAULT_POLICY.blockedApps[0]!, pid: 1 }
    const keys = [...TASK_ALLOW_RULES].flatMap((r) => [`${r}|${blocked.bundleId}`, `${r}|${slack.bundleId}`])
    expect(evaluate(click('Open', blocked), DEFAULT_POLICY, okCtx({ taskAllowed: keys })).decision).toBe('deny')
    expect(evaluate(click('Channels'), DEFAULT_POLICY, okCtx({ taskAllowed: keys, actionsThisTask: 1000 })).decision).toBe('deny')
  })
})
