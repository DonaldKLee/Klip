import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { approvalPreview, PREVIEW_LIMITS, truncatePreview } from './approval-preview'
import type { Action, TargetRef } from './protocol'

const target = fc.option(
  fc.record({ role: fc.string({ maxLength: 12 }), label: fc.string({ maxLength: 12 }), secure: fc.boolean(), terminal: fc.option(fc.boolean(), { nil: undefined }) }) as fc.Arbitrary<TargetRef>,
  { nil: null },
)
const decision = fc.constantFrom('allow' as const, 'ask' as const, 'deny' as const)
const text = fc.string({ minLength: 1, maxLength: 200, unit: 'binary' })

const typeAction = (t: TargetRef | null, textLength: number): Action => ({ kind: 'type', app: null, target: t, textLength, hasNewline: false })

describe('approvalPreview (security rules 4 and 8)', () => {
  it('shows text only for an ask on a type action, never into a secure field or a terminal', () => {
    fc.assert(
      fc.property(target, decision, text, fc.boolean(), (t, d, s, honestLength) => {
        const length = honestLength ? [...s].length : [...s].length + 1
        const shown = approvalPreview(typeAction(t, length), { decision: d }, s)
        const allowed = d === 'ask' && honestLength && t?.secure !== true && t?.terminal !== true
        expect(shown).toBe(allowed ? s : null)
      }),
    )
  })

  it('never shows text for any other kind of action', () => {
    const others: Action[] = [
      { kind: 'keys', app: null, target: null, keys: 'return' },
      { kind: 'click', app: null, target: null, point: { x: 1, y: 1 }, button: 'left', count: 1 },
      { kind: 'observe', app: null, screenshot: true },
      { kind: 'wait', app: null, seconds: 1 },
    ]
    fc.assert(
      fc.property(fc.constantFrom(...others), decision, text, (a, d, s) => {
        expect(approvalPreview(a, { decision: d }, s)).toBeNull()
      }),
    )
  })

  it('has nothing to show without a preview', () => {
    expect(approvalPreview(typeAction(null, 3), { decision: 'ask' }, null)).toBeNull()
    expect(approvalPreview(typeAction(null, 3), { decision: 'ask' }, undefined)).toBeNull()
    expect(approvalPreview(typeAction(null, 3), { decision: 'ask' }, '')).toBeNull()
  })
})

describe('approvalPreview for a note', () => {
  const save = (bytes: number): Action => ({ kind: 'save', app: null, name: 'Brief', format: 'md', bytes })
  it('shows the note only for an ask, and only when its size matches', () => {
    fc.assert(
      fc.property(text, decision, (s, d) => {
        const bytes = new TextEncoder().encode(s).length
        expect(approvalPreview(save(bytes), { decision: d }, s)).toBe(d === 'ask' ? s : null)
        expect(approvalPreview(save(bytes + 1), { decision: d }, s)).toBeNull()
      }),
    )
  })
})

describe('truncatePreview', () => {
  it('keeps a short text whole, and cuts a long one at the character or line limit', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 900, unit: 'binary' }), (s) => {
        const { shown, truncated } = truncatePreview(s)
        expect(s.startsWith(shown)).toBe(true)
        expect([...shown].length).toBeLessThanOrEqual(PREVIEW_LIMITS.chars)
        expect(shown.split('\n').length).toBeLessThanOrEqual(PREVIEW_LIMITS.lines)
        expect(truncated).toBe(shown !== s)
      }),
    )
  })

  it('cuts by lines', () => {
    const lines = Array.from({ length: 20 }, (_, i) => `l${i}`).join('\n')
    expect(truncatePreview(lines)).toEqual({ shown: lines.split('\n').slice(0, PREVIEW_LIMITS.lines).join('\n'), truncated: true })
  })
})
