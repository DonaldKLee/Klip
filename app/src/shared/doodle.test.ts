import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { parseInbound } from './protocol'
import { describeHeldNotes, forCall, describeMarks, withoutDismissed, alive, MARK_KINDS, MAX_MARKS, parseDoodle, POINTER_TTL_MS, reanchor, type Mark } from './doodle'

const rect = fc.record({ x: fc.integer({ min: 0, max: 500 }), y: fc.integer({ min: 0, max: 500 }), width: fc.integer({ min: 1, max: 300 }), height: fc.integer({ min: 1, max: 300 }) })
const markArb = (i: number) =>
  fc.record({ kind: fc.constantFrom(...MARK_KINDS), rect }).map(({ kind, rect }): Mark => ({
    id: `m${i}`, kind, rect,
    ...(kind === 'note' ? { text: 'hi' } : {}),
    ...(kind === 'badge' ? { n: 1 } : {}),
    ...(kind === 'arrow' ? { to: { x: 1, y: 2 } } : {}),
  }))
const marksArb = fc.integer({ min: 0, max: MAX_MARKS }).chain((n) => fc.tuple(...Array.from({ length: n }, (_, i) => markArb(i))))
const win = { x: 0, y: 0, width: 1000, height: 1000 }

describe('doodle messages', () => {
  it('accepts a valid message whole', () => {
    fc.assert(fc.property(marksArb, (marks) => {
      expect(parseDoodle({ windowId: 'w', window: win, marks })?.marks).toEqual(marks)
    }))
  })
  it('one bad mark rejects the whole message', () => {
    fc.assert(fc.property(marksArb, fc.nat(), fc.anything(), (marks, at, junk) => {
      fc.pre(marks.length > 0 && (typeof junk !== 'object' || junk === null))
      const bad = marks.map((m, i) => (i === at % marks.length ? junk : m))
      expect(parseDoodle({ windowId: 'w', window: win, marks: bad })).toBeNull()
    }))
  })
  it('rejects too many marks, duplicate ids, HTML-free long notes and unknown kinds', () => {
    const m = (id: string): Mark => ({ id, kind: 'circle', rect: { x: 0, y: 0, width: 1, height: 1 } })
    expect(parseDoodle({ windowId: 'w', window: win, marks: Array.from({ length: MAX_MARKS + 1 }, (_, i) => m(`a${i}`)) })).toBeNull()
    expect(parseDoodle({ windowId: 'w', window: win, marks: [m('a'), m('a')] })).toBeNull()
    expect(parseDoodle({ windowId: 'w', window: win, marks: [{ ...m('a'), kind: 'note', text: 'x'.repeat(601) }] })).toBeNull()
    expect(parseDoodle({ windowId: 'w', window: win, marks: [{ ...m('a'), kind: 'scribble' }] })).toBeNull()
    expect(parseDoodle({ windowId: 'w', window: win, marks: [{ ...m('a'), x: 1 }, { id: 'b', kind: 'note', rect: m('b').rect }] })).toBeNull()
  })
})

describe('reanchor and expiry', () => {
  it('never yields a mark outside the window', () => {
    fc.assert(fc.property(marksArb, fc.integer({ min: -800, max: 800 }), fc.integer({ min: -800, max: 800 }), (marks, dx, dy) => {
      for (const m of reanchor(marks, win, win, { dx, dy })) {
        expect(m.rect.x).toBeGreaterThanOrEqual(0)
        expect(m.rect.y).toBeGreaterThanOrEqual(0)
        expect(m.rect.x + m.rect.width).toBeLessThanOrEqual(win.width)
        expect(m.rect.y + m.rect.height).toBeLessThanOrEqual(win.height)
      }
    }))
  })
  it('drops everything when the window is resized', () => {
    fc.assert(fc.property(marksArb, (marks) => {
      expect(reanchor(marks, win, { ...win, width: 900 }, { dx: 0, dy: 0 })).toEqual([])
    }))
  })
  it('notes outlive pointers, which expire at the limit', () => {
    fc.assert(fc.property(marksArb, fc.integer({ min: 0, max: 100_000 }), (marks, age) => {
      const out = alive(marks, age)
      expect(out.filter((m) => m.kind === 'note')).toEqual(marks.filter((m) => m.kind === 'note'))
      if (age >= POINTER_TTL_MS) expect(out.every((m) => m.kind === 'note')).toBe(true)
      else expect(out).toEqual(marks)
    }))
  })
})

describe('bridge message', () => {
  it('accepts clear and valid marks, and rejects a bad list whole', () => {
    expect(parseInbound({ type: 'doodle.update', doodle: null }).ok).toBe(true)
    const ok = { windowId: 's1', window: win, marks: [{ id: 'm1', kind: 'circle', rect: { x: 1, y: 2, width: 3, height: 4 } }] }
    expect(parseInbound({ type: 'doodle.update', doodle: ok }).ok).toBe(true)
    expect(parseInbound({ type: 'doodle.update', doodle: { ...ok, marks: [...ok.marks, { id: 'm2', kind: 'scribble' }] } }).ok).toBe(false)
    expect(parseInbound({ type: 'doodle.update' }).ok).toBe(false)
  })
})

describe('dismissed marks stay dismissed', () => {
  it('never shows a dismissed mark again, and a cleared set never returns', () => {
    fc.assert(fc.property(marksArb, fc.nat(), (marks, at) => {
      const msg = { windowId: 'w', window: win, marks }
      expect(withoutDismissed(msg, { windowId: 'w', ids: [], all: true })).toBeNull()
      if (marks.length === 0) return
      const gone = marks[at % marks.length]!.id
      const out = withoutDismissed(msg, { windowId: 'w', ids: [gone], all: false })
      expect(out?.marks.some((m) => m.id === gone) ?? false).toBe(false)
      expect(out?.marks.length ?? 0).toBe(marks.length - 1)
    }))
  })
  it('a new set (new window id) is not affected', () => {
    const msg = { windowId: 'w2', window: win, marks: [{ id: 'm1', kind: 'circle' as const, rect: { x: 0, y: 0, width: 1, height: 1 } }] }
    expect(withoutDismissed(msg, { windowId: 'w1', ids: [], all: true })).toEqual(msg)
  })
})

describe('chat line', () => {
  it('names each mark in words and says what could not be placed', () => {
    const msg = { windowId: 'w', window: win, unplaced: ['x'], marks: [{ id: 'm1', kind: 'badge' as const, n: 1, label: 'Sign up', rect: { x: 0, y: 0, width: 1, height: 1 } }, { id: 'm2', kind: 'circle' as const, rect: { x: 0, y: 0, width: 1, height: 1 } }] }
    expect(describeMarks(msg)).toBe('Klip marked on screen: 1. “Sign up”; circled an item. Could not place one mark.')
  })
  it('never throws for any valid message', () => {
    fc.assert(fc.property(marksArb, (marks) => {
      expect(describeMarks({ windowId: 'w', window: win, marks }).startsWith('Klip marked on screen:')).toBe(true)
    }))
  })
})

describe('notes during calls', () => {
  const note = { id: 'n', kind: 'note' as const, text: 'secret', rect: { x: 0, y: 0, width: 1, height: 1 } }
  const circle = { id: 'c', kind: 'circle' as const, rect: { x: 0, y: 0, width: 1, height: 1 } }
  it('a note never reaches the screen during a call unless allowed; shapes still do', () => {
    fc.assert(fc.property(marksArb, fc.boolean(), fc.boolean(), (marks, call, allow) => {
      const msg = { windowId: 'w', window: win, marks, ...(call ? { call: true } : {}) }
      const { shown, held } = forCall(msg, allow)
      if (call && !allow) {
        expect(shown?.marks.some((m) => m.kind === 'note') ?? false).toBe(false)
        expect(held).toEqual(marks.filter((m) => m.kind === 'note'))
        expect((shown?.marks.length ?? 0) + held.length).toBe(marks.length)
      } else expect(shown).toEqual(msg)
    }))
  })
  it('keeps the words in the chat', () => {
    const { held } = forCall({ windowId: 'w', window: win, call: true, marks: [note, circle] }, false)
    expect(describeHeldNotes(held)).toContain('secret')
  })
  it('reads the call flag from the bridge and rejects a non-boolean', () => {
    const ok = { windowId: 's', window: win, marks: [circle] }
    expect(parseInbound({ type: 'doodle.update', doodle: { ...ok, call: true } }).ok).toBe(true)
    expect(parseInbound({ type: 'doodle.update', doodle: { ...ok, call: 'yes' } }).ok).toBe(false)
  })
})
