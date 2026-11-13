/**
 * The demo seed (docs/20-habit-memory.md section 8, requirement 8.1): six weeks of history for a
 * video, because real habits take weeks to form. Development builds only: `KLIP_HABITS_SEED` names
 * the Routine to seed (an action file id; `1` means `weekly-report`) and is refused in a packaged
 * build. The records go through `HabitLog.append`, the same code path as real events, so they are
 * checked by `formatRecord` and only land while habit memory is on and Pause is off.
 *
 * The history: a Routine run on Monday mornings in Gmail for the six Mondays before this week (so
 * this Monday morning in Gmail gets the offer), and Preview and Safari worked back and forth on
 * four weekday afternoons in the last three weeks. `habits/seed.test.ts` shows the same habits come
 * from the same events fed through the service one by one.
 */

import { ROUTINE_ID_RE, localStamp, type HabitRecord } from '@shared/habits'

export const SEED_ENV = 'KLIP_HABITS_SEED'
export const SEED_DEFAULT_ROUTINE = 'weekly-report'
export const SEED_PAIR = { from: 'com.apple.Preview', to: 'com.apple.Safari' } as const

/** The Routine to seed, or null: never in a packaged build, and only for an id that could be a Routine. */
export function seedRoutine(env: Readonly<Record<string, string | undefined>>, isPackaged: boolean): string | null {
  const v = env[SEED_ENV]
  if (isPackaged || !v) return null
  const id = v === '1' || v === 'true' ? SEED_DEFAULT_ROUTINE : v
  return ROUTINE_ID_RE.test(id) && id.length <= 48 ? id : null
}

/** Local midnight of the day `days` before `now`'s day. */
function dayStart(now: number, days: number): Date {
  const d = new Date(now)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - days)
}

const at = (day: Date, h: number, m: number) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m).getTime()

/** The events behind the seed, as epoch times, so the fake-clock test can replay them through the service. */
export interface SeedEvents {
  runs: Array<{ start: number; end: number; why: 'manual' | 'quick_bar'; outcome: 'done' | 'stopped' }>
  /** Front-app switches: Preview, Safari, Preview. */
  pairs: Array<[number, number, number]>
}

export function seedEvents(now: number): SeedEvents {
  const today = new Date(now)
  // Days back to this week's Monday (Monday is 1; Sunday counts as the end of the week).
  const toMonday = (today.getDay() + 6) % 7
  const runs: SeedEvents['runs'] = []
  for (let w = 6; w >= 1; w--) {
    const monday = dayStart(now, toMonday + 7 * w)
    const minute = [4, 2, 7, 1, 5, 3][w - 1]!
    const start = at(monday, 9, minute)
    runs.push({ start, end: start + (180 + w * 7) * 1000, why: w % 2 === 0 ? 'quick_bar' : 'manual', outcome: w === 4 ? 'stopped' : 'done' })
  }
  const pairs: SeedEvents['pairs'] = []
  // Four weekdays in the last three weeks, afternoons.
  let back = 1
  while (pairs.length < 4 && back < 20) {
    const day = dayStart(now, back)
    back += 3
    if (day.getDay() === 0 || day.getDay() === 6) {
      back -= 2
      continue
    }
    const a = at(day, 14, 10)
    pairs.push([a, a + 2 * 60_000, a + 5 * 60_000])
  }
  return { runs, pairs: pairs.reverse() }
}

/** The seed as log records, oldest first (the log is append-only). */
export function seedRecords(now: number, routine: string): HabitRecord[] {
  const e = seedEvents(now)
  const out: Array<{ t: number; r: HabitRecord }> = []
  for (const r of e.runs) out.push({ t: r.start, r: { at: localStamp(r.start), kind: 'routine_run', routine, why: r.why, outcome: r.outcome, where: 'site:Gmail', secs: Math.round((r.end - r.start) / 1000) } })
  for (const [a, b, c] of e.pairs) {
    out.push({ t: a, r: { at: localStamp(a), kind: 'visit', where: `app:${SEED_PAIR.from}` } })
    out.push({ t: b, r: { at: localStamp(b), kind: 'visit', where: `app:${SEED_PAIR.to}` } })
    out.push({ t: c, r: { at: localStamp(c), kind: 'visit', where: `app:${SEED_PAIR.from}` } })
  }
  return out.sort((x, y) => x.t - y.t).map((x) => x.r)
}
