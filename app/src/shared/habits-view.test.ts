import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { formatHabits, parseHabits, DEFAULT_RULES } from './habits-file'
import { forgottenLine, habitsStatusLine, routineFromReply, updatedWords, whySentence, withoutNoticed } from './habits-view'

const counts = (runs: number, offers: number, habits: number) => ({ records: runs + offers, runs, offers, habits, tombstones: 0, badLines: 0 })

describe('the status line under Habit memory', () => {
  it('says what Klip knows, when it last updated, and plurals right', () => {
    expect(habitsStatusLine({ counts: counts(6, 1, 2), lastUpdated: '2026-11-16 09:30', paused: false })).toBe('Knows 6 runs and 1 offer, 2 habits. Updated Nov 16, 9:30.')
    expect(habitsStatusLine({ counts: counts(1, 0, 0), lastUpdated: null, paused: false })).toBe('Knows 1 run.')
    expect(habitsStatusLine({ counts: counts(0, 0, 0), lastUpdated: null, paused: false })).toBe('Nothing written down yet. Run a Routine and Klip starts learning.')
  })
  it('leads with Paused', () => {
    expect(habitsStatusLine({ counts: counts(2, 0, 0), lastUpdated: null, paused: true })).toMatch(/^Paused: /)
  })
  it('reads the updated stamp as words', () => {
    expect(updatedWords('2026-01-05 14:07')).toBe('Jan 5, 14:07')
    expect(updatedWords('soon')).toBe('soon')
  })
  it('counts the forgotten', () => {
    expect(forgottenLine(1)).toContain('the 1 pattern you deleted')
    expect(forgottenLine(3)).toContain('the 3 patterns')
  })
})

describe('Forget on one noticed line', () => {
  const doc = {
    updated: '2026-11-16 09:30',
    rules: `${DEFAULT_RULES}- never suggest on: Chase\n`,
    noticed: [
      { id: 'h-3f2a', text: 'You run “Weekly report” on Monday mornings.' },
      { id: 'h-91bc', text: 'You paste between Preview and Safari.' },
    ],
    routines: ['Weekly report: 6 runs.'],
  }
  it('removes only that line and keeps every other byte', () => {
    const text = formatHabits(doc)
    const out = withoutNoticed(text, 'h-3f2a')!
    expect(out).not.toContain('h-3f2a')
    expect(out).toContain('h-91bc')
    expect(text.replace(/- \[h-3f2a\][^\n]*\n/, '')).toBe(out)
    const p = parseHabits(out)
    expect(p.ok && p.doc.noticed.map((l) => l.id)).toEqual(['h-91bc'])
    expect(p.ok && p.doc.rules).toBe(doc.rules)
  })
  it('never touches Rules, and says so when the id is not there', () => {
    const text = formatHabits({ ...doc, rules: `${DEFAULT_RULES}- never suggest on: h-3f2a\n` })
    expect(withoutNoticed(text, 'h-0000')).toBeNull()
    expect(withoutNoticed(formatHabits({ ...doc, noticed: [] }), 'h-3f2a')).toBeNull()
  })
  it('round-trips through the parser for any set of ids', () => {
    fc.assert(
      fc.property(fc.uniqueArray(fc.integer({ min: 0, max: 0xffff }), { minLength: 1, maxLength: 8 }), fc.nat(), (nums, pick) => {
        const ids = nums.map((n) => `h-${n.toString(16).padStart(4, '0')}`)
        const text = formatHabits({ ...doc, noticed: ids.map((id) => ({ id, text: 'A line.' })) })
        const gone = ids[pick % ids.length]!
        const p = parseHabits(withoutNoticed(text, gone)!)
        return p.ok && p.doc.noticed.length === ids.length - 1 && !p.doc.noticed.some((l) => l.id === gone)
      }),
    )
  })
})

describe('Why am I seeing this?', () => {
  it('turns the confidence into a plain sentence', () => {
    const s = whySentence({ whyLine: 'You ran this 6 times in Gmail, usually on Monday mornings, last on Nov 9 (confidence 78%).', confidence: 0.78 })
    expect(s).toBe('You ran this 6 times in Gmail, usually on Monday mornings, last on Nov 9. Klip is fairly sure about this one (78%).')
    expect(whySentence({ whyLine: 'x (confidence 100%).', confidence: 1 })).toContain('quite sure')
    expect(whySentence({ whyLine: 'x.', confidence: 0.6 })).toContain('isn’t very sure')
  })
  it('leaves a Make a Routine offer’s line as it is', () => {
    expect(whySentence({ whyLine: 'You copied from Preview into Safari 4 times in the last 5 minutes.', confidence: null })).toBe('You copied from Preview into Safari 4 times in the last 5 minutes.')
  })
})

describe('the draft in a Write it for me reply', () => {
  it('takes the last markdown block', () => {
    const reply = 'Here it is:\n\n```markdown\n---\nname: One\n---\n```\n\nOr better:\n\n```markdown\n---\nname: Two\n---\n\n## Goal\nDo it.\n```\n'
    expect(routineFromReply(reply)).toBe('---\nname: Two\n---\n\n## Goal\nDo it.\n')
  })
  it('takes a plain block and gives null without one', () => {
    expect(routineFromReply('```\nhello\n```')).toBe('hello\n')
    expect(routineFromReply('No file, sorry.')).toBeNull()
    expect(routineFromReply('```markdown\n\n```')).toBeNull()
  })
})
