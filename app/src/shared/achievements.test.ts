import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { ITEMS, NO_PROGRESS, afterTask, earned, newlyUnlocked, parseProgress, type ItemId, type Progress } from './achievements'

const progressArb: fc.Arbitrary<Progress> = fc.record({
  tasks: fc.nat(80),
  desktopTasks: fc.nat(20),
  screenQuestions: fc.nat(10),
  mostApps: fc.nat(6),
  approved: fc.nat(20),
  declined: fc.nat(3),
  helpers: fc.nat(5),
  routinesMade: fc.nat(4),
  routineRuns: fc.nat(12),
  scheduledOn: fc.nat(3),
  habitsAccepted: fc.nat(4),
})
const taskArb = fc.record({
  outcome: fc.constantFrom('ok' as const, 'error' as const, 'cancelled' as const),
  desktop: fc.boolean(),
  screenQuestion: fc.boolean(),
  apps: fc.nat(5),
  approved: fc.nat(4),
  declined: fc.nat(2),
  routine: fc.boolean(),
})

describe('style unlock properties', () => {
  it('evaluating the same progress twice unlocks nothing new', () => {
    fc.assert(
      fc.property(progressArb, fc.subarray(ITEMS.map((i) => i.id)), (p, start) => {
        const unlocked: ItemId[] = [...start, ...newlyUnlocked(p, start)]
        expect(newlyUnlocked(p, unlocked)).toEqual([])
      }),
    )
  })

  it('more progress never loses an item, and only real items unlock', () => {
    fc.assert(
      fc.property(progressArb, fc.array(taskArb, { maxLength: 30 }), (p, tasks) => {
        let cur = p
        let have = new Set(earned(cur))
        for (const t of tasks) {
          cur = afterTask(cur, t)
          const now = new Set(earned(cur))
          for (const id of have) expect(now.has(id)).toBe(true)
          have = now
        }
        for (const id of have) expect(ITEMS.some((i) => i.id === id)).toBe(true)
      }),
    )
  })

  it('a task that didn’t finish counts toward nothing but approvals and declines', () => {
    fc.assert(
      fc.property(progressArb, taskArb, (p, t) => {
        const after = afterTask(p, { ...t, outcome: 'error' })
        expect({ ...after, approved: 0, declined: 0 }).toEqual({ ...p, approved: 0, declined: 0 })
      }),
    )
  })

  it('stored progress is read defensively', () => {
    fc.assert(
      fc.property(fc.anything(), (v) => {
        const p = parseProgress(v)
        for (const n of Object.values(p)) expect(Number.isInteger(n) && n >= 0).toBe(true)
      }),
    )
  })
})

describe('style examples', () => {
  it('a first finished task unlocks the bow tie, and nothing at zero', () => {
    expect(earned(NO_PROGRESS)).toEqual([])
    expect(earned(afterTask(NO_PROGRESS, { outcome: 'ok', desktop: false, screenQuestion: false, apps: 0, approved: 0, declined: 0 }))).toEqual(['bow-tie'])
  })
})

describe('Routine and habit unlocks', () => {
  it('each one needs the thing it names', () => {
    expect(earned({ ...NO_PROGRESS, routinesMade: 1 })).toEqual(['middle-perm'])
    expect(earned({ ...NO_PROGRESS, routineRuns: 1 })).toEqual(['laptop'])
    expect(earned({ ...NO_PROGRESS, scheduledOn: 1 })).toEqual(['suit'])
    expect(earned({ ...NO_PROGRESS, habitsAccepted: 1 })).toEqual(['sprout'])
  })
  it('only a finished Routine run counts toward Routine runs', () => {
    const t = { outcome: 'ok' as const, desktop: false, screenQuestion: false, apps: 0, approved: 0, declined: 0 }
    expect(afterTask(NO_PROGRESS, { ...t, routine: true }).routineRuns).toBe(1)
    expect(afterTask(NO_PROGRESS, t).routineRuns).toBe(0)
    expect(afterTask(NO_PROGRESS, { ...t, outcome: 'error', routine: true }).routineRuns).toBe(0)
  })
})
