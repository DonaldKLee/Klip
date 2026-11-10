import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { needsYouBanner, needsYouPlan, parseNotifyPrefs } from './notify'
import type { Action } from './protocol'

const prefs = fc.record({ sound: fc.boolean(), banner: fc.boolean() })

describe('needs you', () => {
  it('does nothing while Klip is in front, and otherwise follows the two switches', () => {
    fc.assert(
      fc.property(prefs, fc.boolean(), (p, front) => {
        expect(needsYouPlan(front, p)).toEqual(front ? { sound: false, banner: false } : p)
      }),
    )
  })

  it('reads saved preferences safely: on unless exactly false', () => {
    fc.assert(
      fc.property(fc.anything(), (raw) => {
        const p = parseNotifyPrefs(raw)
        expect(typeof p.sound).toBe('boolean')
        expect(typeof p.banner).toBe('boolean')
      }),
    )
    expect(parseNotifyPrefs(undefined)).toEqual({ sound: true, banner: true })
    expect(parseNotifyPrefs({ sound: false })).toEqual({ sound: false, banner: true })
  })

  it('the banner names the helper and the action in plain words, with a typed text only as a length', () => {
    const typing: Action = { kind: 'type', app: { name: 'Safari', bundleId: 'com.apple.Safari', pid: 1 }, target: { role: 'AXTextField', label: 'Amount', secure: false }, textLength: 6, hasNewline: false }
    expect(needsYouBanner('Wisp', typing)).toEqual({ title: 'Wisp needs you', body: 'Type 6 characters into “Amount” in Safari?' })
  })
})
