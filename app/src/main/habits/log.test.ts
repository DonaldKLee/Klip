import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { HABIT_CONSTANTS, localStamp, type HabitRecord } from '@shared/habits'
import { realHabitDisk } from './disk'
import { FakeHabitDisk } from './fake-disk'
import { HabitLog } from './log'

const DIR = '/data/habits'
const T0 = new Date(2026, 10, 16, 9, 4).getTime()
const LABELS = ['Gmail']

function harness(o: { may?: { value: boolean }; disk?: FakeHabitDisk; now?: { value: number } } = {}) {
  const disk = o.disk ?? new FakeHabitDisk()
  const may = o.may ?? { value: true }
  const now = o.now ?? { value: T0 }
  const log = new HabitLog({ disk, dir: DIR, now: () => now.value, labels: () => LABELS, mayWrite: () => may.value })
  return { disk, may, now, log }
}

const run = (at: number, extra: Partial<Extract<HabitRecord, { kind: 'routine_run' }>> = {}): HabitRecord => ({ at: localStamp(at), kind: 'routine_run', routine: 'weekly-report', why: 'manual', outcome: 'done', ...extra })

describe('habit log (task 3.1)', () => {
  it('appends one checked line, in a 0700 folder and a 0600 file', () => {
    const h = harness()
    expect(h.disk.exists(DIR)).toBe(false)
    expect(h.log.append(run(T0, { where: 'site:Gmail', secs: 210 }))).toBe(true)
    expect(h.disk.dirs.get(DIR)).toBe(0o700)
    expect(h.disk.files.get(`${DIR}/log.jsonl`)).toEqual({ text: '{"at":"2026-11-16T09:04","kind":"routine_run","routine":"weekly-report","why":"manual","where":"site:Gmail","outcome":"done","secs":210}\n', mode: 0o600 })
    expect(h.log.all()).toHaveLength(1)
  })

  it('writes nothing, and makes no folder, when writing is not allowed (off or paused)', () => {
    const h = harness({ may: { value: false } })
    expect(h.log.append(run(T0))).toBe(false)
    expect(h.disk.under(DIR)).toEqual([])
    expect(h.log.all()).toEqual([])
  })

  it('refuses a record with any field or value outside spec 3.1', () => {
    const h = harness()
    const bad: unknown[] = [
      { ...run(T0), title: 'Inbox' },
      { ...run(T0), where: 'site:https://mail.google.com' },
      { ...run(T0), where: 'site:Chase' },
      { ...run(T0), routine: '../../etc/passwd' },
      { at: '2026-11-16 09:04', kind: 'visit', where: 'app:com.apple.Safari' },
    ]
    for (const r of bad) expect(h.log.append(r as HabitRecord)).toBe(false)
    expect(h.disk.under(DIR)).toEqual([])
  })

  it('reads a damaged file without throwing: bad lines are counted, then dropped by an atomic rewrite', () => {
    const disk = new FakeHabitDisk()
    disk.mkdir(DIR)
    disk.files.set(`${DIR}/log.jsonl`, { text: `not json\n{"at":"2026-11-16T09:04","kind":"visit","where":"app:com.apple.Safari"}\n{"at":"2026-11-16T09:05","kind":"visit","where":"app:com.apple.Safari","title":"x"}\n${'x'.repeat(600)}\n`, mode: 0o600 })
    const h = harness({ disk })
    expect(h.log.all()).toHaveLength(1)
    expect(disk.atomicWrites).toBe(1)
    expect(disk.read(`${DIR}/log.jsonl`)).toBe('{"at":"2026-11-16T09:04","kind":"visit","where":"app:com.apple.Safari"}\n')
    expect(h.log.bad()).toBe(0)
  })

  it('keeps the bad-line count while writing is not allowed (nothing rewritten)', () => {
    const disk = new FakeHabitDisk()
    disk.mkdir(DIR)
    disk.files.set(`${DIR}/log.jsonl`, { text: 'oops\n', mode: 0o600 })
    const h = harness({ disk, may: { value: false } })
    expect(h.log.bad()).toBe(1)
    expect(disk.atomicWrites).toBe(0)
  })

  it('keeps 90 days on load and once a day after (HM-11)', () => {
    const disk = new FakeHabitDisk()
    disk.mkdir(DIR)
    disk.files.set(`${DIR}/log.jsonl`, { text: `${JSON.stringify(run(new Date(2026, 7, 1, 9, 0).getTime()))}\n${JSON.stringify(run(T0))}\n`, mode: 0o600 })
    const now = { value: T0 }
    const h = harness({ disk, now })
    expect(h.log.all()).toHaveLength(1)
    const old = new Date(2026, 10, 16 - 89, 9, 0).getTime()
    h.log.append(run(old))
    expect(h.log.all()).toHaveLength(2)
    h.log.pruneIfDue()
    expect(h.log.all()).toHaveLength(2)
    now.value = new Date(2026, 10, 18, 9, 0).getTime()
    h.log.pruneIfDue()
    expect(h.log.all().map((r) => r.at)).toEqual([localStamp(T0)])
  })

  it('keeps the newest 5,000 lines, oldest first out', () => {
    const disk = new FakeHabitDisk()
    disk.mkdir(DIR)
    const lines = Array.from({ length: HABIT_CONSTANTS.maxLines + 20 }, (_, i) => JSON.stringify({ at: localStamp(T0 - (6000 - i) * 60_000), kind: 'visit', where: 'app:com.apple.Safari' }))
    disk.files.set(`${DIR}/log.jsonl`, { text: `${lines.join('\n')}\n`, mode: 0o600 })
    const h = harness({ disk })
    expect(h.log.all()).toHaveLength(HABIT_CONSTANTS.maxLines)
    expect(h.log.all()[0]!.at).toBe(JSON.parse(lines[20]!).at)
    expect(disk.read(`${DIR}/log.jsonl`).trimEnd().split('\n')).toHaveLength(HABIT_CONSTANTS.maxLines)
  })

  it('survives a failed write: the record is not counted as logged', () => {
    const h = harness()
    h.disk.failNext = true
    expect(h.log.append(run(T0))).toBe(false)
    expect(h.log.all()).toEqual([])
  })

  it('wipe deletes the file and the records', () => {
    const h = harness()
    h.log.append(run(T0))
    h.log.wipe()
    expect(h.log.all()).toEqual([])
    expect(h.disk.exists(`${DIR}/log.jsonl`)).toBe(false)
  })
})

describe('habit log on a real disk', () => {
  let dir: string | null = null
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true })
    dir = null
  })

  it('creates the folder 0700 and the log 0600, and rewrites atomically', () => {
    dir = mkdtempSync(join(tmpdir(), 'klip-habits-'))
    const habits = join(dir, 'habits')
    const log = new HabitLog({ disk: realHabitDisk, dir: habits, now: () => T0, labels: () => LABELS, mayWrite: () => true })
    expect(log.append(run(T0))).toBe(true)
    expect(statSync(habits).mode & 0o777).toBe(0o700)
    expect(statSync(join(habits, 'log.jsonl')).mode & 0o777).toBe(0o600)
    realHabitDisk.writeAtomic(join(habits, 'log.jsonl'), 'x\n')
    expect(statSync(join(habits, 'log.jsonl')).mode & 0o777).toBe(0o600)
    expect(readFileSync(join(habits, 'log.jsonl'), 'utf8')).toBe('x\n')
    realHabitDisk.removeDir(habits)
    expect(() => statSync(habits)).toThrow()
  })
})
