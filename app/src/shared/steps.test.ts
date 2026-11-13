import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { ActivityItem } from './ipc'
import type { Action } from './protocol'
import { MAX_LIVE_STEPS, liveSteps, stepOf } from './steps'

const safari = { name: 'Safari', bundleId: 'com.apple.Safari', pid: 1 }
const item = (action: Action, over: Partial<ActivityItem> = {}): ActivityItem => ({ id: 'r1', sessionId: 's', at: 1, action, decision: 'allow', rule: 'x', reason: '', status: 'ok', summary: '', ...over })
const click = (labelText: string): Action => ({ kind: 'click', app: safari, target: { role: 'AXButton', label: labelText, secure: false }, point: { x: 1, y: 1 }, button: 'left', count: 1 })

describe('live steps', () => {
  it('reads like the example in the plan', () => {
    const items = [
      item({ kind: 'observe', app: safari, screenshot: false }, { id: 'a', at: 1 }),
      item(click('Amount'), { id: 'b', at: 2 }),
      item({ kind: 'type', app: safari, target: null, textLength: 6, hasNewline: false }, { id: 'c', at: 3 }),
      item({ kind: 'keys', app: safari, target: null, keys: 'return' }, { id: 'd', at: 4, status: 'pending', decision: 'ask' }),
    ]
    expect(liveSteps(items).steps.map((s) => s.text).join(' → ')).toBe('Looked at Safari → Clicked “Amount” → Typed 6 characters → Waiting for you')
  })

  it('says plainly when an image of the screen was sent, and not when only the text was read', () => {
    expect(stepOf(item({ kind: 'observe', app: safari, screenshot: true }))?.text).toBe('Sent an image of Safari')
    expect(stepOf(item({ kind: 'observe', app: null, screenshot: true }))?.text).toBe('Sent an image of the screen')
    expect(stepOf(item({ kind: 'observe', app: safari, screenshot: false }))?.text).toBe('Looked at Safari')
  })

  it('keeps the newest few in order and says when earlier ones were left out', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 20 }), (n) => {
        const items = Array.from({ length: n }, (_, i) => item(click(`b${i}`), { id: `r${i}`, at: n - i }))
        const { steps, more } = liveSteps(items)
        expect(steps.length).toBe(Math.min(n, MAX_LIVE_STEPS))
        expect(more).toBe(n > MAX_LIVE_STEPS)
        // Oldest first: the item with the smallest `at` is the highest index.
        expect(steps.map((s) => s.id)).toEqual(items.slice(0, Math.min(n, MAX_LIVE_STEPS)).reverse().map((i) => i.id))
      }),
    )
  })

  it('never shows typed text, whatever the item holds, and is bounded and single-line', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 120 }), fc.string({ maxLength: 12 }), (labelText, secret) => {
        // A type action has no text field; if one sneaks into an object it must not be read.
        const typed = { kind: 'type', app: safari, target: null, textLength: 9, hasNewline: false, text: secret } as unknown as Action
        const s = stepOf(item(typed))
        expect(s.text).toBe('Typed 9 characters')
        const c = stepOf(item(click(labelText))).text
        expect([...c].length).toBeLessThanOrEqual(60)
        expect(c).not.toMatch(/[\n\r]/)
      }),
    )
  })

  it('says what went wrong without changing what it was', () => {
    expect(stepOf(item(click('Send'), { status: 'failed' })).text).toBe('Couldn’t: clicked “Send”')
    expect(stepOf(item(click('Send'), { status: 'declined' })).text).toBe('Declined: clicked “Send”')
    expect(stepOf(item(click('Send'), { status: 'running' })).text).toBe('Clicking “Send”')
    expect(stepOf(item(click('Send'), { status: 'denied', decision: 'deny' })).state).toBe('failed')
  })
})
