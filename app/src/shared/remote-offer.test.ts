import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { REMOTE_MARKER, extractRemoteOffer, glanceOfferInstruction, offerLabel, offerMessageId, remoteOfferInstruction, screenOfferInstruction } from './remote-offer'

describe('extractRemoteOffer', () => {
  it('removes the marker and says it was there', () => {
    expect(extractRemoteOffer(`I can only point in Guide mode.\n\n${REMOTE_MARKER}`)).toEqual({ text: 'I can only point in Guide mode.', offer: true })
  })

  it('leaves a reply without it alone', () => {
    expect(extractRemoteOffer('Done. Cheapest is $212.')).toEqual({ text: 'Done. Cheapest is $212.', offer: false })
  })

  it('never leaves a marker behind, and never invents one (property)', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 300 }), fc.boolean(), (body, withMarker) => {
        const text = withMarker ? `${body}\n${REMOTE_MARKER}` : body.split(REMOTE_MARKER).join('')
        const r = extractRemoteOffer(text)
        expect(r.text).not.toContain(REMOTE_MARKER)
        expect(r.offer).toBe(withMarker)
        // Stripping twice changes nothing.
        expect(extractRemoteOffer(r.text)).toEqual({ text: r.text, offer: false })
      }),
    )
  })
})

describe('offerMessageId', () => {
  const ghost = (id: string, offerRemote?: boolean) => ({ id, role: 'ghost', ...(offerRemote === undefined ? {} : { offerRemote }) })
  it('is the newest offering reply, and only until the user writes again', () => {
    expect(offerMessageId([{ id: 'u1', role: 'user' }, ghost('g1', true)])).toBe('g1')
    expect(offerMessageId([{ id: 'u1', role: 'user' }, ghost('g1', true), { id: 'u2', role: 'user' }])).toBeNull()
    expect(offerMessageId([{ id: 'u1', role: 'user' }, ghost('g1', false)])).toBeNull()
    expect(offerMessageId([])).toBeNull()
  })
})

describe('the instruction', () => {
  it('names the marker, says why, and tells the agent to pick a default instead of asking', () => {
    const t = remoteOfferInstruction()
    expect(t).toContain(REMOTE_MARKER)
    expect(t).toMatch(/sensible default/)
    expect(t).toMatch(/Remote control is off/)
    expect(t).not.toMatch(/\b(ghost|helper)s?\b/i)
  })
})

describe('asking for the screen instead of failing', () => {
  it('tells the agent to ask with the same button, not just say it cannot see', () => {
    const t = screenOfferInstruction()
    expect(t).toContain(REMOTE_MARKER)
    expect(t).toMatch(/do not just say you can.t see it/i)
  })
  it('the button says what the click turns on', () => {
    expect(offerLabel(true, true)).toBe('Turn on Remote control and do it')
    expect(offerLabel(true, false)).toBe('Turn on Remote control and do it')
    expect(offerLabel(false, true)).toBe('Let Klip see your screen and do it')
  })
})

describe('a tapped glance offering to take over (agent-finished-glance-is-fresh)', () => {
  it('tells the glance to suggest first, then end with the marker only when the step needs acting', () => {
    const t = glanceOfferInstruction()
    expect(t).toContain(REMOTE_MARKER)
    expect(t).toMatch(/only look/i)
    expect(t).toMatch(/clicking, typing, scrolling or opening an app/i)
    // A step the user only reads or decides: no marker.
    expect(t).toMatch(/only something the user reads or decides, do not add the line/i)
  })
})
