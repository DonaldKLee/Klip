import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import fc from 'fast-check'
import { afterEach, describe, expect, it } from 'vitest'
import { MAX_NOTE_BYTES } from '@shared/notes'
import { notePath, writeNote } from './notes'

const dirs: string[] = []
function setup() {
  const root = mkdtempSync(join(tmpdir(), 'klip-notes-'))
  dirs.push(root)
  const work = join(root, 'workspace')
  mkdirSync(work, { recursive: true })
  // Something outside the workspace that must never change.
  const outside = join(root, 'outside')
  mkdirSync(outside)
  writeFileSync(join(outside, 'keep.txt'), 'keep')
  return { root, work, outside }
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

/** Every file under `dir`, with its content, for comparing before and after. */
function tree(dir: string): Record<string, string> {
  const out: Record<string, string> = {}
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name)
      if (e.isDirectory()) walk(p)
      else out[p] = readFileSync(p, 'utf8')
    }
  }
  walk(dir)
  return out
}

describe('writeNote (D43)', () => {
  it('writes one 0600 file into the task folder and never overwrites', () => {
    const { work } = setup()
    const a = writeNote(work, 'helper-1', 'task-1', 'Build brief', 'md', '# Hi')
    const b = writeNote(work, 'helper-1', 'task-1', 'Build brief', 'md', '# Again')
    expect(a).toEqual({ ok: true, name: 'Build brief.md', bytes: 4 })
    expect(b).toMatchObject({ ok: true, name: 'Build brief-2.md' })
    const dir = join(work, 'helper-1', 'notes', 'task-1')
    expect(readFileSync(join(dir, 'Build brief.md'), 'utf8')).toBe('# Hi')
    expect(statSync(join(dir, 'Build brief.md')).mode & 0o777).toBe(0o600)
    expect(statSync(dir).mode & 0o777).toBe(0o700)
  })

  it('whatever the title, nothing is created outside the task folder', () => {
    const { root, work, outside } = setup()
    const before = tree(outside)
    fc.assert(
      fc.property(fc.oneof(fc.string({ unit: 'binary', maxLength: 60 }), fc.constantFrom('../../outside/keep', '../../../x', '/etc/passwd', '..', 'a/../../b')), (title) => {
        const r = writeNote(work, 'helper-1', 'task-1', title, 'txt', 'text')
        expect(r.ok).toBe(true)
      }),
      { numRuns: 60 },
    )
    expect(tree(outside)).toEqual(before)
    const taskDir = join(work, 'helper-1', 'notes', 'task-1')
    // Every file anywhere under the temp root is either the fixture or inside the task folder.
    for (const p of Object.keys(tree(root))) expect(p === join(outside, 'keep.txt') || p.startsWith(`${taskDir}/`)).toBe(true)
  })

  it('refuses ids that are not plain ids, and sizes out of range', () => {
    const { work } = setup()
    for (const [h, t] of [['..', 'task'], ['h', '../x'], ['a/b', 't'], ['', 't'], ['h', 'a\0b']] as const) expect(writeNote(work, h, t, 'x', 'md', 'hi').ok).toBe(false)
    expect(writeNote(work, 'h', 't', 'x', 'md', '').ok).toBe(false)
    expect(writeNote(work, 'h', 't', 'x', 'md', 'a'.repeat(MAX_NOTE_BYTES + 1)).ok).toBe(false)
    expect(writeNote(work, 'h', 't', 'x', 'md', 'a'.repeat(MAX_NOTE_BYTES)).ok).toBe(true)
  })

  it('does not write through a symlinked task folder', () => {
    const { work, outside } = setup()
    mkdirSync(join(work, 'helper-1', 'notes'), { recursive: true })
    symlinkSync(outside, join(work, 'helper-1', 'notes', 'task-1'))
    const before = tree(outside)
    expect(writeNote(work, 'helper-1', 'task-1', 'x', 'md', 'hi').ok).toBe(false)
    expect(tree(outside)).toEqual(before)
  })

  it('does not write through a symlinked file name', () => {
    const { work, outside } = setup()
    const dir = join(work, 'helper-1', 'notes', 'task-1')
    mkdirSync(dir, { recursive: true })
    symlinkSync(join(outside, 'keep.txt'), join(dir, 'x.md'))
    const r = writeNote(work, 'helper-1', 'task-1', 'x', 'md', 'overwrite?')
    expect(r).toMatchObject({ ok: true, name: 'x-2.md' }) // the link counts as taken
    expect(readFileSync(join(outside, 'keep.txt'), 'utf8')).toBe('keep')
  })
})

describe('notePath (Open and Reveal)', () => {
  it('finds a note by ids and name, and nothing else', () => {
    const { work, outside } = setup()
    const r = writeNote(work, 'helper-1', 'task-1', 'Brief', 'md', 'hi')
    expect(r.ok).toBe(true)
    const p = notePath(work, 'helper-1', 'task-1', 'Brief.md')
    expect(p && existsSync(p) && p.endsWith('/notes/task-1/Brief.md')).toBe(true)
    for (const bad of ['../Brief.md', 'Brief.md/../../x', '/etc/passwd', 'Brief.sh', '.md', 'nope.md']) expect(notePath(work, 'helper-1', 'task-1', bad)).toBeNull()
    expect(notePath(work, '..', 'task-1', 'Brief.md')).toBeNull()
    symlinkSync(join(outside, 'keep.txt'), join(work, 'helper-1', 'notes', 'task-1', 'link.txt'))
    expect(notePath(work, 'helper-1', 'task-1', 'link.txt')).toBeNull()
  })
})
