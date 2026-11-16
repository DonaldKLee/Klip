import { describe, expect, it, vi } from 'vitest'
import type { Backend, TurnContext, TurnHandlers } from './backends/types'

vi.mock('electron', async () => (await import('./test/electron-mock')).electronMock())
// The system voice list comes from a `say` subprocess at start-up; on a loaded machine it lands seconds later.
vi.mock('./speak', async (load) => ({ ...(await load<typeof import('./speak')>()), listVoices: () => Promise.resolve([]) }))

/**
 * Spec 05 track B and the snapshot-performance cases, measured through the real controller: five
 * agents, each chat holding 300 messages. Counts what each window is sent per second, and its size
 * (JSON length, a proxy for the structured clone Electron uses). No real mouse, no real screen:
 * the "mouse task" is the bridge messages ghost-hands would send, fed straight to the controller.
 */
class Fake implements Backend {
  readonly id = 'kiro' as const
  readonly name = 'Kiro CLI'
  h: TurnHandlers | null = null
  detect() {
    return Promise.resolve({ id: 'kiro' as const, name: 'Kiro CLI', installed: true, problem: null })
  }
  prompt(_t: string, _c: TurnContext, h: TurnHandlers) {
    this.h = h
  }
  cancel() {}
  reset() {}
  resumeRef() {
    return null
  }
  resumeFrom() {}
  dispose() {}
}

type Kind = 'panel' | 'overlay' | 'quickbar'
const KINDS: Kind[] = ['panel', 'overlay', 'quickbar']

async function setup() {
  ;(await import('./test/electron-mock')).freshUserData()
  const { Controller } = await import('./controller')
  const { Session } = await import('./session')
  const fakes = new Map<string, Fake>()
  vi.spyOn(Session.prototype, 'backendFor').mockImplementation(function (this: InstanceType<typeof Session>) {
    const f = fakes.get(this.id) ?? new Fake()
    fakes.set(this.id, f)
    ;(this as unknown as { backend: Backend }).backend = f
    return f
  })
  const c = new Controller()
  const watch = (c as unknown as { setupWatch: { patch(p: Record<string, unknown>): void; uv: string | null } }).setupWatch
  watch.patch({ checking: false, backends: [{ id: 'kiro', name: 'Kiro CLI', installed: true, problem: null }], selected: 'kiro', permissions: { accessibility: true, screenRecording: true }, ghostHandsProblem: null, disclosureAccepted: true, practice: 'skipped' })
  watch.uv = '/usr/bin/uv'
  for (let i = 0; i < 4; i++) c.createGhost(false)
  // 300 messages in every chat: a long reply and its question, again and again.
  const reply = 'This is a reply of a realistic length, with a few sentences about what the agent did and what it found on the screen. '.repeat(3)
  for (const s of (c as unknown as { sessions: Map<string, { messages: unknown[] }> }).sessions.values()) {
    s.messages = Array.from({ length: 300 }, (_, i) => ({ id: `m${i}`, role: i % 2 ? 'ghost' : 'user', text: i % 2 ? reply : 'Do the next thing please', at: i }))
  }
  // Count what goes to each window: the payload the real send builds for it.
  const sent: Record<Kind, number[]> = { panel: [], overlay: [], quickbar: [] }
  const last: Partial<Record<Kind, { sessions: Array<{ id: string; approval: { id: string } | null }> }>> = {}
  const windows = (c as unknown as { windows: { broadcastWith(ch: string, make: (k: string) => unknown): void } }).windows
  vi.spyOn(windows, 'broadcastWith').mockImplementation((_ch, make) => {
    for (const k of KINDS) {
      const p = make(k)
      last[k] = p as never
      sent[k].push(JSON.stringify(p).length)
    }
  })
  // Each window loaded once: tails build on that.
  for (const k of KINDS) c.snapshotFor(k)
  const sid = c.snapshot().sessions[0]!.id
  // Remote control on: the first agent starts look-only.
  c.setGhostLookOnly(sid, false)
  return { c, sid, fakes, sent, last, reset: () => KINDS.forEach((k) => (sent[k].length = 0)) }
}

function rates(sent: Record<Kind, number[]>, secs: number) {
  const out = {} as Record<Kind, { perSec: number; avg: number; kbPerSec: number }>
  for (const k of KINDS) {
    const perSec = sent[k].length / secs
    const avg = sent[k].reduce((a, b) => a + b, 0) / Math.max(1, sent[k].length)
    out[k] = { perSec, avg, kbPerSec: (perSec * avg) / 1024 }
  }
  return out
}
const line = (r: ReturnType<typeof rates>) => KINDS.map((k) => `${k} ${r[k].perSec.toFixed(1)}/s × ${(r[k].avg / 1024).toFixed(1)} KB = ${Math.round(r[k].kbPerSec)} KB/s`).join('; ')

describe('snapshot cost', () => {
  it('idle with five agents: nothing is sent', async () => {
    const { sent, reset } = await setup()
    // Let start-up work (setup checks, the first sends) settle first: wait for one quiet second.
    // Under a loaded full test run, start-up can take a few seconds.
    for (let waited = 0; waited < 10_000; waited += 1000) {
      reset()
      await new Promise((r) => setTimeout(r, 1000))
      if (KINDS.every((k) => sent[k].length === 0)) break
    }
    reset()
    await new Promise((r) => setTimeout(r, 2000))
    console.log(`idle: ${line(rates(sent, 2))}`)
    for (const k of KINDS) expect(sent[k]).toHaveLength(0)
  }, 30_000)

  it('while a reply streams: sends per second and bytes per send stay in budget', async () => {
    const { c, sid, fakes, sent, reset } = await setup()
    c.sendPrompt(sid, 'Write a long answer')
    const f = fakes.get(sid)!
    reset()
    const start = Date.now()
    while (Date.now() - start < 2000) {
      f.h!.onAgentText('s1', 'word ', true)
      await new Promise((r) => setTimeout(r, 5))
    }
    const r = rates(sent, (Date.now() - start) / 1000)
    const t0 = performance.now()
    for (let i = 0; i < 50; i++) c.snapshot()
    console.log(`streaming: ${line(r)}; snapshot() ${((performance.now() - t0) / 50).toFixed(2)} ms`)
    expect(r.panel.perSec).toBeLessThanOrEqual(18) // the 60 ms throttle: at most 1 / 0.06 + one leading send
    // Spec 05 measure: at least 5 times less than before (5,364 KB/s measured on Nov 15, 2026, before
    // the panel projection and chat tails). Now about 130 KB/s; this fails if it climbs back past 1,000.
    expect(r.panel.kbPerSec).toBeLessThan(1000)
    expect(r.panel.avg).toBeLessThan(40 * 1024)
    expect(r.quickbar.kbPerSec).toBeLessThan(1000)
    expect(r.overlay.avg).toBeLessThan(40 * 1024)
  }, 30_000)

  it('during a mouse task: every step and its progress, to every window', async () => {
    const { c, sid, sent, reset } = await setup()
    c.sendPrompt(sid, 'Click through the form')
    const gate = (c as unknown as { gate: { onRequest(s: string, m: unknown): Promise<unknown>; onProgress(s: string, m: unknown): void; onResult(s: string, m: unknown): void } }).gate
    const app = { name: 'Safari', bundleId: 'com.apple.Safari', pid: 501 }
    reset()
    const start = Date.now()
    let n = 0
    while (Date.now() - start < 2000) {
      const id = `r${n++}`
      const verdict = (await gate.onRequest(sid, { type: 'action.request', id, action: { kind: 'click', app, target: { role: 'AXButton', label: `Field ${n}`, secure: false }, point: { x: 10 + n, y: 20 }, button: 'left', count: 1 } })) as { decision: string }
      expect(verdict.decision).toBe('allow')
      for (let p = 0; p < 4; p++) {
        gate.onProgress(sid, { type: 'action.progress', id, phase: 'moving', to: { x: 10 + p, y: 20 }, durationMs: 120 })
        await new Promise((r) => setTimeout(r, 15))
      }
      gate.onResult(sid, { type: 'action.result', id, ok: true, summary: 'clicked', error: null })
      await new Promise((r) => setTimeout(r, 30))
    }
    const r = rates(sent, (Date.now() - start) / 1000)
    console.log(`mouse task (${n} steps): ${line(r)}`)
    for (const k of KINDS) expect(r[k].perSec).toBeLessThanOrEqual(18) // the 60 ms throttle: at most 1 / 0.06 + one leading send
    expect(r.panel.kbPerSec).toBeLessThan(1000)
  }, 30_000)

  it('an approval asked in the middle of a streaming reply reaches every window at once', async () => {
    const { c, sid, fakes, last } = await setup()
    c.sendPrompt(sid, 'Write a long answer')
    const f = fakes.get(sid)!
    const gate = (c as unknown as { gate: { onRequest(s: string, m: unknown): Promise<unknown> } }).gate
    for (let i = 0; i < 20; i++) {
      f.h!.onAgentText('s1', 'word ', true)
      await new Promise((r) => setTimeout(r, 5))
    }
    const slack = { name: 'Slack', bundleId: 'com.tinyspeck.slackmacgap', pid: 700 }
    void gate.onRequest(sid, { type: 'action.request', id: 'ask1', action: { kind: 'click', app: slack, target: { role: 'AXButton', label: 'Channels', secure: false }, point: { x: 1, y: 1 }, button: 'left', count: 1 } })
    // Keep streaming; the card must not wait for the throttle.
    f.h!.onAgentText('s1', 'more ', true)
    await new Promise((r) => setTimeout(r, 10))
    for (const k of KINDS) expect(last[k]!.sessions.find((s) => s.id === sid)!.approval?.id, k).toBe('ask1')
    c.resolveApproval('ask1', false)
  }, 30_000)
})
