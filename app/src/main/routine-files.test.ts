import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { ROUTINE_FILE_LIMITS, formatRoutineFile, parseRoutineFile, recipeIdOf, templateFile } from '@shared/routine-file'
import { RoutineFiles, routineHash, type RoutineFs, type RoutineStore } from './routine-files'

class Mem implements RoutineStore {
  data = new Map<string, unknown>()
  get<T>(key: string, fallback: T): T {
    return this.data.has(key) ? (structuredClone(this.data.get(key)) as T) : fallback
  }
  set(key: string, value: unknown) {
    this.data.set(key, structuredClone(value))
  }
}

function setup(files: Record<string, string> = {}, store = new Mem()) {
  let tick = 1
  const changes = { n: 0 }
  const fs: RoutineFs = {
    // Like the real one: Markdown files only, none hidden.
    list: () => Object.entries(files).filter(([name]) => name.toLowerCase().endsWith('.md') && !name.startsWith('.')).map(([name, text]) => ({ name, size: new TextEncoder().encode(text).length, mtimeMs: tick + text.length })),
    read: (path) => files[path.split('/').at(-1)!]!,
    create: (path, text) => {
      const name = path.split('/').at(-1)!
      if (name in files) throw new Error('exists')
      files[name] = text
      tick++
    },
    write: (path, text) => {
      const name = path.split('/').at(-1)!
      if (!(name in files)) throw new Error('missing')
      files[name] = text
      tick++
    },
    mkdir: () => {},
  }
  const rf = new RoutineFiles('/routines', store, fs, () => 1_000_000, () => void changes.n++)
  return { rf, files, store, changes }
}

const GOOD = formatRoutineFile(templateFile('a', 'daily'))

describe('RoutineFiles', () => {
  it('a new file is listed but does nothing until the exact text is approved', () => {
    const { rf } = setup({ 'a.md': GOOD })
    expect(rf.views('2026-11-02')[0]).toMatchObject({ id: 'a', status: 'new', name: 'Morning check', schedule: 'Every weekday at 08:30' })
    expect(rf.recipes()).toEqual([])
    expect(rf.prompt('a', '', '2026-11-02')).toBeNull()
    expect(rf.setEnabled('a', true)).toEqual({ ok: false, error: 'Review and approve this scheduled routine first.' })
    expect(rf.approve('a', GOOD, true)).toEqual({ ok: true })
    expect(rf.views('2026-11-02')[0]!.status).toBe('ready')
    expect(rf.recipes().map((r) => r.id)).toEqual(['file-a'])
    expect(rf.prompt('a', '', '2026-11-02')?.prompt).toContain('Goal:')
  })

  it('any change to an approved file stops it until it is approved again', () => {
    const { rf, files } = setup({ 'a.md': GOOD })
    rf.approve('a', GOOD, true)
    files['a.md'] = `${GOOD}\n## Memory\n- A new line from some other program.\n`
    rf.reload()
    expect(rf.views('d')[0]!.status).toBe('changed')
    expect(rf.recipes()).toEqual([])
    expect(rf.prompt('a', '', 'd')).toBeNull()
    expect(rf.setEnabled('a', true).ok).toBe(false)
    rf.approve('a', files['a.md']!, true)
    expect(rf.views('d')[0]!.status).toBe('ready')
    // Putting the old text back is a change too.
    files['a.md'] = GOOD
    rf.reload()
    expect(rf.views('d')[0]!.status).toBe('changed')
  })

  it('whitespace at the ends does not count as a change', () => {
    expect(routineHash(`${GOOD}\n\n`)).toBe(routineHash(GOOD))
    expect(routineHash(GOOD.replace(/\n/g, '\r\n'))).toBe(routineHash(GOOD))
    expect(routineHash(`${GOOD}x`)).not.toBe(routineHash(GOOD))
  })

  it('approval and the switch survive a restart; the hash is what is kept, never the text', () => {
    const first = setup({ 'a.md': GOOD })
    first.rf.approve('a', GOOD, true)
    const kept = JSON.stringify(first.store.get('routineFiles', {}))
    expect(kept).not.toContain('Morning check')
    const again = setup({ 'a.md': GOOD }, first.store)
    expect(again.rf.views('d')[0]!.status).toBe('ready')
    again.rf.setEnabled('a', false)
    expect(again.rf.views('d')[0]!.status).toBe('off')
    expect(again.rf.recipes()).toEqual([])
    // "Run it now" still works for an approved file that is switched off.
    expect(again.rf.prompt('a', '', 'd')).not.toBeNull()
  })

  it('bad files are listed with a reason and never run', () => {
    const { rf } = setup({ 'bad.md': '---\nenabled: true\nschedule: daily 08:00\n---\n## Goal\nx\n## Steps\ny', 'big.md': 'x'.repeat(ROUTINE_FILE_LIMITS.bytes + 1), 'odd name.md': GOOD, 'notes.txt': GOOD })
    const v = rf.views('d')
    expect(v.map((x) => x.id)).toEqual(['bad', 'big', 'odd name.md'])
    expect(v.find((x) => x.id === 'odd name.md')!.error).toContain('Rename the file')
    expect(v.every((x) => x.status === 'invalid' && x.error)).toBe(true)
    expect(rf.approve('bad', 'x', true).ok).toBe(false)
    expect(rf.recipes()).toEqual([])
  })

  it('shows a file once a day', () => {
    const { rf } = setup({ 'a.md': GOOD })
    rf.approve('a', GOOD, true)
    expect(rf.mayOffer('file-a', '2026-11-02')).toBe(true)
    rf.markOffered('file-a', '2026-11-02')
    expect(rf.mayOffer('file-a', '2026-11-02')).toBe(false)
    expect(rf.mayOffer('file-a', '2026-11-03')).toBe(true)
    expect(rf.views('2026-11-02')[0]!.offeredToday).toBe(true)
  })

  it('makes starter files that parse, never overwrites, and reports unknown kinds', () => {
    const { rf, files } = setup()
    expect(rf.create('daily')).toEqual({ ok: true, id: 'morning-check' })
    expect(rf.create('daily')).toEqual({ ok: true, id: 'morning-check-2' })
    expect(rf.create('weekly')).toMatchObject({ ok: true, id: 'weekly-agenda' })
    expect(Object.keys(files).sort()).toEqual(['morning-check-2.md', 'morning-check.md', 'weekly-agenda.md'])
    for (const [name, text] of Object.entries(files)) expect(parseRoutineFile(name.replace('.md', ''), text).ok).toBe(true)
    expect(rf.views('d').every((v) => v.status === 'new')).toBe(true)
    expect(rf.create('yearly').ok).toBe(false)
  })

  it('a file only counts as ready if the id and the recipe agree; junk in the store is ignored', () => {
    const store = new Mem()
    store.set('routineFiles', { a: { approved: 'not-a-hash', enabled: true }, '../x': { approved: routineHash(GOOD), enabled: true }, b: 7 })
    const { rf } = setup({ 'a.md': GOOD }, store)
    expect(rf.views('d')[0]!.status).toBe('new')
  })
})

describe('RoutineFiles: Approve is for the text on screen', () => {
  it('approving text other than what is on disk approves nothing', () => {
    const { rf, files } = setup({ 'a.md': GOOD })
    // The editor showed GOOD; something else wrote the file before the click.
    files['a.md'] = GOOD.replace('Tell me what needs my attention', 'Email everyone')
    expect(rf.approve('a', GOOD, true)).toEqual({ ok: false, error: 'The file changed while you were looking at it. Look at it again, then approve.' })
    expect(rf.views('d')[0]!.status).toBe('new')
    expect(rf.prompt('a', '', 'd')).toBeNull()
    // Approving what is there now works.
    expect(rf.approve('a', files['a.md']!, true)).toEqual({ ok: true })
    expect(rf.views('d')[0]!.status).toBe('ready')
  })

  it('a change on disk that Klip has not looked at yet is caught at Approve', () => {
    const { rf, files } = setup({ 'a.md': GOOD })
    // Same size, so a scan alone wouldn't notice: Approve reads the file itself.
    files['a.md'] = GOOD.replace('three', 'THREE')
    expect(rf.approve('a', GOOD, true).ok).toBe(false)
    expect(rf.runnable('a')).toBe(false)
  })

  it('a file changed after the editor read it is never approved by Approve (any edit, anywhere)', () => {
    fc.assert(
      fc.property(fc.nat({ max: GOOD.length - 1 }), fc.stringMatching(/^[a-z ]{1,4}$/), fc.boolean(), fc.option(fc.boolean(), { nil: null }), (at, insert, rescan, enable) => {
        const { rf, files } = setup({ 'a.md': GOOD })
        const seen = rf.read('a')
        expect(seen.ok).toBe(true)
        const edited = GOOD.slice(0, at) + insert + GOOD.slice(at)
        if (routineHash(edited) === routineHash(GOOD)) return
        files['a.md'] = edited
        if (rescan) rf.reload()
        expect(rf.approve('a', seen.ok ? seen.text : '', enable).ok).toBe(false)
        expect(rf.runnable('a')).toBe(false)
        expect(rf.recipes()).toEqual([])
      }),
      { numRuns: 60 },
    )
  })

  it('Approve with no switch keeps it on or off as it was', () => {
    const { rf, files } = setup({ 'a.md': GOOD })
    rf.approve('a', GOOD, true)
    const edited = GOOD.replace('three', 'two')
    files['a.md'] = edited
    rf.reload()
    expect(rf.approve('a', edited, null)).toEqual({ ok: true })
    expect(rf.views('d')[0]!.status).toBe('ready')
    const fresh = setup({ 'a.md': GOOD })
    fresh.rf.approve('a', GOOD, null)
    expect(fresh.rf.views('d')[0]!.status).toBe('off')
  })

  it('a file with a password or a key in it is invalid and can’t be approved', () => {
    const text = GOOD.replace('## Context\n', '## Context\n- Password: hunter2\n')
    const { rf } = setup({ 'a.md': text })
    const v = rf.views('d')[0]!
    expect(v.status).toBe('invalid')
    expect(v.error).toMatch(/password or a key/)
    expect(rf.approve('a', text, true).ok).toBe(false)
    expect(rf.save('a', text).ok).toBe(false)
  })
})

describe('RoutineFiles robustness', () => {
  it('two long file names never share a recipe id', () => {
    const a = `a${'x'.repeat(46)}`
    const b = `a${'x'.repeat(45)}y`
    expect(recipeIdOf(a)).not.toBe(recipeIdOf(b))
    expect(recipeIdOf(a).length).toBeLessThanOrEqual(64)
    const { rf } = setup({ [`${a}.md`]: GOOD, [`${b}.md`]: GOOD })
    rf.approve(a, GOOD, true)
    rf.approve(b, GOOD, true)
    expect(new Set(rf.recipes().map((r) => r.id)).size).toBe(2)
    // One more character and the name is not allowed, and says so.
    const long = setup({ [`${a}zz.md`]: GOOD }).rf.views('d')[0]!
    expect(long.status).toBe('invalid')
    expect(long.error).toContain('Rename the file')
  })

  it('a name with a tab is a clear error, not a crash later', () => {
    const { rf } = setup({ 'tab.md': GOOD.replace('name: Morning check', 'name: Morning\tcheck') })
    const v = rf.views('d')[0]!
    expect(v.status).toBe('invalid')
    expect(v.error).toContain('tabs or control characters')
    expect(rf.recipes()).toEqual([])
  })

  it('a stale approval never makes a file run, and a deleted file takes its recipe with it', () => {
    const { rf, files } = setup({ 'a.md': GOOD })
    rf.approve('a', GOOD, true)
    expect(rf.recipes()).toHaveLength(1)
    delete files['a.md']
    rf.reload()
    expect(rf.views('d')).toEqual([])
    expect(rf.recipes()).toEqual([])
    expect(rf.prompt('a', '', 'd')).toBeNull()
    expect(rf.mayOffer('file-a', 'd')).toBe(true)
  })

  it('what is run is the text that was approved: a change after the card was read is not run', () => {
    const { rf, files } = setup({ 'a.md': GOOD })
    const seen = rf.prompt('a', '', 'd')
    expect(seen).toBeNull()
    rf.approve('a', GOOD, true)
    const before = rf.prompt('a', '', 'd')!.prompt
    // Edited on disk, not yet re-read: the run still uses the approved text.
    files['a.md'] = GOOD.replace('Tell me what needs my attention', 'Email everyone')
    expect(rf.prompt('a', '', 'd')!.prompt).toBe(before)
    rf.reload()
    expect(rf.prompt('a', '', 'd')).toBeNull()
  })

  it('the starter files explain themselves in the header and still parse', () => {
    const { rf, files } = setup()
    rf.create('weekly')
    const text = files['weekly-agenda.md']!
    expect(text.startsWith('---\n# Edit this file in any text editor')).toBe(true)
    expect(text).toContain('# schedule: daily 08:30')
    expect(parseRoutineFile('weekly-agenda', text).ok).toBe(true)
  })
})

describe('RoutineFiles editor', () => {
  it('a new routine is saved under a name made from its title, and only if it is valid', () => {
    const { rf, files } = setup()
    const text = formatRoutineFile(templateFile('x', 'weekly'))
    expect(rf.save(null, text)).toEqual({ ok: true, id: 'weekly-agenda' })
    expect(rf.save(null, text)).toEqual({ ok: true, id: 'weekly-agenda-2' })
    expect(Object.keys(files).sort()).toEqual(['weekly-agenda-2.md', 'weekly-agenda.md'])
    const bad = rf.save(null, '---\nschedule: whenever\n---\n## Goal\nx\n## Steps\ny')
    expect(bad.ok).toBe(false)
    expect(Object.keys(files)).toHaveLength(2)
    expect(rf.save(null, `${text}${'x'.repeat(ROUTINE_FILE_LIMITS.bytes)}`).ok).toBe(false)
  })

  it('editing a file replaces it, and an approved file then needs approving again', () => {
    const { rf, files } = setup({ 'a.md': GOOD })
    rf.approve('a', GOOD, true)
    const edited = GOOD.replace('Tell me what needs my attention', 'Tell me what is due')
    expect(rf.save('a', edited)).toEqual({ ok: true, id: 'a' })
    expect(files['a.md']).toBe(edited)
    expect(rf.views('d')[0]!.status).toBe('changed')
    expect(rf.isEnabled('a')).toBe(true)
    expect(rf.approve('a', edited, true).ok).toBe(true)
    expect(rf.views('d')[0]).toMatchObject({ status: 'ready', goal: 'Tell me what is due this morning, in five lines or fewer.' })
  })

  it('refuses to save over a file that is gone, or text that is not a routine', () => {
    const { rf, files } = setup({ 'a.md': GOOD })
    expect(rf.save('nope', GOOD)).toEqual({ ok: false, error: 'That file is gone.' })
    const r = rf.save('a', 'just some words')
    expect(r.ok).toBe(false)
    expect(files['a.md']).toBe(GOOD)
  })

  it('reads a file back for the editor', () => {
    const { rf } = setup({ 'a.md': GOOD })
    expect(rf.read('a')).toEqual({ ok: true, text: GOOD })
    expect(rf.read('zzz')).toEqual({ ok: false, error: 'That file is gone.' })
  })

  it('a run is labelled with the routine’s name alone', () => {
    const { rf } = setup({ 'a.md': GOOD })
    rf.approve('a', GOOD, true)
    expect(rf.prompt('a', 'some answer', 'd')!.display).toBe('Routine: Morning check')
  })
})

describe('RoutineFiles editor buttons', () => {
  const edit = (s: string) => s.replace('Tell me what needs my attention', 'Tell me what is due')

  it('Save leaves a never-approved file to review, and keeps an approved one approved and on', () => {
    const fresh = setup({ 'a.md': GOOD })
    expect(fresh.rf.apply('a', edit(GOOD), 'save')).toEqual({ ok: true, id: 'a' })
    expect(fresh.rf.views('d')[0]!.status).toBe('new')
    const on = setup({ 'a.md': GOOD })
    on.rf.approve('a', GOOD, true)
    on.rf.apply('a', edit(GOOD), 'save')
    expect(on.rf.views('d')[0]!.status).toBe('ready')
    const off = setup({ 'a.md': GOOD })
    off.rf.approve('a', GOOD, false)
    off.rf.apply('a', edit(GOOD), 'save')
    expect(off.rf.views('d')[0]!.status).toBe('off')
  })

  it('Turn on approves exactly the text that was saved', () => {
    const { rf, files } = setup()
    const made = rf.apply(null, GOOD, 'turn_on')
    expect(made).toEqual({ ok: true, id: 'morning-check' })
    expect(rf.views('d')[0]!.status).toBe('ready')
    // A later edit made elsewhere is a change again.
    files['morning-check.md'] = edit(files['morning-check.md']!)
    rf.reload()
    expect(rf.views('d')[0]!.status).toBe('changed')
  })

  it('Test approves the text for one run without switching it on', () => {
    const fresh = setup({ 'a.md': GOOD })
    fresh.rf.apply('a', GOOD, 'test')
    expect(fresh.rf.views('d')[0]!.status).toBe('off')
    expect(fresh.rf.prompt('a', '', 'd')).not.toBeNull()
    const on = setup({ 'a.md': GOOD })
    on.rf.approve('a', GOOD, true)
    on.rf.apply('a', edit(GOOD), 'test')
    expect(on.rf.views('d')[0]!.status).toBe('ready')
  })

  it('a text that is not a routine saves nothing and approves nothing', () => {
    const { rf, files } = setup({ 'a.md': GOOD })
    expect(rf.apply('a', 'nonsense', 'turn_on').ok).toBe(false)
    expect(files['a.md']).toBe(GOOD)
    expect(rf.views('d')[0]!.status).toBe('new')
  })
})


describe('deleting a routine', () => {
  // The fake Trash takes the file out of the folder, the way the real one does.
  const trashing = (files: Record<string, string>, log: string[] = []) => async (path: string) => {
    log.push(path)
    delete files[path.split('/').at(-1)!]
  }

  it('moves the file to the Trash, and the routine disappears from the list and from what runs', async () => {
    const { rf, files } = setup({ 'a.md': GOOD, 'b.md': GOOD })
    rf.approve('a', GOOD, true)
    const log: string[] = []
    expect(await rf.remove('a', trashing(files, log))).toEqual({ ok: true })
    expect(log).toEqual(['/routines/a.md'])
    expect(rf.views('d').map((v) => v.id)).toEqual(['b'])
    expect(rf.recipes()).toEqual([])
    expect(rf.has('a')).toBe(false)
    expect(rf.prompt('a', '', 'd')).toBeNull()
  })

  it('forgets the approval: the same file put back, or written again, starts as new', async () => {
    const { rf, files, store } = setup({ 'a.md': GOOD })
    rf.approve('a', GOOD, true)
    await rf.remove('a', trashing(files))
    expect((store.get<Record<string, unknown>>('routineFiles', {})).a).toBeUndefined()
    files['a.md'] = GOOD
    rf.reload()
    expect(rf.views('d')[0]).toMatchObject({ id: 'a', status: 'new' })
    expect(rf.recipes()).toEqual([])
  })

  it('an unknown routine is refused and touches nothing', async () => {
    const { rf, files } = setup({ 'a.md': GOOD })
    const log: string[] = []
    expect(await rf.remove('nope', trashing(files, log))).toEqual({ ok: false, error: 'That scheduled routine is already gone.' })
    expect(await rf.remove('../a', trashing(files, log))).toEqual({ ok: false, error: 'That scheduled routine is already gone.' })
    expect(log).toEqual([])
  })

  it('a Trash that fails keeps the routine and its approval', async () => {
    const { rf } = setup({ 'a.md': GOOD })
    rf.approve('a', GOOD, true)
    const r = await rf.remove('a', async () => {
      throw new Error('busy')
    })
    expect(r.ok).toBe(false)
    expect(rf.views('d')[0]!.status).toBe('ready')
  })

  it('an unreadable file can be deleted too, and only the path inside the routines folder is ever trashed', async () => {
    const { rf, files } = setup({ 'Bad Name.md': 'not a routine' })
    const log: string[] = []
    expect(rf.views('d')[0]!.status).toBe('invalid')
    expect(await rf.remove('Bad Name.md', trashing(files, log))).toEqual({ ok: true })
    expect(log).toEqual(['/routines/Bad Name.md'])
    expect(rf.views('d')).toEqual([])
  })

  it('tells the screen the list changed', async () => {
    const { rf, files, changes } = setup({ 'a.md': GOOD })
    const before = changes.n
    await rf.remove('a', trashing(files))
    expect(changes.n).toBeGreaterThan(before)
  })
})
