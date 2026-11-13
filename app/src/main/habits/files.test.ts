import { describe, expect, it } from 'vitest'
import { localStamp, type HabitRecord } from '@shared/habits'
import { parseHabits } from '@shared/habits-file'
import { FakeHabitDisk } from './fake-disk'
import { FILE_META_KEY, HabitFiles, TOMBSTONES_KEY, errorLine } from './files'

const DIR = '/data/habits'
const PATH = `${DIR}/habits.md`
const NOW = new Date(2026, 10, 16, 9, 30).getTime()

class MemoryStore {
  data = new Map<string, unknown>()
  get<T>(key: string, fallback: T): T {
    return this.data.has(key) ? (structuredClone(this.data.get(key)) as T) : fallback
  }
  set(key: string, value: unknown) {
    this.data.set(key, structuredClone(value))
  }
}

/** Six Monday-morning runs in Gmail: one run habit. */
function mondays(): HabitRecord[] {
  return Array.from({ length: 6 }, (_, i) => ({ at: localStamp(new Date(2026, 9, 5 + 7 * i, 9, 4).getTime()), kind: 'routine_run' as const, routine: 'weekly-report', why: 'manual' as const, outcome: 'done' as const, where: 'site:Gmail' as const }))
}

function harness(may = { value: true }) {
  const disk = new FakeHabitDisk()
  const store = new MemoryStore()
  const files = new HabitFiles({ disk, dir: DIR, store, now: () => NOW, names: () => ({ routines: new Map([['weekly-report', 'Weekly report']]) }), mayWrite: () => may.value })
  return { disk, store, files }
}

const noticedIds = (text: string) => {
  const p = parseHabits(text)
  if (!p.ok) throw new Error(p.error)
  return p.doc.noticed.map((l) => l.id)
}

describe('habits.md (task 3.2)', () => {
  it('writes the three sections from the log, with the habit sentence', () => {
    const h = harness()
    const r = h.files.regenerate(mondays())
    expect(r.ok).toBe(true)
    const text = h.disk.read(PATH)
    expect(text).toContain('## Rules')
    expect(text).toContain('You run "Weekly report" on Monday mornings, usually in Gmail. 6 runs, last Nov 9.')
    expect(text).toContain('Weekly report: 6 runs, 6 done. Last run Nov 9 by hand, in Gmail.')
    expect(h.disk.files.get(PATH)!.mode).toBe(0o600)
    // The store keeps a hash and ids only.
    expect(JSON.stringify(h.store.get(FILE_META_KEY, null))).not.toContain('Weekly')
  })

  it('keeps Rules byte for byte through every regeneration, edited outside Klip or in its editor', () => {
    const h = harness()
    h.files.regenerate(mondays())
    const rules = '<!-- Yours. Klip obeys these and never rewrites them. -->\n-   never suggest on: Chase,Wealthfront\n\n* quiet:   weekdays before 09:00\n\n\n'
    const edited = h.disk.read(PATH).replace(/## Rules\n[\s\S]*?## What Klip noticed/, `## Rules\n${rules}## What Klip noticed`)
    h.disk.files.set(PATH, { text: edited, mode: 0o600 })
    h.files.regenerate(mondays())
    expect(h.disk.read(PATH)).toContain(`## Rules\n${rules}## What Klip noticed`)
    const saved = h.files.save(h.disk.read(PATH), [...mondays()])
    expect(saved.ok).toBe(true)
    expect(h.disk.read(PATH)).toContain(`## Rules\n${rules}## What Klip noticed`)
  })

  it('a line deleted in the editor becomes a tombstone in the store, never in the file, until Forget the forgotten', () => {
    const h = harness()
    h.files.regenerate(mondays())
    const [id] = noticedIds(h.disk.read(PATH))
    expect(id).toMatch(/^h-[0-9a-f]{4}$/)
    const without = h.disk
      .read(PATH)
      .split('\n')
      .filter((l) => !l.includes(`[${id}]`))
      .join('\n')
    const r = h.files.save(without, mondays())
    expect(r.ok).toBe(true)
    expect(h.store.get(TOMBSTONES_KEY, [])).toEqual([id])
    expect(h.disk.read(PATH)).not.toContain(id!)
    // Later writes keep it out.
    h.files.regenerate(mondays())
    expect(h.disk.read(PATH)).not.toContain(id!)
    h.files.forgetTheForgotten(mondays())
    expect(h.store.get(TOMBSTONES_KEY, ['x'])).toEqual([])
    expect(h.disk.read(PATH)).toContain(`[${id}]`)
  })

  it('a line deleted in another editor counts the same, noticed by its hash', () => {
    const h = harness()
    h.files.regenerate(mondays())
    const [id] = noticedIds(h.disk.read(PATH))
    h.disk.files.set(PATH, { text: h.disk.read(PATH).replace(new RegExp(`- \\[${id}\\][^\\n]*\\n`), ''), mode: 0o600 })
    h.files.regenerate(mondays())
    expect(h.files.tombstones().has(id!)).toBe(true)
    expect(h.disk.read(PATH)).not.toContain(id!)
  })

  it('never writes over a file that does not parse, stops offers, and names the line', () => {
    const h = harness()
    h.files.regenerate(mondays())
    const broken = h.disk.read(PATH).replace('## Rules', '## Rules\n- always suggest on: everything')
    h.disk.files.set(PATH, { text: broken, mode: 0o600 })
    const r = h.files.regenerate(mondays())
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.error).toMatch(/Unknown rule/)
      // The error names the line the bad rule is on.
      expect(r.line).toBe(broken.split('\n').findIndex((l) => l.includes('always suggest')) + 1)
    }
    expect(h.disk.read(PATH)).toBe(broken)
    expect(h.files.rules().ok).toBe(false)
    expect(h.files.error()).toMatch(/\(line \d+\)/)
    const saved = h.files.save('## nope', mondays())
    expect(saved).toEqual({ ok: false, error: expect.stringMatching(/header/), line: null })
  })

  it('Never here appends a Rules line and keeps the rest', () => {
    const h = harness()
    h.files.regenerate(mondays())
    expect(h.files.addNever('Gmail', mondays()).ok).toBe(true)
    const r = h.files.rules()
    expect(r.ok && r.rules.never).toEqual(['gmail'])
    expect(h.disk.read(PATH)).toContain('- never suggest on: Gmail\n')
  })

  it('writes nothing while habit memory is off', () => {
    const h = harness({ value: false })
    expect(h.files.regenerate(mondays()).ok).toBe(false)
    expect(h.files.save('x', mondays()).ok).toBe(false)
    expect(h.disk.under(DIR)).toEqual([])
  })

  it('wipe takes the file, the tombstones and the hash', () => {
    const h = harness()
    h.files.regenerate(mondays())
    h.store.set(TOMBSTONES_KEY, ['h-1234'])
    h.files.wipe()
    expect(h.disk.exists(PATH)).toBe(false)
    expect(h.files.tombstones().size).toBe(0)
    expect(h.store.get(FILE_META_KEY, 'x')).toBe(null)
  })

  it('reads the line from an error', () => {
    expect(errorLine('Unknown rule “x”. (line 12)')).toBe(12)
    expect(errorLine('The file is over 20 KB.')).toBe(null)
  })
})
