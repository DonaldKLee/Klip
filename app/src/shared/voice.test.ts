import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { ApprovalRequest, ChatMessage, NudgeView } from './ipc'
import type { Action } from './protocol'
import { DEFAULT_VOICE, EMPTY_WATCH, onlyCompactVoices, approvalLine, parseAnswer, parseSayVoices, parseVoiceSettings, spokenSummary, voiceCues, words, type VoiceSettings, type WatchedSession } from './voice'

const ON: VoiceSettings = { ...DEFAULT_VOICE, on: true }
const NEGATIVE = ['no', 'not', 'don’t', "don't", 'never', 'wait', 'stop', 'cancel', 'nope', 'nah', 'but']
const YES_WORDS = ['yes', 'yeah', 'yep', 'sure', 'ok', 'okay', 'go ahead', 'do it', 'approve']

const typing: Action = { kind: 'type', app: { name: 'Safari', bundleId: 'com.apple.Safari', pid: 1 }, target: { role: 'AXTextField', label: 'Amount', secure: false }, textLength: 6, hasNewline: false }
const approval = (id: string, firm = false): ApprovalRequest => ({ id, action: typing, reason: 'r', expiresAt: 0, preview: 'SECRET-TEXT', ...(firm ? { firm: true } : {}) })
const ghostMsg = (id: string, text: string, streaming = false): ChatMessage => ({ id, role: 'ghost', text, at: 1, streaming })
const session = (over: Partial<WatchedSession> = {}): WatchedSession => ({ id: 's1', name: 'Pumpkin', approval: null, taskRunning: false, messages: [], ...over })
const nudge = (id: string, choices = ['Look at my screen']): NudgeView => ({ id, recipeId: 'r', helperId: 's1', text: 'Stuck? Want a fresh pair of eyes?', choices, expiresAt: 0, why: '' })

describe('reading a spoken answer', () => {
  it('reads plain yes, no and stop', () => {
    expect(parseAnswer('Yes.')).toEqual({ kind: 'yes', rest: '' })
    expect(parseAnswer('yeah sure')).toMatchObject({ kind: 'yes' })
    expect(parseAnswer('No thanks')).toEqual({ kind: 'no' })
    expect(parseAnswer('not now')).toEqual({ kind: 'no' })
    expect(parseAnswer("Don't.")).toEqual({ kind: 'no' })
    expect(parseAnswer('Stop.')).toEqual({ kind: 'stop' })
    expect(parseAnswer('never mind')).toEqual({ kind: 'stop' })
    expect(parseAnswer('')).toEqual({ kind: 'none' })
    expect(parseAnswer('  ...  ')).toEqual({ kind: 'none' })
  })

  it('keeps what comes after a yes as the request, with its case', () => {
    expect(parseAnswer('Yes, file it in Receipts.')).toEqual({ kind: 'yes', rest: 'file it in Receipts' })
    expect(parseAnswer('yes please do xyz for me')).toEqual({ kind: 'yes', rest: 'do xyz for me' })
    expect(parseAnswer('Sure, and then email Sam')).toEqual({ kind: 'yes', rest: 'email Sam' })
  })

  it('anything else is a new request', () => {
    expect(parseAnswer('What time is my next meeting?')).toEqual({ kind: 'say', text: 'What time is my next meeting?' })
  })

  it('does not hear "no" inside other words', () => {
    expect(parseAnswer('nothing much')).toEqual({ kind: 'say', text: 'nothing much' })
    expect(words('Notes app')).toEqual(['notes', 'app'])
  })

  it('strict (approvals): a yes with any doubt in it is not a yes', () => {
    fc.assert(
      fc.property(fc.constantFrom(...YES_WORDS), fc.array(fc.constantFrom('please', 'go', 'it', 'now', 'the', 'one'), { maxLength: 2 }), fc.constantFrom(...NEGATIVE), fc.array(fc.constantFrom('do', 'that', 'it', 'yet'), { maxLength: 3 }), (yes, mid, neg, tail) => {
        const said = [yes, ...mid, neg, ...tail].join(' ')
        expect(parseAnswer(said, true).kind).not.toBe('yes')
      }),
    )
    expect(parseAnswer('yes, actually no', true).kind).not.toBe('yes')
    expect(parseAnswer('yes but wait', true).kind).not.toBe('yes')
    expect(parseAnswer('yes go ahead', true).kind).toBe('yes')
  })

  it('strict: a request is never an approval', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 80 }), (text) => {
        const a = parseAnswer(text, true)
        expect(a.kind === 'say').toBe(false)
        if (a.kind === 'yes') expect(words(text).length).toBeLessThanOrEqual(6)
      }),
    )
  })

  it('anything starting with a no is never a yes', () => {
    fc.assert(
      fc.property(fc.constantFrom('no', 'nope', 'nah', 'not now', "don't", 'do not', 'skip'), fc.string({ maxLength: 60 }), fc.boolean(), (no, rest, strict) => {
        expect(parseAnswer(`${no} ${rest}`, strict).kind).not.toBe('yes')
      }),
    )
  })

  it('never throws, and the rest is never longer than what was said', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 3000 }), fc.boolean(), (text, strict) => {
        const a = parseAnswer(text, strict)
        if (a.kind === 'yes') expect(a.rest.length).toBeLessThanOrEqual(text.length)
        if (a.kind === 'say') expect(a.text.length).toBeLessThanOrEqual(2000)
      }),
    )
  })
})

describe('what Klip says', () => {
  it('a reply is said without code, links or markdown, and short', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 2000 }), fc.integer({ min: 40, max: 400 }), (md, max) => {
        const out = spokenSummary(md, max)
        expect(out.length).toBeLessThanOrEqual(max)
        expect(out).not.toMatch(/```|https?:\/\/|[*_`#|]/)
      }),
    )
    const md = '## Done\n\nI filled in the **expense form** with $42.10. See [the receipt](https://x.test/r.pdf).\n\n```js\nconsole.log(1)\n```\n- Filed it in `Receipts`'
    expect(spokenSummary(md)).toBe('Done I filled in the expense form with $42.10. See the receipt. Filed it in Receipts')
  })

  it('keeps whole sentences when they fit', () => {
    expect(spokenSummary('First one. Second one is a bit longer. Third.', 30)).toBe('First one.')
    expect(spokenSummary('x'.repeat(100), 20).length).toBeLessThanOrEqual(20)
  })

  it('an approval is said from the action fields: the typed text is never in it', () => {
    const line = approvalLine('Pumpkin', approval('a'), true)
    expect(line).toBe('Pumpkin wants to type 6 characters into Amount in Safari. Yes or no?')
    expect(line).not.toContain('SECRET')
    expect(approvalLine('Pumpkin', approval('a'), false)).toMatch(/on your screen/)
  })
})

describe('when Klip speaks', () => {
  it('the first snapshot only primes: nothing from before launch is read out', () => {
    const { cues } = voiceCues(EMPTY_WATCH, [session({ approval: approval('a') })], nudge('n'), ON)
    expect(cues).toEqual([])
  })

  it('says a new approval, tip and finished reply once each', () => {
    const w0 = voiceCues(EMPTY_WATCH, [session({ taskRunning: true })], null, ON).next
    const { next, cues } = voiceCues(w0, [session({ approval: approval('a') , taskRunning: true })], nudge('n'), ON)
    expect(cues.map((c) => c.kind)).toEqual(['approval', 'nudge'])
    const ended = voiceCues(next, [session({ messages: [ghostMsg('m1', 'All done. The form is filled in.')] })], null, ON)
    expect(ended.cues.map((c) => c.kind)).toEqual(['resolved', 'reply'])
  })

  it('a firm ask is never answerable by voice; others only with the switch on', () => {
    const w0 = voiceCues(EMPTY_WATCH, [session()], null, ON).next
    const firm = voiceCues(w0, [session({ approval: approval('a', true) })], null, { ...ON, approveByVoice: true }).cues[0]
    const soft = voiceCues(w0, [session({ approval: approval('b') })], null, { ...ON, approveByVoice: true }).cues[0]
    const off = voiceCues(w0, [session({ approval: approval('c') })], null, ON).cues[0]
    expect(firm).toMatchObject({ kind: 'approval', mayAnswer: false })
    expect(soft).toMatchObject({ kind: 'approval', mayAnswer: true })
    expect(off).toMatchObject({ kind: 'approval', mayAnswer: false })
  })

  it('a yes to a tip taps its first real choice, not "Not now"', () => {
    const w0 = voiceCues(EMPTY_WATCH, [session()], null, ON).next
    expect(voiceCues(w0, [session()], nudge('n', ['Not now', 'Take over']), ON).cues[0]).toMatchObject({ choice: 1 })
    expect(voiceCues(w0, [session()], nudge('n', ['Not now']), ON).cues[0]).toMatchObject({ choice: null })
  })

  it('says nothing while voice is off, and nothing for a reply still streaming', () => {
    const w0 = voiceCues(EMPTY_WATCH, [session({ taskRunning: true })], null, ON).next
    expect(voiceCues(w0, [session({ approval: approval('a') })], nudge('n'), DEFAULT_VOICE).cues).toEqual([])
    expect(voiceCues(w0, [session({ messages: [ghostMsg('m', 'hi', true)] })], null, ON).cues).toEqual([])
  })

  it('the same snapshot twice says nothing new', () => {
    const arb = fc.record({
      approvalId: fc.option(fc.constantFrom('a', 'b'), { nil: null }),
      running: fc.boolean(),
      msg: fc.option(fc.constantFrom('m1', 'm2'), { nil: null }),
      nudgeId: fc.option(fc.constantFrom('n1', 'n2'), { nil: null }),
    })
    fc.assert(
      fc.property(fc.array(arb, { maxLength: 8 }), arb, fc.boolean(), (history, last, speak) => {
        const settings = { ...ON, speakReplies: speak }
        const toArgs = (x: typeof last) => [[session({ approval: x.approvalId ? approval(x.approvalId) : null, taskRunning: x.running, messages: x.msg ? [ghostMsg(x.msg, 'Done.')] : [] })], x.nudgeId ? nudge(x.nudgeId) : null] as const
        let w = EMPTY_WATCH
        for (const h of [...history, last]) w = voiceCues(w, ...toArgs(h), settings).next
        expect(voiceCues(w, ...toArgs(last), settings).cues).toEqual([])
      }),
    )
  })
})

describe('settings and voices', () => {
  it('reads saved settings safely', () => {
    fc.assert(
      fc.property(fc.anything(), (raw) => {
        const s = parseVoiceSettings(raw)
        expect(s.rate).toBeGreaterThanOrEqual(120)
        expect(s.rate).toBeLessThanOrEqual(300)
        expect(s.voice === null || /^[A-Za-z]/.test(s.voice)).toBe(true)
      }),
    )
    expect(parseVoiceSettings(undefined)).toEqual(DEFAULT_VOICE)
    expect(parseVoiceSettings({ on: true, voice: '-o /tmp/x', rate: 9999 })).toEqual({ ...DEFAULT_VOICE, on: true, rate: 300 })
    expect(DEFAULT_VOICE.on).toBe(false)
    expect(DEFAULT_VOICE.approveByVoice).toBe(false)
    expect(DEFAULT_VOICE.voiceFirst).toBe(false)
    expect(parseVoiceSettings({ on: false, voiceFirst: true }).voiceFirst).toBe(false)
    expect(parseVoiceSettings({ on: true, voiceFirst: true }).voiceFirst).toBe(true)
  })

  it('parses `say -v ?` (recorded output): English, natural voices only, best first', () => {
    const out = [
      'Albert              en_US    # Hello! My name is Albert.',
      'Alice               it_IT    # Ciao! Mi chiamo Alice.',
      'Eddy (English (UK)) en_GB    # Hello! My name is Eddy.',
      'Samantha            en_US    # Hello! My name is Samantha.',
      'Zarvox              en_US    # Hello! My name is Zarvox.',
      'Grandma (English (US)) en_US # Hello! My name is Grandma.',
      'Ava (Premium)       en_US    # Hello! My name is Ava.',
      'Daniel (Enhanced)   en_GB    # Hello! My name is Daniel.',
      'garbage line',
    ].join('\n')
    const voices = parseSayVoices(out)
    expect(voices).toEqual([
      { name: 'Ava (Premium)', lang: 'en_US' },
      { name: 'Daniel (Enhanced)', lang: 'en_GB' },
      { name: 'Samantha', lang: 'en_US' },
    ])
    expect(onlyCompactVoices(voices)).toBe(false)
    expect(onlyCompactVoices(voices.slice(2))).toBe(true)
  })
})
