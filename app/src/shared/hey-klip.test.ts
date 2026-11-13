import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { MAX_SPOKEN_REQUEST, acknowledgement, parseWake, routeRequest } from './hey-klip'

describe('parseWake', () => {
  it.each([
    ['Hey Klip, how do I solve this?', 'how do I solve this?'],
    ['hey clip how do i solve this', 'how do i solve this'],
    ['Okay, Klip.', ''],
    ['Hi Clip! what is this', 'what is this'],
    ['  "Hey, Klip" open the calendar', 'open the calendar'],
  ])('wakes on %s', (heard, rest) => {
    expect(parseWake(heard)).toEqual({ woke: true, rest })
  })

  it.each(['clip the video', 'the clip is long', 'I said hey to Klipper', 'hey clipboard', 'hello there, klip is nice', 'a clip', 'Hey Klipsch speakers', ''])('does not wake on %j', (heard) => {
    expect(parseWake(heard).woke).toBe(false)
  })

  it('only at the start', () => {
    expect(parseWake('well hey klip what is this').woke).toBe(false)
  })

  it('never throws, and caps what it returns', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 3000 }), (s) => {
        const w = parseWake(s)
        expect(w.rest.length).toBeLessThanOrEqual(MAX_SPOKEN_REQUEST)
        if (!w.woke) expect(w.rest).toBe('')
      }),
    )
    expect(parseWake(null as never)).toEqual({ woke: false, rest: '' })
  })

  it('always finds the phrase when it is put in front of anything', () => {
    fc.assert(
      fc.property(fc.constantFrom('hey', 'Hi', 'okay', 'OK', 'hello'), fc.constantFrom('klip', 'Clip', 'KLIP'), fc.constantFrom(' ', ', ', '. '), fc.string({ maxLength: 100 }), (g, n, sep, rest) => {
        expect(parseWake(`${g} ${n}${sep}${rest}`).woke).toBe(true)
      }),
    )
  })
})

describe('routeRequest', () => {
  it.each([
    ['how do I solve this?', 'glance'],
    ["what's on my screen", 'glance'],
    ['what is this error', 'glance'],
    ['explain this to me', 'glance'],
    ['break this down', 'breakdown'],
    ['how is this built', 'breakdown'],
    ['watch my screen for a minute', 'study'],
    ['study this for 15 seconds', 'study'],
    ['what is the capital of France', 'chat'],
    ['never mind', 'cancel'],
    ['', 'none'],
  ])('%j → %s', (text, kind) => {
    expect(routeRequest(text, false).kind).toBe(kind)
  })

  it('treats doing as chat, and says when Remote control is off', () => {
    expect(routeRequest('open my email and reply to Sam', true)).toEqual({ kind: 'chat', needsRemote: false })
    expect(routeRequest('open my email and reply to Sam', false)).toEqual({ kind: 'chat', needsRemote: true })
    expect(routeRequest('solve this for me', false)).toEqual({ kind: 'chat', needsRemote: true })
  })

  it('picks the study length', () => {
    expect(routeRequest('watch my screen for a minute', true)).toEqual({ kind: 'study', seconds: 60 })
    expect(routeRequest('watch my screen for 20 seconds', true)).toEqual({ kind: 'study', seconds: 15 })
    expect(routeRequest('watch my screen', true)).toEqual({ kind: 'study', seconds: 30 })
  })

  it('a question about the screen never acts, even with Remote control on', () => {
    expect(routeRequest('how do I send this email', true).kind).toBe('glance')
  })

  it('never throws, and Remote control is only ever reported, never switched', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 400 }), fc.boolean(), (s, remote) => {
        const m = routeRequest(s, remote)
        expect(Object.keys(m).every((k) => ['kind', 'needsRemote', 'seconds'].includes(k))).toBe(true)
        if (m.kind === 'chat' && remote) expect(m.needsRemote).toBe(false)
      }),
    )
  })
})

describe('acknowledgement', () => {
  it('is short, and says nothing for a normal message', () => {
    expect(acknowledgement({ kind: 'chat', needsRemote: false })).toBeNull()
    expect(acknowledgement({ kind: 'glance' })).toBe('Let me look.')
    expect(acknowledgement({ kind: 'chat', needsRemote: true })).toMatch(/Remote control is off/)
  })
})
