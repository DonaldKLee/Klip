import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { MAX_NOTE_NAME_CHARS, formatBytes, isLeafName, isNoteFileName, noteBytes, noteLeaf, sanitizeNoteName, uniqueNoteName, type NoteFormat } from './notes'

const format = fc.constantFrom<NoteFormat>('md', 'txt')
// Hostile titles: separators, dots, NUL, unicode, whatever fast-check can think of.
const title = fc.oneof(fc.string({ unit: 'binary', maxLength: 200 }), fc.constantFrom('../../etc/passwd', '/etc/passwd', '..', '.', 'a/b\\c', '\0', 'x\0.md', '.hidden', '   ', '....', 'résumé notes', '%2e%2e%2f', 'CON.txt'))

describe('sanitizeNoteName', () => {
  it('is always one plain, visible leaf name with the chosen extension', () => {
    fc.assert(
      fc.property(title, format, (t, f) => {
        const name = sanitizeNoteName(t, f)
        expect(isLeafName(name)).toBe(true)
        expect(name.endsWith(`.${f}`)).toBe(true)
        expect(name).toMatch(/^[A-Za-z0-9][A-Za-z0-9 ._-]*$/)
        expect(name).not.toContain('..')
        expect([...name].length).toBeLessThanOrEqual(MAX_NOTE_NAME_CHARS + 4)
        expect(isNoteFileName(name)).toBe(true)
      }),
      { numRuns: 500 },
    )
  })

  it('keeps an ordinary title readable', () => {
    expect(sanitizeNoteName('Build brief: example.com', 'md')).toBe('Build brief example.com.md')
    expect(sanitizeNoteName('notes.txt', 'md')).toBe('notes.md')
    expect(sanitizeNoteName('', 'txt')).toBe('Note.txt')
  })
})

describe('uniqueNoteName', () => {
  it('never returns a name that exists', () => {
    fc.assert(
      fc.property(title, format, fc.array(fc.nat({ max: 6 }), { maxLength: 6 }), (t, f, taken) => {
        const base = sanitizeNoteName(t, f)
        const dot = base.lastIndexOf('.')
        const existing = new Set([base, ...taken.map((n) => `${base.slice(0, dot)}-${n}${base.slice(dot)}`)])
        const name = uniqueNoteName(base, existing)
        expect(existing.has(name)).toBe(false)
        expect(isNoteFileName(name)).toBe(true)
      }),
    )
  })
})

describe('noteLeaf: the path can never leave the task folder (D43)', () => {
  const dir = '/Users/x/Library/Application Support/Klip/workspace/helper-1/notes/task-9'

  it('for any name it is null or exactly one segment under the folder', () => {
    fc.assert(
      fc.property(fc.oneof(title, fc.string({ unit: 'binary', maxLength: 80 })), (name) => {
        const p = noteLeaf(dir, name)
        if (p !== null) {
          expect(p.startsWith(`${dir}/`)).toBe(true)
          const rest = p.slice(dir.length + 1)
          expect(rest).toBe(name)
          expect(rest).not.toMatch(/[/\\\0]/)
          expect(rest.split('/')).not.toContain('..')
        }
      }),
      { numRuns: 1000 },
    )
  })

  it('any sanitized title is accepted, and traversal is refused', () => {
    fc.assert(
      fc.property(title, format, (t, f) => {
        expect(noteLeaf(dir, sanitizeNoteName(t, f))).not.toBeNull()
      }),
    )
    for (const bad of ['../x.md', '..', '.', 'a/b.md', '/etc/passwd', 'a\\b.md', 'a\0.md', '']) expect(noteLeaf(dir, bad)).toBeNull()
    expect(noteLeaf('relative/dir', 'a.md')).toBeNull()
    expect(noteLeaf(`${dir}/`, 'a.md')).toBe(`${dir}/a.md`)
  })
})

describe('sizes', () => {
  it('counts UTF-8 bytes', () => {
    expect(noteBytes('abc')).toBe(3)
    expect(noteBytes('é')).toBe(2)
    expect(noteBytes('👻')).toBe(4)
  })
  it('formats for people', () => {
    expect(formatBytes(512)).toBe('512 B')
    expect(formatBytes(2150)).toBe('2.1 KB')
    expect(formatBytes(40_000)).toBe('39 KB')
  })
})
