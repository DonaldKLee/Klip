import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { actionStarterText, formatActionFile } from '@shared/action-file'
import { sampleAction } from '@shared/__fixtures__/action-samples'
import { parseRoutineFile } from '@shared/routine-file'
import { scheduledCopy } from '@shared/schedule-it'
import { argsFit } from '@shared/ipc-schema'
import { ActionFiles } from './action-files'
import { RoutineFiles, type RoutineFs, type RoutineStore } from './routine-files'
import { scheduleAction } from './schedule-it'

// Schedule it (D68): a Routine (action file) is copied into Scheduled (routine files). The copy
// goes through the routine-file parser and starts unapproved; the Routine stays where it was.

class Mem implements RoutineStore {
  data = new Map<string, unknown>()
  get<T>(key: string, fallback: T): T {
    return this.data.has(key) ? (structuredClone(this.data.get(key)) as T) : fallback
  }
  set(key: string, value: unknown) {
    this.data.set(key, structuredClone(value))
  }
}

/** Two folders on one fake disk, keyed by full path. Each write bumps the time, like a real disk. */
function setup(actions: Record<string, string>, routines: Record<string, string> = {}, store = new Mem()) {
  const files = new Map<string, string>()
  const times = new Map<string, number>()
  let tick = 1
  for (const [n, t] of Object.entries(actions)) files.set(`/actions/${n}`, t), times.set(`/actions/${n}`, ++tick)
  for (const [n, t] of Object.entries(routines)) files.set(`/routines/${n}`, t), times.set(`/routines/${n}`, ++tick)
  const fs: RoutineFs = {
    list: (dir) =>
      [...files.entries()]
        .filter(([p]) => p.startsWith(`${dir}/`) && p.endsWith('.md'))
        .map(([p, text]) => ({ name: p.slice(dir.length + 1), size: new TextEncoder().encode(text).length, mtimeMs: times.get(p)! })),
    read: (p) => {
      if (!files.has(p)) throw new Error('missing')
      return files.get(p)!
    },
    create: (p, text) => {
      if (files.has(p)) throw new Error('exists')
      files.set(p, text)
      times.set(p, ++tick)
    },
    write: (p, text) => {
      if (!files.has(p)) throw new Error('missing')
      files.set(p, text)
      times.set(p, ++tick)
    },
    mkdir: () => {},
  }
  const af = new ActionFiles('/actions', store, fs, () => {})
  const rf = new RoutineFiles('/routines', store, fs, () => 1_000_000, () => {})
  return { af, rf, files, store }
}

const JOB = formatActionFile(sampleAction('apply', 'job'))

describe('Schedule it', () => {
  it('copies the Routine into Scheduled with the schedule, unapproved, and leaves the Routine in place', () => {
    const { af, rf, files } = setup({ 'apply.md': JOB })
    af.approve('apply', JOB)
    const r = scheduleAction({ actions: af, routines: rf }, 'apply', 'weekdays 09:00')
    expect(r).toEqual({ ok: true, id: 'apply-to-this-job' })
    expect(files.get('/actions/apply.md')).toBe(JOB)
    const v = rf.views('2026-11-16').find((x) => x.id === 'apply-to-this-job')!
    expect(v).toMatchObject({ status: 'new', name: 'Apply to this job', schedule: 'Every weekday at 09:00', desktop: 'act' })
    // Never runnable and never offered until the user approves it.
    expect(rf.recipes()).toEqual([])
    expect(rf.prompt('apply-to-this-job', '', '2026-11-16')).toBeNull()
    expect(af.views().find((x) => x.id === 'apply')!.status).toBe('ready')
  })

  it('never brings back an old approval for a file of the same name', () => {
    const store = new Mem()
    const first = setup({ 'apply.md': JOB }, {}, store)
    const made = scheduleAction({ actions: first.af, routines: first.rf }, 'apply', 'on-wake')
    expect(made.ok).toBe(true)
    const text = first.files.get('/routines/apply-to-this-job.md')!
    expect(first.rf.approve('apply-to-this-job', text, true)).toEqual({ ok: true })
    // The file is deleted in Finder; its approval is still in the store. The same copy again starts as new.
    const again = setup({ 'apply.md': JOB }, {}, store)
    expect(scheduleAction({ actions: again.af, routines: again.rf }, 'apply', 'on-wake')).toEqual({ ok: true, id: 'apply-to-this-job' })
    expect(again.files.get('/routines/apply-to-this-job.md')).toBe(text)
    expect(again.rf.views('2026-11-16')[0]!.status).toBe('new')
    expect(again.rf.recipes()).toEqual([])
  })

  it('a second copy gets its own name and never overwrites the first', () => {
    const { af, rf, files } = setup({ 'apply.md': JOB })
    scheduleAction({ actions: af, routines: rf }, 'apply', 'daily 08:00')
    expect(scheduleAction({ actions: af, routines: rf }, 'apply', 'weekly fri 17:00')).toEqual({ ok: true, id: 'apply-to-this-job-2' })
    expect(files.get('/routines/apply-to-this-job.md')).toContain('schedule: daily 08:00')
    expect(files.get('/routines/apply-to-this-job-2.md')).toContain('schedule: weekly fri 17:00')
  })

  it('refuses a bad schedule, a missing or broken Routine, and wrong types, writing nothing', () => {
    const { af, rf, files } = setup({ 'apply.md': JOB, 'broken.md': '---\nname: x\n---\n' })
    const before = [...files.keys()]
    for (const [id, s] of [
      ['apply', 'sometimes'],
      ['apply', 'daily 25:00'],
      ['apply', 'weekly someday 09:00'],
      ['gone', 'daily 09:00'],
      ['broken', 'daily 09:00'],
      [5, 'daily 09:00'],
      ['apply', null],
      ['apply', 'daily 09:00'.padEnd(40, ' ')],
    ] as const) expect(scheduleAction({ actions: af, routines: rf }, id, s).ok, `${String(id)} ${String(s)}`).toBe(false)
    expect([...files.keys()]).toEqual(before)
  })

  it('the IPC call takes an id and a schedule, nothing else', () => {
    expect(argsFit('scheduleActionFile', ['apply', 'weekdays 09:00'])).toBe(true)
    expect(argsFit('scheduleActionFile', ['apply'])).toBe(false)
    expect(argsFit('scheduleActionFile', ['apply', 9])).toBe(false)
    expect(argsFit('scheduleActionFile', ['apply', 'on-wake', true])).toBe(false)
  })
})

describe('the scheduled copy (pure)', () => {
  const SCHEDULES = fc.oneof(
    fc.constant('on-wake'),
    fc.tuple(fc.constantFrom('daily', 'weekdays'), fc.integer({ min: 0, max: 23 }), fc.integer({ min: 0, max: 59 })).map(([k, h, m]) => `${k} ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`),
    fc.tuple(fc.constantFrom('mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'), fc.integer({ min: 0, max: 23 })).map(([d, h]) => `weekly ${d} ${String(h).padStart(2, '0')}:00`),
  )
  const SOURCES = fc.oneof(
    fc.constantFrom('job', 'meeting', 'outreach').map((k) => formatActionFile(sampleAction('a', k as 'job' | 'meeting' | 'outreach'))),
    fc.constantFrom('task', 'form', 'message').map((k) => actionStarterText('a', k as 'task' | 'form' | 'message')),
  )

  it('is always a valid routine file with the same name, desktop, sections and the chosen schedule', () => {
    fc.assert(
      fc.property(SOURCES, SCHEDULES, (source, schedule) => {
        const c = scheduledCopy('a', source, schedule)
        expect(c.ok).toBe(true)
        if (!c.ok) return
        const back = parseRoutineFile('a', c.text)
        expect(back.ok).toBe(true)
        if (!back.ok) return
        expect(c.text).toContain(`schedule: ${schedule}`)
        // Nothing that could loosen a file is ever added.
        expect(c.text).not.toMatch(/^(enabled|auto|approval|mode|allow):/m)
      }),
    )
  })
})
