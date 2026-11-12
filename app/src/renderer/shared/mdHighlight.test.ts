import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { classifyLines, errorLineOf, lineRange } from './mdHighlight'

describe('routine editor colors', () => {
  it('sorts the lines of a routine file', () => {
    const kinds = classifyLines(['---', '# a note', 'name: Test', 'schedule: daily 08:30', '---', '', '## Goal', 'Do it.', '- one', '1. two', '```', '## not a heading', '```'].join('\n')).map((l) => l.kind)
    expect(kinds).toEqual(['rule', 'comment', 'key', 'key', 'rule', 'text', 'h2', 'text', 'bullet', 'bullet', 'fence', 'text', 'fence'])
  })

  it('splits a header line into its key and value', () => {
    expect(classifyLines('---\nname: My routine\n---')[1]).toEqual({ kind: 'key', text: 'name: My routine', key: 'name:', value: ' My routine' })
  })

  it('has one entry for every line, and keeps every line’s text, for any input', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 300 }), (text) => {
        const lines = classifyLines(text)
        expect(lines.map((l) => l.text).join('\n')).toBe(text)
      }),
    )
  })

  it('finds the line an error points at, and selects exactly that line', () => {
    expect(errorLineOf('Unknown section “Secrets”. Allowed: Goal. (line 12)')).toBe(12)
    expect(errorLineOf('The Steps section is required.')).toBeNull()
    expect(errorLineOf(null)).toBeNull()
    const text = 'one\ntwo\nthree'
    expect(lineRange(text, 2)).toEqual({ start: 4, end: 7 })
    expect(text.slice(lineRange(text, 3).start, lineRange(text, 3).end)).toBe('three')
    expect(lineRange(text, 99)).toEqual(lineRange(text, 3))
    expect(lineRange(text, 0)).toEqual({ start: 0, end: 3 })
  })
})
