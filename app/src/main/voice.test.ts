import { describe, expect, it } from 'vitest'
import type { ApprovalRequest, DictationEvent, NudgeView } from '@shared/ipc'
import type { Action } from '@shared/protocol'
import type { WatchedSession } from '@shared/voice'
import { VoiceHost, type Listener, type Speaker, type VoiceActions } from './voice'

const action: Action = { kind: 'click', app: { name: 'Safari', bundleId: 'com.apple.Safari', pid: 1 }, target: { role: 'AXButton', label: 'Submit', secure: false }, point: { x: 1, y: 1 }, button: 'left', count: 1 }

class FakeSpeaker implements Speaker {
  said: string[] = []
  stops = 0
  private finish: (() => void) | null = null
  say(text: string): Promise<void> {
    this.said.push(text)
    return new Promise((r) => (this.finish = r))
  }
  stop(): void {
    this.stops++
    this.end()
  }
  end(): void {
    const f = this.finish
    this.finish = null
    f?.()
  }
}

class FakeListener implements Listener {
  listens = 0
  cancels = 0
  micBusy = false
  listen(): void {
    this.listens++
  }
  cancel(): void {
    this.cancels++
  }
  busy(): boolean {
    return this.micBusy
  }
}

function setup(settings: Record<string, unknown> = { on: true }) {
  const speaker = new FakeSpeaker()
  const listener = new FakeListener()
  const log: string[] = []
  const pending = new Set<string>()
  let shownNudge: string | null = null
  let details: { id: string } | null = null
  const actions: VoiceActions = {
    approvalPending: (id) => pending.has(id),
    approve: (id, ok) => {
      log.push(`approve:${id}:${ok}`)
      pending.delete(id)
    },
    nudgeShown: (id) => shownNudge === id,
    chooseNudge: (id, i) => {
      log.push(`choose:${id}:${i}`)
      shownNudge = null
      details = { id: 'd1' }
    },
    nudgeDetails: () => details,
    submitDetails: (id, text) => log.push(`details:${id}:${text}`),
    dismissNudge: (id) => {
      log.push(`dismiss:${id}`)
      shownNudge = null
    },
    send: (id, text) => log.push(`send:${id}:${text}`),
  }
  const host = new VoiceHost(settings, speaker, listener, actions, () => {}, () => {})
  const s = (over: Partial<WatchedSession> = {}): WatchedSession => ({ id: 's1', name: 'Pumpkin', approval: null, taskRunning: false, messages: [], ...over })
  host.observe([s({ taskRunning: true })], null)
  const ask = (id: string, firm = false) => {
    pending.add(id)
    const a: ApprovalRequest = { id, action, reason: 'r', expiresAt: 0, ...(firm ? { firm: true } : {}) }
    host.observe([s({ approval: a, taskRunning: true })], null)
  }
  const tip = (id: string) => {
    shownNudge = id
    const n: NudgeView = { id, recipeId: 'r', helperId: 's1', text: 'Copied 3 times. Take over?', choices: ['Take over'], expiresAt: 0, why: '' }
    host.observe([s({ taskRunning: true })], n)
  }
  const reply = (text: string) => host.observe([s({ messages: [{ id: 'm1', role: 'ghost', text, at: 1 }] })], null)
  const hear = (text: string) => host.onDictation({ state: 'idle', text, level: 0, final: true, error: null } satisfies DictationEvent)
  const flush = () => new Promise((r) => setTimeout(r, 0))
  return { host, speaker, listener, log, ask, tip, reply, hear, flush, s }
}

describe('VoiceHost', () => {
  it('voice first: speaks the reply and listens again even with the usual toggles off', async () => {
    const t = setup({ on: true, voiceFirst: true, speakReplies: false, listenAfter: false })
    t.reply('All done. Anything else?')
    expect(t.speaker.said.length).toBe(1)
    t.speaker.end()
    await t.flush()
    expect(t.listener.listens).toBe(1)
    expect(t.host.view().state).toBe('listening')
  })
  it('without voice first, those toggles still decide', async () => {
    const t = setup({ on: true, speakReplies: false })
    t.reply('All done.')
    expect(t.speaker.said.length).toBe(0)
  })
  it('says an approval and, when allowed, answers it with a spoken yes', async () => {
    const t = setup({ on: true, approveByVoice: true })
    t.ask('a1')
    expect(t.speaker.said[0]).toBe('Pumpkin wants to click Submit in Safari. Yes or no?')
    t.speaker.end()
    await t.flush()
    expect(t.listener.listens).toBe(1)
    expect(t.host.view().state).toBe('listening')
    t.hear('Yes.')
    expect(t.log).toEqual(['approve:a1:true'])
    expect(t.host.view().state).toBe('idle')
  })

  it('a spoken "no" declines; an unclear answer leaves the card alone', async () => {
    const t = setup({ on: true, approveByVoice: true })
    t.ask('a1')
    t.speaker.end()
    await t.flush()
    t.hear('yes, wait, actually')
    expect(t.log).toEqual([])
    t.ask('a2')
    t.speaker.end()
    await t.flush()
    t.hear('no')
    expect(t.log).toEqual(['approve:a2:false'])
  })

  it('never listens for a firm ask, or when approving by voice is off', async () => {
    for (const [settings, firm] of [[{ on: true, approveByVoice: true }, true], [{ on: true }, false]] as const) {
      const t = setup(settings)
      t.ask('a1', firm)
      t.speaker.end()
      await t.flush()
      expect(t.listener.listens).toBe(0)
      expect(t.host.view().state).toBe('idle')
    }
  })

  it('yes to a tip taps it and passes the rest as the direction', async () => {
    const t = setup()
    t.tip('n1')
    expect(t.speaker.said[0]).toBe('Copied 3 times. Take over?')
    t.speaker.end()
    await t.flush()
    t.hear('Yes, and put them in the Q3 sheet')
    expect(t.log).toEqual(['choose:n1:0', 'details:d1:put them in the Q3 sheet'])
  })

  it('no to a tip puts it away', async () => {
    const t = setup()
    t.tip('n1')
    t.speaker.end()
    await t.flush()
    t.hear('not now')
    expect(t.log).toEqual(['dismiss:n1'])
  })

  it('an approval cuts in over a reply being read', async () => {
    const t = setup({ on: true, approveByVoice: true })
    t.reply('I found three receipts. Want me to file them?')
    expect(t.speaker.said).toHaveLength(1)
    t.ask('a1')
    expect(t.speaker.stops).toBe(1)
    expect(t.speaker.said[1]).toMatch(/^Pumpkin wants to click Submit/)
  })

  it('after a reply, what you say next goes to that helper', async () => {
    const t = setup()
    t.reply('Done. Want me to email it too?')
    t.speaker.end()
    await t.flush()
    t.hear('Yes, send it to Sam')
    expect(t.log).toEqual(['send:s1:Yes, send it to Sam'])
  })

  it('a "no" after a plain statement sends nothing; silence sends nothing', async () => {
    const t = setup()
    t.reply('Done.')
    t.speaker.end()
    await t.flush()
    t.hear('no')
    t.reply('Done.')
    expect(t.log).toEqual([])
  })

  it('push to talk interrupts Klip, and "stop" hushes everything', async () => {
    const t = setup()
    t.reply('A long reply that keeps going.')
    t.host.userTalking()
    expect(t.speaker.stops).toBe(1)
    expect(t.host.view().state).toBe('idle')
    t.tip('n1')
    t.speaker.end()
    await t.flush()
    t.hear('stop')
    expect(t.log).toEqual([])
    expect(t.host.view().state).toBe('idle')
  })

  it('does not listen while push to talk has the microphone', async () => {
    const t = setup()
    t.listener.micBusy = true
    t.reply('Done. Anything else?')
    t.speaker.end()
    await t.flush()
    expect(t.listener.listens).toBe(0)
  })

  it('an approval answered by click stops Klip asking about it', async () => {
    const t = setup({ on: true, approveByVoice: true })
    t.ask('a1')
    t.speaker.end()
    await t.flush()
    t.host.observe([t.s({ taskRunning: true })], null)
    expect(t.listener.cancels).toBe(1)
    expect(t.host.view().state).toBe('idle')
  })

  it('turning voice off hushes it', () => {
    const t = setup()
    t.reply('Done.')
    t.host.setSettings({ on: false })
    expect(t.speaker.stops).toBe(1)
    expect(t.host.view().state).toBe('idle')
  })
})

describe('Read aloud', () => {
  it('reads a whole reply as plain words, with voice off, and never listens after', async () => {
    const t = setup({ on: false })
    t.host.read('s1', 'm7', '## Steps\n\n1. Open **Settings**.\n2. See [the guide](https://example.com).\n\n```sh\nrm -rf x\n```')
    expect(t.speaker.said).toEqual(['Steps Open Settings. See the guide.'])
    expect(t.host.view()).toMatchObject({ state: 'speaking', reading: 'm7', sessionId: 's1' })
    t.speaker.end()
    await t.flush()
    expect(t.listener.listens).toBe(0)
    expect(t.host.view()).toMatchObject({ state: 'idle', reading: null })
  })

  it('asking again for the same reply stops it; another reply takes over', () => {
    const t = setup({ on: false })
    t.host.read('s1', 'm1', 'First.')
    t.host.read('s1', 'm2', 'Second.')
    expect(t.speaker.said).toEqual(['First.', 'Second.'])
    expect(t.host.view().reading).toBe('m2')
    t.host.read('s1', 'm2', 'Second.')
    expect(t.speaker.said).toHaveLength(2)
    expect(t.host.view()).toMatchObject({ state: 'idle', reading: null })
  })

  it('reads at most what say takes in one go', () => {
    const t = setup({ on: false })
    t.host.read('s1', 'm1', 'Word. '.repeat(1000))
    expect(t.speaker.said[0]!.length).toBeLessThanOrEqual(2000)
  })

  it('an approval cuts in over a reply being read aloud', () => {
    const t = setup({ on: true, approveByVoice: true })
    t.speaker.end()
    t.host.read('s1', 'm1', 'A long reply.')
    t.ask('a9')
    expect(t.speaker.said.at(-1)).toContain('Yes or no?')
    expect(t.host.view().reading).toBeNull()
  })
})
