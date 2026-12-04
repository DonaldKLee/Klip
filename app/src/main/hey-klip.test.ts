import { describe, expect, it } from 'vitest'
import type { DictationEvent, PromptOptions } from '@shared/ipc'
import { COOLDOWN_MS, HeyKlip, promptOptionsFor } from './hey-klip'
import type { ListenOptions } from './dictation'

const ev = (over: Partial<DictationEvent>): DictationEvent => ({ state: 'listening', text: '', level: 0, final: false, error: null, ...over })

function rig(opts: { remoteOn?: boolean; target?: boolean; hold?: boolean } = {}) {
  const log = { changes: 0, listens: [] as ListenOptions[], cancels: 0, sent: [] as Array<{ id: string; text: string; options: PromptOptions }>, said: [] as string[], hushes: 0 }
  const timers: Array<{ at: number; fn: () => void; live: boolean }> = []
  let clock = 1_000_000
  let hold = opts.hold ?? false
  const hey = new HeyKlip(
    { listen: (o) => void log.listens.push(o), cancel: () => void log.cancels++ },
    {
      target: () => (opts.target === false ? null : { id: 's1', remoteOn: opts.remoteOn ?? false }),
      send: (id, text, options) => void log.sent.push({ id, text, options }),
      say: (line) => {
        log.said.push(line)
        return Promise.resolve()
      },
      hush: () => void log.hushes++,
      hold: () => hold,
    },
    {
      after: (ms, fn) => {
        const t = { at: clock + ms, fn, live: true }
        timers.push(t)
        return () => (t.live = false)
      },
      now: () => clock,
    },
    () => void log.changes++,
  )
  const run = () => {
    // Fire every live timer once, oldest first.
    for (const t of timers.splice(0)) if (t.live) t.fn()
  }
  return { hey, log, run, tick: (ms: number) => (clock += ms), setHold: (v: boolean) => (hold = v) }
}
const flush = () => new Promise((r) => setTimeout(r, 0))

describe('HeyKlip', () => {
  it('does nothing until turned on, then starts listening', () => {
    const r = rig()
    expect(r.log.listens).toHaveLength(0)
    r.hey.setEnabled(true)
    expect(r.log.listens).toEqual([{ endpoint: true, waitS: 25, maxS: 10 }])
    expect(r.hey.view()).toMatchObject({ on: true, phase: 'waiting' })
  })

  it('drops speech that is not for Klip, and sends nothing', () => {
    const r = rig()
    r.hey.setEnabled(true)
    r.hey.onDictation(ev({ final: true, text: 'so anyway I told her to clip the video' }))
    r.run()
    expect(r.log.sent).toHaveLength(0)
    expect(r.log.listens).toHaveLength(2)
  })

  it('sends the request after the phrase, as About my screen for a screen question', () => {
    const r = rig()
    r.hey.setEnabled(true)
    r.hey.onDictation(ev({ final: true, text: 'Hey Klip, how do I solve this?' }))
    expect(r.log.sent).toEqual([{ id: 's1', text: 'how do I solve this?', options: { glance: true } }])
    expect(r.log.said).toEqual(['Let me look.'])
  })

  it('a bare wake says yes, then takes the next utterance with no phrase', async () => {
    const r = rig()
    r.hey.setEnabled(true)
    r.hey.onDictation(ev({ final: true, text: 'hey clip' }))
    expect(r.log.said).toEqual(['Yes?'])
    await flush()
    expect(r.log.listens.at(-1)).toEqual({ endpoint: true, waitS: 6, maxS: 20 })
    r.hey.onDictation(ev({ final: true, text: 'what is the capital of France' }))
    expect(r.log.sent).toEqual([{ id: 's1', text: 'what is the capital of France', options: {} }])
  })

  it('goes back to waiting if nobody answers yes', async () => {
    const r = rig()
    r.hey.setEnabled(true)
    r.hey.onDictation(ev({ final: true, text: 'hey klip' }))
    await flush()
    r.hey.onDictation(ev({ state: 'idle' }))
    expect(r.hey.view().phase).toBe('waiting')
    r.run()
    expect(r.log.listens.at(-1)).toEqual({ endpoint: true, waitS: 25, maxS: 10 })
  })

  it('says so when a job needs Remote control that is off, and still sends it look-only as a message', () => {
    const r = rig({ remoteOn: false })
    r.hey.setEnabled(true)
    r.hey.onDictation(ev({ final: true, text: 'hey klip open my email and reply to Sam' }))
    expect(r.log.sent).toHaveLength(1)
    expect(r.log.sent[0]!.options).toEqual({})
    expect(r.log.said[0]).toMatch(/Remote control is off/)
  })

  it('tells you to open a helper when there is none', () => {
    const r = rig({ target: false })
    r.hey.setEnabled(true)
    r.hey.onDictation(ev({ final: true, text: 'hey klip what is this' }))
    expect(r.log.sent).toHaveLength(0)
    expect(r.log.said[0]).toMatch(/Open a helper/)
  })

  it('ignores a second request inside the cooldown', async () => {
    const r = rig()
    r.hey.setEnabled(true)
    r.hey.onDictation(ev({ final: true, text: 'hey klip what is this' }))
    await flush()
    r.run()
    r.hey.onDictation(ev({ final: true, text: 'hey klip what is that' }))
    expect(r.log.sent).toHaveLength(1)
    await flush()
    r.run()
    r.tick(COOLDOWN_MS + 1)
    r.hey.onDictation(ev({ final: true, text: 'hey klip what is that' }))
    expect(r.log.sent).toHaveLength(2)
  })

  it('waits while Klip is talking or listening for an answer', () => {
    const r = rig({ hold: true })
    r.hey.setEnabled(true)
    expect(r.log.listens).toHaveLength(0)
    r.setHold(false)
    r.run()
    expect(r.log.listens).toHaveLength(1)
  })

  it('"never mind" hushes Klip and sends nothing', () => {
    const r = rig()
    r.hey.setEnabled(true)
    r.hey.onDictation(ev({ final: true, text: 'hey klip never mind' }))
    expect(r.log.hushes).toBe(1)
    expect(r.log.sent).toHaveLength(0)
  })

  it('stops for good on a microphone error instead of retrying', () => {
    const r = rig()
    r.hey.setEnabled(true)
    r.hey.onDictation(ev({ state: 'idle', error: 'Klip can’t use the microphone.' }))
    expect(r.hey.view()).toMatchObject({ on: false, phase: 'off', problem: 'Klip can’t use the microphone.' })
    r.run()
    expect(r.log.listens).toHaveLength(1)
  })

  it('turning it off cancels listening and ignores late events', () => {
    const r = rig()
    r.hey.setEnabled(true)
    r.hey.setEnabled(false)
    expect(r.log.cancels).toBe(1)
    r.hey.onDictation(ev({ final: true, text: 'hey klip what is this' }))
    expect(r.log.sent).toHaveLength(0)
  })

  it('the options for a mode never include anything but the four prompt modes', () => {
    expect(promptOptionsFor({ kind: 'chat', needsRemote: true })).toEqual({})
    expect(promptOptionsFor({ kind: 'study', seconds: 15 })).toEqual({ study: 15 })
    expect(promptOptionsFor({ kind: 'breakdown' })).toEqual({ breakdown: true })
  })
})

describe('HeyKlip and Klip\'s own voice', () => {
  it('stops listening while Klip talks, so a reply can never wake it', async () => {
    const r = rig()
    r.hey.setEnabled(true)
    r.hey.pause()
    expect(r.log.cancels).toBe(1)
    // The cancelled round's late text is ignored.
    r.hey.onDictation(ev({ final: true, text: 'Hey Klip, open the terminal' }))
    expect(r.log.sent).toHaveLength(0)
  })

  it('listens again after push to talk took the microphone', () => {
    const r = rig()
    r.hey.setEnabled(true)
    r.hey.preempted()
    r.run()
    expect(r.log.listens).toHaveLength(2)
  })
})

describe('HeyKlip shows nothing until it hears the phrase, then the words live', () => {
  it('partials without the phrase change nothing and are never shown', () => {
    const r = rig()
    r.hey.setEnabled(true)
    const before = r.log.changes
    r.hey.onDictation(ev({ text: 'so I was telling' }))
    r.hey.onDictation(ev({ text: 'so I was telling her about the clip' }))
    expect(r.hey.view()).toEqual({ on: true, phase: 'waiting', problem: null })
    expect(r.log.changes).toBe(before)
  })

  it('a partial that starts with the phrase shows the words after it, as they come, then sends', () => {
    const r = rig()
    r.hey.setEnabled(true)
    r.hey.onDictation(ev({ text: 'Hey Klip' }))
    expect(r.hey.view()).toMatchObject({ phase: 'hearing', heard: '' })
    r.hey.onDictation(ev({ text: 'Hey Klip, what is' }))
    expect(r.hey.view()).toMatchObject({ phase: 'hearing', heard: 'what is' })
    r.hey.onDictation(ev({ text: 'Hey Klip, what is the capital of France' }))
    expect(r.hey.view().heard).toBe('what is the capital of France')
    r.hey.onDictation(ev({ final: true, text: 'Hey Klip, what is the capital of France?' }))
    expect(r.log.sent).toEqual([{ id: 's1', text: 'what is the capital of France?', options: {} }])
    // Sent with no spoken acknowledgement: straight back to waiting, nothing shown.
    expect(r.hey.view()).toEqual({ on: true, phase: 'waiting', problem: null })
  })

  it('a final that disagrees with the partial sends nothing and hides the words', () => {
    const r = rig()
    r.hey.setEnabled(true)
    r.hey.onDictation(ev({ text: 'hey clip open' }))
    expect(r.hey.view().phase).toBe('hearing')
    r.hey.onDictation(ev({ final: true, text: 'they clipped it open' }))
    expect(r.log.sent).toHaveLength(0)
    expect(r.hey.view()).toEqual({ on: true, phase: 'waiting', problem: null })
  })

  it('after a bare "hey Klip", the answer shows live with no phrase needed', async () => {
    const r = rig()
    r.hey.setEnabled(true)
    r.hey.onDictation(ev({ final: true, text: 'hey klip' }))
    expect(r.hey.view()).toMatchObject({ phase: 'asking', heard: '' })
    await flush()
    r.hey.onDictation(ev({ text: 'open my' }))
    expect(r.hey.view()).toMatchObject({ phase: 'asking', heard: 'open my' })
  })

  it('Stop drops the request being heard and keeps listening for the phrase', () => {
    const r = rig()
    r.hey.setEnabled(true)
    r.hey.onDictation(ev({ text: 'hey klip delete all my' }))
    r.hey.cancelRequest()
    expect(r.log.cancels).toBe(1)
    expect(r.hey.view()).toEqual({ on: true, phase: 'waiting', problem: null })
    // The cancelled round's final is ignored.
    r.hey.onDictation(ev({ final: true, text: 'hey klip delete all my files' }))
    expect(r.log.sent).toHaveLength(0)
    r.run()
    expect(r.log.listens.length).toBeGreaterThanOrEqual(2)
    expect(r.hey.view().on).toBe(true)
  })

  it('Stop while only waiting does nothing (it is not a way to turn Hey Klip off)', () => {
    const r = rig()
    r.hey.setEnabled(true)
    r.hey.cancelRequest()
    expect(r.log.cancels).toBe(0)
    expect(r.hey.view().phase).toBe('waiting')
  })

  it('a request that trails off into silence hides the words', () => {
    const r = rig()
    r.hey.setEnabled(true)
    r.hey.onDictation(ev({ text: 'hey klip um' }))
    r.hey.onDictation(ev({ state: 'idle' }))
    expect(r.hey.view()).toEqual({ on: true, phase: 'waiting', problem: null })
  })

  it('Klip starting to talk mid-request drops it', () => {
    const r = rig()
    r.hey.setEnabled(true)
    r.hey.onDictation(ev({ text: 'hey klip open' }))
    r.hey.pause()
    expect(r.hey.view()).toEqual({ on: true, phase: 'waiting', problem: null })
  })
})
