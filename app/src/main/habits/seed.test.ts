import { describe, expect, it } from 'vitest'
import { localStamp, summarize } from '@shared/habits'
import { SEED_PAIR, seedEvents, seedRecords, seedRoutine } from './seed'
import { DIR, habitHarness } from './test-harness'

/** Monday 2026-11-16, 09:10: the morning the demo runs. */
const DEMO = new Date(2026, 10, 16, 9, 10).getTime()

describe('KLIP_HABITS_SEED (task 5.1)', () => {
  it('is refused in a packaged build, and only takes an id', () => {
    expect(seedRoutine({ KLIP_HABITS_SEED: '1' }, true)).toBeNull()
    expect(seedRoutine({ KLIP_HABITS_SEED: '1' }, false)).toBe('weekly-report')
    expect(seedRoutine({ KLIP_HABITS_SEED: 'expense-form' }, false)).toBe('expense-form')
    expect(seedRoutine({ KLIP_HABITS_SEED: '../../etc' }, false)).toBeNull()
    expect(seedRoutine({}, false)).toBeNull()
  })

  it('loads through the same log code path, only once habit memory is on and the log is empty', () => {
    const h = habitHarness()
    h.clock.now = DEMO
    h.habits.requestSeed(() => seedRecords(DEMO, 'weekly-report'))
    expect(h.disk.under(DIR)).toEqual([])
    h.habits.setOn(true)
    const lines = h.disk.read(`${DIR}/log.jsonl`).trimEnd().split('\n')
    expect(lines).toHaveLength(seedRecords(DEMO, 'weekly-report').length)
    // Asked again with a log already there: nothing more.
    h.habits.requestSeed(() => seedRecords(DEMO, 'weekly-report'))
    expect(h.habits.log.all()).toHaveLength(lines.length)
    expect(h.disk.read(`${DIR}/habits.md`)).toContain('You run "Weekly report" on Monday mornings, usually in Gmail. 6 runs')
    // The demo's moment: Monday morning in Gmail brings the offer.
    expect(h.offerInGmail()?.key).toBe('habit-weekly-report')
  })

  it('the same habits come from simulated real events through the service (fake clock)', () => {
    const seeded = habitHarness()
    seeded.clock.now = DEMO
    seeded.habits.setOn(true)
    seeded.habits.requestSeed(() => seedRecords(DEMO, 'weekly-report'))

    const real = habitHarness()
    real.habits.setOn(true)
    const e = seedEvents(DEMO)
    const steps: Array<{ at: number; go: () => void }> = []
    e.runs.forEach((r, i) => {
      steps.push({
        at: r.start,
        go: () => {
          real.clock.now = r.start
          real.habits.onSample({ bundleId: 'com.google.Chrome', name: 'Google Chrome', site: 'Gmail' }, r.start)
          real.habits.startRun(`run${i}`, 'weekly-report', r.why)
          real.clock.now = r.end
          real.habits.endRun(`run${i}`, r.outcome)
        },
      })
    })
    for (const [a, b, c] of e.pairs) {
      steps.push({
        at: a,
        go: () => {
          for (const [t, app] of [[a, SEED_PAIR.from], [b, SEED_PAIR.to], [c, SEED_PAIR.from]] as const) {
            real.clock.now = t
            real.habits.onSample({ bundleId: app, name: app.split('.').pop()!, site: null }, t)
          }
        },
      })
    }
    for (const s of steps.sort((x, y) => x.at - y.at)) s.go()
    real.clock.now = DEMO

    expect(real.habits.log.all()).toEqual(seeded.habits.log.all())
    const now = localStamp(DEMO)
    const kinds = summarize(seeded.habits.log.all(), now).habits.map((x) => x.kind)
    expect(kinds).toEqual(['run', 'pair'])
    expect(summarize(real.habits.log.all(), now)).toEqual(summarize(seeded.habits.log.all(), now))
  })
})
