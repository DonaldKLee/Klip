import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { DIALOG_MIN_MIN, EMPTY_DIALOG, EMPTY_FORM, FORM, looksLikeForm, stepDialog, stepForm, type DialogState, type FormState } from './offers'

const CHROME = 'com.google.Chrome'
const MIN = 60_000

describe('stepDialog', () => {
  const run = (samples: Array<{ at: number; app: string | null; dialog: boolean | null }>) => {
    let state: DialogState = EMPTY_DIALOG
    const marks: number[] = []
    for (const s of samples) {
      const r = stepDialog(state, s)
      state = r.state
      if (r.forMin !== null) marks.push(r.forMin)
    }
    return { state, marks }
  }
  const every2s = (from: number, to: number, app: string | null, dialog: boolean | null) => Array.from({ length: Math.floor((to - from) / 2000) + 1 }, (_, i) => ({ at: from + i * 2000, app, dialog }))

  it('reports each whole minute once while the same dialog stays open', () => {
    expect(run(every2s(0, 3 * MIN + 5000, 'a.b', true)).marks).toEqual([1, 2, 3])
  })

  it('an unknown reading or a closed dialog starts a new episode', () => {
    const open = every2s(0, 90_000, 'a.b', true)
    const gap = every2s(92_000, 100_000, 'a.b', null)
    const again = every2s(102_000, 102_000 + 90_000, 'a.b', true)
    expect(run([...open, ...gap, ...again]).marks).toEqual([1, 1])
  })

  it('a different app starts over', () => {
    const r = run([...every2s(0, 100_000, 'a.b', true), ...every2s(102_000, 150_000, 'c.d', true)])
    expect(r.marks).toEqual([1])
  })

  it('the offer minute is two', () => {
    expect(DIALOG_MIN_MIN).toBe(2)
  })

  it('never reports without a dialog, whatever the samples are (property)', () => {
    fc.assert(
      fc.property(fc.array(fc.record({ gap: fc.integer({ min: 1, max: 200_000 }), app: fc.option(fc.constantFrom('a.b', 'c.d'), { nil: null }), dialog: fc.constantFrom(false, null) })), (xs) => {
        let at = 0
        const samples = xs.map((x) => ({ at: (at += x.gap), app: x.app, dialog: x.dialog }))
        expect(run(samples).marks).toEqual([])
      }),
    )
  })

  it('minute marks only go up within one episode (property)', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 1, max: 90_000 }), { minLength: 1, maxLength: 80 }), (gaps) => {
        let at = 0
        const marks = run(gaps.map((g) => ({ at: (at += g), app: 'a.b', dialog: true }))).marks
        expect(marks).toEqual([...marks].sort((a, b) => a - b))
        expect(new Set(marks).size).toBe(marks.length)
      }),
    )
  })
})

describe('looksLikeForm', () => {
  it('matches form-like page titles and not near misses', () => {
    for (const t of ['Job Application - Acme', 'Checkout | Shop', 'Sign up for Foo', 'Expense report form', 'Register now']) expect(looksLikeForm(t), t).toBe(true)
    for (const t of ['Platform engineering blog', 'Inbox (3) - Gmail', 'Transformers - Wikipedia', 'Reformation']) expect(looksLikeForm(t), t).toBe(false)
    expect(looksLikeForm(null)).toBe(false)
  })
})

describe('stepForm', () => {
  const TITLE = 'Expense report form'
  const typing = (from: number, n: number, title = TITLE, app = CHROME) => Array.from({ length: n }, (_, i) => ({ at: from + i * 2000, app, title, keyIdleS: 1 }))
  const quiet = (from: number, to: number, title = TITLE, app = CHROME) => {
    const out = []
    for (let at = from; at <= to; at += 2000) out.push({ at, app, title, keyIdleS: (at - from) / 1000 + 5 })
    return out
  }
  const run = (samples: Array<{ at: number; app: string | null; title: string | null; keyIdleS: number }>) => {
    let state: FormState = EMPTY_FORM
    let offers = 0
    for (const s of samples) {
      const r = stepForm(state, s)
      state = r.state
      if (r.offer) {
        offers++
        // The service marks the form offered once a bubble really showed.
        state = { ...state, offered: true }
      }
    }
    return { state, offers }
  }

  it('offers once, after real typing and a pause', () => {
    const t = typing(0, FORM.typedSamples + 5)
    const end = t.at(-1)!.at
    expect(run([...t, ...quiet(end + 2000, end + FORM.quietMs + 20_000)]).offers).toBe(1)
  })

  it('keeps offering every 20 seconds while the screen is busy, until a bubble shows', () => {
    const t = typing(0, 30)
    const end = t.at(-1)!.at
    let state: FormState = EMPTY_FORM
    let offers = 0
    for (const s of [...t, ...quiet(end + 2000, end + FORM.quietMs + 62_000)]) {
      const r = stepForm(state, s)
      state = r.state
      if (r.offer) offers++
    }
    expect(offers).toBeGreaterThanOrEqual(3)
    expect(offers).toBeLessThanOrEqual(5)
  })

  it('does not offer for a few keystrokes', () => {
    const t = typing(0, 3)
    expect(run([...t, ...quiet(t.at(-1)!.at + 2000, t.at(-1)!.at + 5 * MIN)]).offers).toBe(0)
  })

  it('does not offer before the pause is long enough', () => {
    const t = typing(0, 30)
    const end = t.at(-1)!.at
    expect(run([...t, ...quiet(end + 2000, end + FORM.quietMs - 4000)]).offers).toBe(0)
  })

  it('does not offer on a page that does not look like a form', () => {
    const t = typing(0, 30, 'Inbox (3) - Gmail')
    expect(run([...t, ...quiet(t.at(-1)!.at + 2000, t.at(-1)!.at + 5 * MIN, 'Inbox (3) - Gmail')]).offers).toBe(0)
  })

  it('never looks at an app that is not a browser', () => {
    const t = typing(0, 30, TITLE, 'com.apple.Notes')
    expect(run([...t, ...quiet(t.at(-1)!.at + 2000, t.at(-1)!.at + 5 * MIN, TITLE, 'com.apple.Notes')]).offers).toBe(0)
  })

  it('a moment that has passed is not offered', () => {
    const t = typing(0, 30)
    const end = t.at(-1)!.at
    expect(run([...t, { at: end + FORM.staleMs + 10_000, app: CHROME, title: TITLE, keyIdleS: 700 }]).offers).toBe(0)
  })

  it('offers again for a different form, not for the same one twice', () => {
    const a = typing(0, 30)
    const aEnd = a.at(-1)!.at
    const b = typing(aEnd + 3 * MIN, 30, 'Job application')
    const bEnd = b.at(-1)!.at
    const all = [...a, ...quiet(aEnd + 2000, aEnd + 2 * MIN), ...b, ...quiet(bEnd + 2000, bEnd + 2 * MIN, 'Job application'), ...quiet(bEnd + 2 * MIN + 2000, bEnd + 4 * MIN, 'Job application')]
    expect(run(all).offers).toBe(2)
  })

  it('offers at most once on one page, however it is used (property)', () => {
    fc.assert(
      fc.property(fc.array(fc.record({ gap: fc.integer({ min: 1, max: 30_000 }), key: fc.integer({ min: 0, max: 400 }) }), { maxLength: 400 }), (xs) => {
        let at = 0
        let state = EMPTY_FORM
        let offers = 0
        for (const x of xs) {
          at += x.gap
          const r = stepForm(state, { at, app: CHROME, title: TITLE, keyIdleS: x.key })
          state = r.state
          if (r.offer) {
            offers++
            state = { ...state, offered: true }
          }
        }
        expect(offers).toBeLessThanOrEqual(1)
      }),
    )
  })

  it('never offers on a page that is not form-like, whatever the samples (property)', () => {
    fc.assert(
      fc.property(fc.array(fc.record({ gap: fc.integer({ min: 1, max: 30_000 }), key: fc.integer({ min: 0, max: 400 }) }), { maxLength: 300 }), (xs) => {
        let at = 0
        let state = EMPTY_FORM
        for (const x of xs) {
          at += x.gap
          const r = stepForm(state, { at, app: CHROME, title: 'Inbox (3) - Gmail', keyIdleS: x.key })
          state = r.state
          expect(r.offer).toBe(false)
        }
      }),
    )
  })
})
