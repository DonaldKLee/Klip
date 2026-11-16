import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Backend, TurnContext, TurnHandlers } from './backends/types'
import type { Action } from '@shared/protocol'

vi.mock('electron', async () => (await import('./test/electron-mock')).electronMock())

// Wrap the policy engine so a test can see exactly what context the controller gives it.
const evaluated: Array<{ action: unknown; ctx: Record<string, unknown> }> = []
vi.mock('@shared/policy', async () => {
  const actual = await vi.importActual<typeof import('@shared/policy')>('@shared/policy')
  return { ...actual, evaluate: (action: unknown, config: unknown, ctx: Record<string, unknown>) => (evaluated.push({ action, ctx }), (actual.evaluate as (...a: unknown[]) => unknown)(action, config, ctx)) }
})

/** A stand-in for an agent CLI: it records the turn and lets the test play the agent. */
class FakeBackend implements Backend {
  readonly id = 'kiro' as const
  readonly name = 'Kiro CLI'
  turns: Array<{ text: string; ctx: TurnContext; h: TurnHandlers }> = []
  cancelled = 0
  detect() {
    return Promise.resolve({ id: 'kiro' as const, name: 'Kiro CLI', installed: true, problem: null })
  }
  prompt(text: string, ctx: TurnContext, h: TurnHandlers) {
    this.turns.push({ text, ctx, h })
  }
  cancel() {
    this.cancelled++
    this.turns.at(-1)?.h.onEnd({ outcome: 'cancelled' })
  }
  reset() {}
  resumeRef() {
    return null
  }
  resumeFrom() {}
  dispose() {}
  get turn() {
    return this.turns.at(-1)!
  }
}

type Ctl = InstanceType<typeof import('./controller').Controller>
type Req = { id: string; action: Action; preview?: string }

const safari = { name: 'Safari', bundleId: 'com.apple.Safari', pid: 501 }
const slack = { name: 'Slack', bundleId: 'com.tinyspeck.slackmacgap', pid: 700 }
const click = (id: string, app = safari, label = 'Channels'): Req => ({ id, action: { kind: 'click', app, target: { role: 'AXButton', label, secure: false }, point: { x: 1, y: 1 }, button: 'left', count: 1 } as Action })

let c: Ctl
let fake: FakeBackend
/** One fake CLI per agent, so stopping one never ends another's turn. */
let fakes: Map<string, FakeBackend>
let sid: string

/** What the bridge does when ghost-hands asks about an action (the only way an agent's step reaches the policy). */
const request = (req: Req) => (c as unknown as { gate: { onRequest(s: string, m: unknown): Promise<{ decision: string; reason: string }> } }).gate.onRequest(sid, { type: 'action.request', ...req })
const snap = () => c.snapshot().sessions.find((s) => s.id === sid)!
const flush = () => new Promise((r) => setTimeout(r, 0))

beforeEach(async () => {
  evaluated.length = 0
  const { Controller } = await import('./controller')
  const { Session } = await import('./session')
  fake = new FakeBackend()
  fakes = new Map()
  vi.spyOn(Session.prototype, 'backendFor').mockImplementation(function (this: InstanceType<typeof Session>) {
    // What the real one does, with a fake in place of a CLI.
    const mine = fakes.get(this.id) ?? new FakeBackend()
    fakes.set(this.id, mine)
    ;(this as unknown as { backend: Backend }).backend = mine
    ;(this as unknown as { backendId: 'kiro' }).backendId = 'kiro'
    return mine
  })
  c = new Controller()
  // Arrange: set up and signed in, so a task may start.
  const watch = (c as unknown as { setupWatch: { patch(p: Record<string, unknown>): void; uv: string | null } }).setupWatch
  watch.patch({ checking: false, backends: [{ id: 'kiro', name: 'Kiro CLI', installed: true, problem: null }], selected: 'kiro', permissions: { accessibility: true, screenRecording: true }, ghostHandsProblem: null, disclosureAccepted: true, practice: 'skipped' })
  watch.uv = '/usr/bin/uv'
  sid = c.snapshot().sessions[0]!.id
  fakes.set(sid, fake)
  // Remote control on: the first agent starts look-only.
  c.setGhostLookOnly(sid, false)
})
afterEach(() => vi.restoreAllMocks())

describe('a task from prompt to finished reply', () => {
  it('shows the question, streams the answer, and ends idle', async () => {
    c.sendPrompt(sid, 'What is 2 + 2?')
    expect(snap().taskRunning).toBe(true)
    expect(fake.turns).toHaveLength(1)
    fake.turn.h.onAgentText('s1', 'Four.', true)
    fake.turn.h.onEnd({ outcome: 'ok' })
    const s = snap()
    expect(s.taskRunning).toBe(false)
    // (A first task can also unlock a style, which posts a notice; this test is about the conversation.)
    const talk = s.messages.filter((m) => m.role !== 'system')
    expect(talk.map((m) => [m.role, m.text])).toEqual([['user', 'What is 2 + 2?'], ['ghost', 'Four.']])
    expect(talk.at(-1)!.streaming).toBeFalsy()
  })

  it('a task that used the desktop leaves a receipt under the reply, and a plain answer does not', async () => {
    c.sendPrompt(sid, 'Open Safari')
    await request(click('r1'))
    fake.turn.h.onAgentText('s1', 'Done.', true)
    fake.turn.h.onEnd({ outcome: 'ok' })
    expect(snap().messages.find((m) => m.receipt)?.receipt?.counts.steps).toBe(1)
    c.sendPrompt(sid, 'Thanks')
    fake.turn.h.onAgentText('s2', 'Welcome.', true)
    fake.turn.h.onEnd({ outcome: 'ok' })
    expect(snap().messages.filter((m) => m.receipt)).toHaveLength(1)
  })
})

describe('actions and approvals', () => {
  it('allows a plain click and denies one in a blocked app', async () => {
    c.sendPrompt(sid, 'go')
    expect((await request(click('a1'))).decision).toBe('allow')
    const keychain = { name: 'Keychain Access', bundleId: 'com.apple.keychainaccess', pid: 9 }
    expect((await request(click('a2', keychain))).decision).toBe('deny')
  })

  it('asks for an always-ask app, and a yes lets it through', async () => {
    c.sendPrompt(sid, 'go')
    const pending = request(click('a1', slack))
    await flush()
    expect(snap().approval?.id).toBe('a1')
    c.resolveApproval('a1', true)
    expect((await pending).decision).toBe('allow')
    expect(snap().approval).toBeNull()
  })

  it('a no is a deny, and the chat says so', async () => {
    c.sendPrompt(sid, 'go')
    const pending = request(click('a1', slack))
    await flush()
    c.resolveApproval('a1', false)
    expect((await pending).decision).toBe('deny')
    expect(snap().messages.some((m) => m.role === 'system')).toBe(true)
  })

  it('an unanswered approval expires as a no after 60 seconds', async () => {
    vi.useFakeTimers()
    try {
      c.sendPrompt(sid, 'go')
      const pending = request(click('a1', slack))
      await vi.advanceTimersByTimeAsync(60_001)
      expect((await pending).decision).toBe('deny')
    } finally {
      vi.useRealTimers()
    }
  })

  it('gives the policy exactly the context it gave before the controller was split', async () => {
    c.sendPrompt(sid, 'go')
    await request(click('a1'))
    const { ctx } = evaluated.at(-1)!
    expect(Object.keys(ctx).sort()).toEqual(['actionsThisTask', 'consecutiveErrors', 'desktopBusy', 'desktopHolder', 'lookOnlyScroll', 'mode', 'notesApproved', 'notesThisTask', 'now', 'observeOnly', 'offRecord', 'screenshotsOk', 'scrollsThisTask', 'selfPids', 'sendsThisTask', 'taskActive', 'taskAllowed', 'taskStartedAt'])
    expect(ctx).toMatchObject({ taskActive: true, actionsThisTask: 0, consecutiveErrors: 0, sendsThisTask: 0, desktopBusy: false, observeOnly: false, offRecord: false, taskAllowed: [] })
  })
})

describe('allow for this task', () => {
  it('stops asking for the same kind of step in the same app, until the task ends', async () => {
    c.sendPrompt(sid, 'go')
    const first = request(click('a1', slack))
    await flush()
    expect(snap().approval?.allowLabel).toContain('Slack')
    c.resolveApproval('a1', true, true)
    await first
    expect(snap().taskAllowed).toHaveLength(1)
    expect((await request(click('a2', slack, 'Threads'))).decision).toBe('allow')
    expect(snap().approval).toBeNull()
    // A risky label in the same app still asks.
    const risky = request(click('a3', slack, 'Delete'))
    await flush()
    expect(snap().approval?.id).toBe('a3')
    c.resolveApproval('a3', false)
    await risky
    // The task ends: the allowance is gone.
    fake.turn.h.onEnd({ outcome: 'ok' })
    expect(snap().taskAllowed).toEqual([])
    c.sendPrompt(sid, 'again')
    const again = request(click('a4', slack))
    await flush()
    expect(snap().approval?.id).toBe('a4')
    c.resolveApproval('a4', false)
    await again
  })

  it('"Ask again" removes it at once, and a box ticked on a card that did not offer it counts for nothing', async () => {
    c.sendPrompt(sid, 'go')
    const first = request(click('a1', slack))
    await flush()
    c.resolveApproval('a1', true, true)
    await first
    c.clearTaskAllowance(sid, snap().taskAllowed[0]!.key)
    expect(snap().taskAllowed).toEqual([])
    const blocked = request(click('b1', slack, 'Delete'))
    await flush()
    expect(snap().approval?.allowLabel).toBeUndefined()
    c.resolveApproval('b1', true, true)
    await blocked
    expect(snap().taskAllowed).toEqual([])
  })
})

describe('stopping, queueing and pausing', () => {
  it('Stop ends the task and tells the CLI', () => {
    c.sendPrompt(sid, 'go')
    c.stop(sid)
    expect(fake.cancelled).toBe(1)
    expect(snap().taskRunning).toBe(false)
  })

  it('a message sent while it works waits, then starts when the first ends', async () => {
    c.sendPrompt(sid, 'first')
    c.sendPrompt(sid, 'second')
    expect(snap().queued).toEqual(['second'])
    expect(fake.turns).toHaveLength(1)
    fake.turn.h.onEnd({ outcome: 'ok' })
    await new Promise((r) => setTimeout(r, 5))
    expect(fake.turns).toHaveLength(2)
    expect(fake.turn.text).toContain('second')
  })

  it('refuses a second agent the desktop while the first holds it', async () => {
    const other = c.createGhost(false)
    const otherId = (other && 'id' in other ? other.id : c.snapshot().sessions[1]!.id) as string
    c.sendPrompt(sid, 'one')
    await request(click('a1'))
    c.sendPrompt(otherId, 'two')
    const r = await (c as unknown as { gate: { onRequest(s: string, m: unknown): Promise<{ decision: string }> } }).gate.onRequest(otherId, { type: 'action.request', ...click('b1') })
    expect(r.decision).toBe('deny')
  })

  it('Esc ends the task, says why, and drops what was queued', () => {
    c.sendPrompt(sid, 'go')
    c.sendPrompt(sid, 'later')
    c.abort(sid, 'user_key')
    expect(snap().taskRunning).toBe(false)
    expect(snap().queued).toEqual([])
    expect(snap().messages.some((m) => m.text.startsWith('You pressed Esc'))).toBe(true)
  })

  it('a step asked while paused waits, and goes ahead when the user resumes', async () => {
    c.sendPrompt(sid, 'go')
    c.setPaused(true)
    const pending = request(click('a1'))
    await flush()
    c.setPaused(false)
    expect((await pending).decision).toBe('allow')
  })

  it('a step asked after the task was stopped is denied', async () => {
    c.sendPrompt(sid, 'go')
    c.stop(sid)
    expect((await request(click('a1'))).decision).toBe('deny')
  })
})

describe('Esc, the kill switch', () => {
  const keys = async () => {
    const { globalShortcut } = await import('electron')
    return { register: vi.spyOn(globalShortcut, 'register'), unregister: vi.spyOn(globalShortcut, 'unregister') }
  }

  it('is taken with the desktop and given back when the task ends', async () => {
    const k = await keys()
    c.sendPrompt(sid, 'go')
    await request(click('a1'))
    expect(k.register).toHaveBeenCalledWith('Escape', expect.any(Function))
    fake.turn.h.onEnd({ outcome: 'ok' })
    expect(k.unregister).toHaveBeenCalledWith('Escape')
  })

  it('stays on after the task ends while the agents are paused, and goes when they resume', async () => {
    const k = await keys()
    c.sendPrompt(sid, 'go')
    await request(click('a1'))
    c.setPaused(true)
    fake.turn.h.onEnd({ outcome: 'ok' })
    expect(k.unregister).not.toHaveBeenCalled()
    c.setPaused(false)
    expect(k.unregister).toHaveBeenCalledWith('Escape')
  })

  it('when another app owns Esc, the task asks before every step and says so once', async () => {
    const { globalShortcut } = await import('electron')
    vi.spyOn(globalShortcut, 'register').mockReturnValue(false)
    c.sendPrompt(sid, 'go')
    const first = request(click('a1'))
    await flush()
    // Safari's plain click would be allowed; with no Esc it asks.
    expect(snap().approval?.id).toBe('a1')
    expect(snap().messages.filter((m) => m.text.startsWith('Esc is taken by another app'))).toHaveLength(1)
    c.resolveApproval('a1', false)
    await first
    const second = request(click('a2'))
    await flush()
    c.resolveApproval('a2', false)
    await second
    expect(snap().messages.filter((m) => m.text.startsWith('Esc is taken by another app'))).toHaveLength(1)
  })
})

describe('the snapshot', () => {
  it('names who holds the desktop, shows the plan and steps of a running task, and lists crew work', async () => {
    c.sendPrompt(sid, 'go')
    await request(click('a1'))
    const snapshot = c.snapshot()
    expect(snapshot.desktopHolderId).toBe(sid)
    expect(snapshot.sessions[0]!.hasDesktop).toBe(true)
    expect(snapshot.sessions[0]!.steps.map((x) => x.state)).toEqual(['doing'])
    expect(snapshot.crew).toEqual([])
    expect(snapshot.maxGhosts).toBe(5)
  })
})

describe('crew work', () => {
  const crew = (op: unknown) => (c as unknown as { crew: { handle(s: string, m: unknown): Promise<{ ok: boolean; data: any; error: string | null }> } }).crew.handle(sid, { type: 'crew.request', id: 'q1', request: op })

  it('a lead hands a part to a new helper, hears back when it finishes, and can wait for it', async () => {
    c.setLab('crew', true)
    c.sendPrompt(sid, 'plan the trip', { crew: true })
    const handed = await crew({ op: 'delegate', task: 'Find flights', helper: null })
    expect(handed.ok).toBe(true)
    expect(c.snapshot().crew.map((j) => [j.leadId, j.status])).toEqual([[sid, 'running']])
    // The helper started its own turn, on its own CLI, with the work in it.
    const helper = [...fakes.values()].find((b) => b !== fake)!
    expect(helper.turns).toHaveLength(1)
    expect(helper.turn.text).toContain('Find flights')
    const waiting = crew({ op: 'wait', jobs: null, timeoutS: 30 })
    helper.turn.h.onAgentText('h1', 'Two options found.', true)
    helper.turn.h.onEnd({ outcome: 'ok' })
    const result = await waiting
    expect(result.data.all_done).toBe(true)
    expect(result.data.jobs[0]).toMatchObject({ status: 'done', result: expect.stringContaining('Two options') })
    expect(snap().messages.some((m) => m.text.includes('finished'))).toBe(true)
  })

  it('refuses to hand out work when Team up is off, and for a look-only question', async () => {
    c.sendPrompt(sid, 'plan the trip')
    expect((await crew({ op: 'delegate', task: 'x', helper: null })).ok).toBe(false)
    expect(c.snapshot().crew).toEqual([])
  })

  it('stopping the lead stops its helpers', async () => {
    c.setLab('crew', true)
    c.sendPrompt(sid, 'plan', { crew: true })
    await crew({ op: 'delegate', task: 'Find flights', helper: null })
    const helper = [...fakes.values()].find((b) => b !== fake)!
    c.stop(sid)
    // The lead's stop reaches its helper's CLI too, and no job is left running.
    expect(helper.cancelled).toBe(1)
    expect(c.snapshot().crew.every((j) => j.status !== 'running')).toBe(true)
    expect(c.snapshot().sessions.every((x) => !x.taskRunning)).toBe(true)
  })
})

