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
  ;(await import('./test/electron-mock')).freshUserData()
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
  // Off by default here so a vague prompt starts the task synchronously; the screen-context prefetch
  // path (which is async) has its own tests that turn it on.
  c.setLookWhenVague(false)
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

  it('a tick on a no records nothing', async () => {
    c.sendPrompt(sid, 'go')
    const first = request(click('a1', slack))
    await flush()
    expect(snap().approval?.allowLabel).toBeDefined()
    c.resolveApproval('a1', false, true)
    expect((await first).decision).toBe('deny')
    expect(snap().taskAllowed).toEqual([])
    const again = request(click('a2', slack))
    await flush()
    expect(snap().approval?.id).toBe('a2')
    c.resolveApproval('a2', false)
    await again
  })

  it('a tick for a card that is not on screen records nothing, even when that card is shown later', async () => {
    c.sendPrompt(sid, 'go')
    const first = request(click('a1', slack))
    await flush()
    // A stray answer for an id that is not the current card is ignored entirely.
    c.resolveApproval('nope', true, true)
    expect(snap().approval?.id).toBe('a1')
    c.resolveApproval('a1', false)
    await first
    expect(snap().taskAllowed).toEqual([])
  })

  it('never offers or records an allowance in ask-every mode, even for Return', async () => {
    c.setGhostAsk(sid, 'ask_every')
    c.sendPrompt(sid, 'go')
    const ret = request({ id: 'r1', action: { kind: 'keys', app: safari, target: null, keys: 'return' } as Action })
    await flush()
    expect(snap().approval?.id).toBe('r1')
    expect(snap().approval?.allowLabel).toBeUndefined()
    c.resolveApproval('r1', true, true)
    expect((await ret).decision).toBe('allow')
    expect(snap().taskAllowed).toEqual([])
    const ret2 = request({ id: 'r2', action: { kind: 'keys', app: safari, target: null, keys: 'return' } as Action })
    await flush()
    expect(snap().approval?.id).toBe('r2')
    c.resolveApproval('r2', false)
    await ret2
  })

  it('never offers an allowance for Return in an app where Return sends', async () => {
    c.sendPrompt(sid, 'go')
    const ret = request({ id: 'r1', action: { kind: 'keys', app: slack, target: null, keys: 'return' } as Action })
    await flush()
    expect(snap().approval?.id).toBe('r1')
    expect(snap().approval?.allowLabel).toBeUndefined()
    c.resolveApproval('r1', true, true)
    await ret
    expect(snap().taskAllowed).toEqual([])
  })
})

describe('follow-up questions (D82)', () => {
  type QA = { status: string; answer: string | null; choice: number | null }
  const ask = (id: string, question = 'Which file should I use?', options = ['Receipt.pdf', 'Invoice.pdf']) =>
    (c as unknown as { onQuestion(s: string, m: unknown): Promise<QA> }).onQuestion(sid, { type: 'question.ask', id, question, options })

  it('shows the question in the chat with its options, and an option goes back into the task', async () => {
    c.sendPrompt(sid, 'File the receipt')
    const pending = ask('q1')
    await flush()
    expect(snap().question).toEqual({ id: 'q1', question: 'Which file should I use?', options: ['Receipt.pdf', 'Invoice.pdf'], late: false })
    expect(snap().messages.at(-1)).toMatchObject({ role: 'ghost', text: 'Which file should I use?' })
    c.answerQuestion(sid, 'q1', 1, null)
    expect(await pending).toEqual({ status: 'answered', answer: 'Invoice.pdf', choice: 1 })
    expect(snap().question).toBeNull()
    expect(snap().messages.at(-1)).toMatchObject({ role: 'user', text: 'Invoice.pdf' })
    expect(snap().taskRunning).toBe(true)
    // Nothing was queued and no new turn started: the same task carries on.
    expect(snap().queued).toEqual([])
    expect(fake.turns).toHaveLength(1)
  })

  it('what the user types in the message box is their own answer', async () => {
    c.sendPrompt(sid, 'File the receipt')
    const pending = ask('q1')
    await flush()
    c.sendPrompt(sid, 'The one from Tuesday')
    expect(await pending).toEqual({ status: 'answered', answer: 'The one from Tuesday', choice: null })
    expect(snap().queued).toEqual([])
  })

  it('an option index out of range, a stray id or an empty answer does nothing', async () => {
    c.sendPrompt(sid, 'File the receipt')
    void ask('q1')
    await flush()
    c.answerQuestion(sid, 'q1', 5, null)
    c.answerQuestion(sid, 'nope', 0, null)
    c.answerQuestion(sid, 'q1', null, '   ')
    expect(snap().question?.id).toBe('q1')
    c.stop(sid)
  })

  it('Stop ends the question as stopped and takes it off the screen', async () => {
    c.sendPrompt(sid, 'File the receipt')
    const pending = ask('q1')
    await flush()
    c.stop(sid)
    expect((await pending).status).toBe('stopped')
    expect(snap().question).toBeNull()
  })

  it('outside a task the question is refused', async () => {
    expect((await ask('q1')).status).toBe('stopped')
    expect(snap().question).toBeNull()
  })

  it('a question the agent stopped waiting for stays, and its answer starts the next turn', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      c.sendPrompt(sid, 'File the receipt')
      const pending = ask('q1')
      await vi.advanceTimersByTimeAsync(110_001)
      expect((await pending).status).toBe('waiting')
      fake.turn.h.onEnd({ outcome: 'ok' })
      expect(snap().question?.late).toBe(true)
      c.answerQuestion(sid, 'q1', 0, null)
      expect(snap().question).toBeNull()
      expect(fake.turns).toHaveLength(2)
      expect(fake.turn.text).toContain('Receipt.pdf')
    } finally {
      vi.useRealTimers()
    }
  })

  it('a new message instead of an answer clears a late question', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      c.sendPrompt(sid, 'File the receipt')
      const pending = ask('q1')
      await vi.advanceTimersByTimeAsync(110_001)
      await pending
      fake.turn.h.onEnd({ outcome: 'ok' })
      c.sendPrompt(sid, 'Never mind, do something else')
      expect(snap().question).toBeNull()
    } finally {
      vi.useRealTimers()
    }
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

  it('Team up is on by default now that crew graduated from Labs (crew-out-of-labs D-CREW-1)', () => {
    expect(c.snapshot().labs.crew).toBe(true)
  })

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

describe('agent settings (the roster)', () => {
  const rec = () => (c as unknown as { sessions: Map<string, { record: Record<string, unknown> }> }).sessions.get(sid)!.record
  it('keeps Klip’s name, and a second agent can be renamed but not to a taken name', () => {
    expect(c.renameGhost(sid, 'Bob').ok).toBe(false)
    const other = c.createGhost(false)!
    expect(c.renameGhost(other.id, 'Gourdo')).toEqual({ ok: true })
    expect(c.snapshot().sessions.find((x) => x.id === other.id)!.name).toBe('Gourdo')
    expect(c.renameGhost(other.id, 'Klip').ok).toBe(false)
  })
  it('gives each agent its own colour', () => {
    const other = c.createGhost(false)!
    const mine = snap().look
    expect(c.setGhostLook(other.id, mine).ok).toBe(false)
    const free = (['mist', 'frost', 'ember', 'moss', 'dusk', 'rose'] as const).find((l) => !c.snapshot().sessions.some((x) => x.look === l))!
    expect(c.setGhostLook(sid, free)).toEqual({ ok: true })
    expect(snap().look).toBe(free)
  })
  it('refuses a costume that is not unlocked, and an AI app change mid-task', () => {
    c.equip(sid, 'crown')
    expect(snap().costume).toBeNull()
    c.sendPrompt(sid, 'go')
    c.setGhostBackend(sid, 'codex')
    expect(rec().backend ?? null).toBeNull()
  })
  it('stores role, approvals, hidden, Remote control, model and personality on the agent', () => {
    c.setGhostRole(sid, 'Files receipts')
    c.setGhostAsk(sid, 'ask_every')
    c.setGhostHidden(sid, true)
    c.setGhostLookOnly(sid, true)
    c.setGhostModel(sid, null)
    c.setPersonality(sid, { pace: 'quick', traits: ['blunt'] })
    const s = snap()
    expect([s.role, s.ask, s.hidden, s.lookOnly, s.personality]).toEqual(['Files receipts', 'ask_every', true, true, { pace: 'quick', traits: ['blunt'] }])
    // Bad input changes nothing.
    c.setGhostAsk(sid, 'nonsense')
    c.setGhostHidden(sid, 'yes')
    expect(snap().ask).toBe('ask_every')
    expect(snap().hidden).toBe(true)
  })
  it('only switches to Local when a CLI that can reach a local model is installed', () => {
    expect(c.setGhostLocal(sid, true).ok).toBe(false)
  })
})

describe('reordering agents', () => {
  it('a new agent made after a reorder can still act (the gate sees the same agents)', async () => {
    const second = c.createGhost(false)!
    c.reorderGhosts([sid, second.id])
    const third = c.createGhost(false)!
    c.setGhostLookOnly(third.id, false)
    c.sendPrompt(third.id, 'go')
    const r = await (c as unknown as { gate: { onRequest(s: string, m: unknown): Promise<{ decision: string }> } }).gate.onRequest(third.id, { type: 'action.request', ...click('z1') })
    expect(r.decision).toBe('allow')
  })
})

describe('doodle mode', () => {
  const show = (msg: unknown) => (c as unknown as { showDoodle(s: string, m: unknown): void }).showDoodle(sid, msg)
  const rect = { x: 10, y: 10, width: 50, height: 20 }
  const set = (windowId: string, marks: Array<Record<string, unknown>>) => ({ windowId, window: { x: 0, y: 0, width: 800, height: 600 }, marks })

  it('shows the marks, says so in the chat once, and keeps a re-sent set without repeating it', () => {
    show(set('w1', [{ id: 'a', kind: 'circle', rect, label: 'Submit' }]))
    expect(c.snapshot().doodle?.marks.map((m) => m.id)).toEqual(['a'])
    const said = snap().messages.filter((m) => m.role === 'system').length
    expect(said).toBe(1)
    show(set('w1', [{ id: 'a', kind: 'circle', rect: { ...rect, y: 40 }, label: 'Submit' }]))
    expect(snap().messages.filter((m) => m.role === 'system')).toHaveLength(said)
    expect(c.snapshot().doodle?.marks[0]!.rect.y).toBe(40)
  })
  it('a removed mark does not come back when the same set is sent again; Clear takes them all', () => {
    show(set('w1', [{ id: 'a', kind: 'circle', rect }, { id: 'b', kind: 'note', rect, text: 'hi' }]))
    c.removeMark('a')
    show(set('w1', [{ id: 'a', kind: 'circle', rect }, { id: 'b', kind: 'note', rect, text: 'hi' }]))
    expect(c.snapshot().doodle?.marks.map((m) => m.id)).toEqual(['b'])
    c.clearDoodles()
    expect(c.snapshot().doodle).toBeNull()
    show(set('w1', [{ id: 'a', kind: 'circle', rect }]))
    expect(c.snapshot().doodle).toBeNull()
  })
  it('does not hold Esc for marks, which have no time limit', async () => {
    const { globalShortcut } = await import('electron')
    const reg = vi.spyOn(globalShortcut, 'register')
    reg.mockClear()
    show(set('w2', [{ id: 'a', kind: 'arrow', rect, to: { x: 1, y: 1 } }]))
    expect(reg).not.toHaveBeenCalledWith('Escape', expect.any(Function))
    expect(c.snapshot().doodle).not.toBeNull()
  })
  it('null clears the screen', () => {
    show(set('w3', [{ id: 'a', kind: 'circle', rect }]))
    show(null)
    expect(c.snapshot().doodle).toBeNull()
  })
})

describe('local models', () => {
  it('stores the route and model choice, and refuses a bad model name or a second download', async () => {
    c.setLocalRoute('habits', 'only_local')
    c.setLocalModel('gemma4:12b')
    expect(c.snapshot().local.routes.habits).toBe('only_local')
    expect(c.snapshot().local.model).toBe('gemma4:12b')
    c.setLocalRoute('nope', 'only_local')
    c.setLocalModel('../../etc')
    expect(c.snapshot().local.model).toBe('gemma4:12b')
    expect(await c.installLocalModel('bad name!')).toEqual({ ok: false, error: 'That is not a model name.' })
    expect(await c.prepareLocalModel(42)).toEqual({ ok: false, error: 'That is not a model name.' })
  })
})


describe('an image sent to the AI app shows in the chat (sent-image-preview)', () => {
  const look = (id: string, screenshot: boolean): Req => ({ id, action: { kind: 'observe', app: safari, screenshot } as Action })
  const image = (id: string, data = '/9j/4AAQSkZJRg==') => (c as unknown as { gate: { onImage(s: string, m: unknown): void } }).gate.onImage(sid, { type: 'action.image', id, mime: 'image/jpeg', data })
  const lines = () => snap().messages.filter((m) => m.sentImage)

  it('an allowed image look gets one line with a copy kept for 30 minutes', async () => {
    c.sendPrompt(sid, 'What is on my screen?', { glance: true })
    expect((await request(look('r1', true))).decision).toBe('allow')
    image('r1')
    image('r1')
    expect(lines()).toHaveLength(1)
    expect(lines()[0]!.text).toMatch(/^Sent an image of the screen to /)
    expect(lines()[0]!.sentImage).toMatchObject({ state: 'kept', src: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==' })
  })

  it('an image for a text-only look, or a request Klip never saw, is dropped', async () => {
    c.sendPrompt(sid, 'What is on my screen?', { glance: true })
    await request(look('r1', false))
    image('r1')
    image('nope')
    expect(lines()).toHaveLength(0)
  })

  it('a declined image look gets no copy, and neither does one after the task ends', async () => {
    c.sendPrompt(sid, 'go')
    const pending = request(look('a1', true))
    await flush()
    c.resolveApproval('a1', false)
    expect((await pending).decision).toBe('deny')
    image('a1')
    expect(lines()).toHaveLength(0)
    const second = request(look('a2', true))
    await flush()
    c.resolveApproval('a2', true)
    expect((await second).decision).toBe('allow')
    fake.turn.h.onEnd({ outcome: 'ok' })
    image('a2')
    expect(lines()).toHaveLength(0)
  })

  it('a glance Klip chose from the wording still asks before the first image (D70)', async () => {
    c.sendPrompt(sid, 'what did I do wrong?', { glance: true, autoGlance: true })
    const pending = request(look('a1', true))
    await flush()
    expect(snap().approval?.id).toBe('a1')
    c.resolveApproval('a1', true)
    expect((await pending).decision).toBe('allow')
    // Once the user said yes, later images in the task don't ask again.
    expect((await request(look('a2', true))).decision).toBe('allow')
  })

  it('clearing the chat lets the copy go', async () => {
    c.sendPrompt(sid, 'What is on my screen?', { glance: true })
    await request(look('r1', true))
    image('r1')
    fake.turn.h.onEnd({ outcome: 'ok' })
    const id = lines()[0]!.id
    c.clearHistory(sid)
    const view = (c as unknown as { sentImages: { view(id: string): unknown } }).sentImages.view(id)
    expect(view).toEqual({ state: 'gone', why: 'deleted' })
  })
})

describe('the screen-permission offer (failure-explanations 4.1)', () => {
  const watchOf = () => (c as unknown as { setupWatch: { patch(p: Record<string, unknown>): void } }).setupWatch
  const MARKER = '[[needs-remote-control]]'

  it('a normal helper missing Screen Recording turns the marker into an offer button', () => {
    // Remote control is on (not look-only), but macOS hasn't granted Screen Recording.
    watchOf().patch({ permissions: { accessibility: true, screenRecording: false } })
    c.setGhostLookOnly(sid, false)
    c.sendPrompt(sid, 'what is on my screen?')
    fake.turn.h.onAgentText('s1', `Klip needs permission to see your screen.\n${MARKER}`, true)
    fake.turn.h.onEnd({ outcome: 'ok' })
    const last = snap().messages.filter((m) => m.role === 'ghost').at(-1)!
    expect(last.offerRemote).toBe(true)
    expect(last.text).not.toContain(MARKER)
    expect(last.text).toContain('Klip needs permission to see your screen.')
  })

  it('with the screen allowed, a stray marker is not turned into an offer', () => {
    watchOf().patch({ permissions: { accessibility: true, screenRecording: true } })
    c.setGhostLookOnly(sid, false)
    c.sendPrompt(sid, 'help')
    fake.turn.h.onAgentText('s1', `Done.\n${MARKER}`, true)
    fake.turn.h.onEnd({ outcome: 'ok' })
    const last = snap().messages.filter((m) => m.role === 'ghost').at(-1)!
    expect(last.offerRemote).toBeFalsy()
  })
})

describe('stale session auto-recovery (failure-explanations 4.2 / audit #2 B4)', () => {
  it('a stale-session error resets, re-runs once, and says it started fresh', () => {
    c.sendPrompt(sid, 'what is on my screen?')
    expect(fake.turns).toHaveLength(1)
    fake.turn.h.onEnd({ outcome: 'error', message: 'Claude Code stopped (error_during_execution).', errors: ['No conversation found with session ID: 11111111-2222-3333-4444-555555555555'] })
    // It re-ran the same prompt once in a fresh conversation.
    expect(fake.turns).toHaveLength(2)
    expect(fake.turns[1]!.text).toContain('what is on my screen')
    expect(snap().messages.some((m) => m.role === 'system' && /fresh conversation/i.test(m.text))).toBe(true)
    // A second stale failure on the retry is NOT retried again (no third turn), and is reported.
    fake.turn.h.onEnd({ outcome: 'error', message: 'stopped', errors: ['No conversation found with session ID: y'] })
    expect(fake.turns).toHaveLength(2)
  })

  it('does not falsely retry a normal error', () => {
    c.sendPrompt(sid, 'go')
    fake.turn.h.onEnd({ outcome: 'error', message: 'Something odd happened.' })
    expect(fake.turns).toHaveLength(1)
    expect(snap().messages.some((m) => m.role === 'system' && /fresh conversation/i.test(m.text))).toBe(false)
  })
})

describe('permission recovery remembers grants (audit #2 B3)', () => {
  it('saves lastPermissions whenever they change, not only at launch', () => {
    const watch = (c as unknown as { setupWatch: { patch(p: Record<string, unknown>): void; d: { permissionsChanged(): void } } }).setupWatch
    const store = (c as unknown as { store: { get<T>(k: string, f: T): T } }).store
    // Simulate the user granting both permissions during the first session (the common case).
    watch.patch({ permissions: { accessibility: true, screenRecording: true } })
    watch.d.permissionsChanged()
    expect(store.get('lastPermissions', null)).toEqual({ accessibility: true, screenRecording: true })
    // And a later change is tracked too.
    watch.patch({ permissions: { accessibility: true, screenRecording: false } })
    watch.d.permissionsChanged()
    expect(store.get('lastPermissions', null)).toEqual({ accessibility: true, screenRecording: false })
  })
})

describe('screen-context prefetch (screen-context-rule Layer 2)', () => {
  const watchOf = () => (c as unknown as { setupWatch: { patch(p: Record<string, unknown>): void; uv: string | null } }).setupWatch

  it('a vague message with the screen allowed goes through the look-first path and records screenFirst', async () => {
    watchOf().patch({ permissions: { accessibility: true, screenRecording: true } })
    c.setLookWhenVague(true)
    c.sendPrompt(sid, 'how do i do this?')
    // The prefetch is async (bounded); wait for the task to start.
    await new Promise((r) => setTimeout(r, 50))
    const task = (c as unknown as { sessions: Map<string, { task: { screenFirst?: { intent: string } } | null }> }).sessions.get(sid)!.task
    expect(task?.screenFirst?.intent).toBe('explain')
    // The agent was told to answer from the screen (prefetch may have failed in the test env; the
    // intent instruction is added either way).
    expect(fake.turns.at(-1)?.text.toLowerCase()).toContain('screen')
  })

  it('with the toggle off, a vague message starts immediately and does not prefetch', () => {
    watchOf().patch({ permissions: { accessibility: true, screenRecording: true } })
    c.setLookWhenVague(false)
    c.sendPrompt(sid, 'how do i do this?')
    // Synchronous (no prefetch round trip); the intent is still noted for metrics, but prefetched is false.
    expect(fake.turns).toHaveLength(1)
    const task = (c as unknown as { sessions: Map<string, { task: { screenFirst?: { prefetched: boolean } } | null }> }).sessions.get(sid)!.task
    expect(task?.screenFirst?.prefetched).toBe(false)
  })
})
