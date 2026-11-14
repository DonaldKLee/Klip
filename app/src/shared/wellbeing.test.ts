import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { BREAK, EMPTY_WELLBEING, RETURN, breakMinutes, markBreakOffered, mostlyWork, returnShown, returnedNow, snoozeBreak, stepWellbeing, tookBreak, type WellbeingSample, type WellbeingState } from './wellbeing'

const CODE = { bundleId: 'com.microsoft.VSCode', name: 'Code' }
const T0 = 1_800_000_000_000

/** Samples every `stepS` seconds for `minutes`, with input `idleS` seconds ago. */
function feed(state: WellbeingState, from: number, minutes: number, o: Partial<WellbeingSample> = {}, stepS = 2): { state: WellbeingState; at: number } {
  let s = state
  let at = from
  for (let i = 0; i < (minutes * 60) / stepS; i++) {
    at += stepS * 1000
    s = stepWellbeing(s, { at, idleS: 3, locked: false, app: CODE, work: true, ...o })
  }
  return { state: s, at }
}

/** Away: samples every 15 s with idle time growing from the last input. */
function away(state: WellbeingState, from: number, minutes: number): { state: WellbeingState; at: number } {
  let s = state
  let at = from
  const lastInput = from - 3000
  for (let i = 0; i < (minutes * 60) / 15; i++) {
    at += 15_000
    s = stepWellbeing(s, { at, idleS: (at - lastInput) / 1000, locked: false, app: CODE, work: true })
  }
  return { state: s, at }
}

/** One sample of an arbitrary kind: active, short idle, long idle, locked, any app. */
const sampleArb = fc.record({
  dt: fc.integer({ min: 1, max: 900 }),
  idleS: fc.oneof(fc.integer({ min: 0, max: 30 }), fc.integer({ min: 0, max: 2400 })),
  locked: fc.integer({ min: 0, max: 9 }).map((n) => n === 0),
  work: fc.boolean(),
  app: fc.constantFrom(CODE, { bundleId: 'com.apple.Safari', name: 'Safari' }, null),
})

function run(steps: { dt: number; idleS: number; locked: boolean; work: boolean; app: WellbeingSample['app'] }[]) {
  let s = EMPTY_WELLBEING
  let at = T0
  const out: { at: number; idleS: number; locked: boolean; state: WellbeingState; prev: WellbeingState }[] = []
  for (const x of steps) {
    at += x.dt * 1000
    const prev = s
    s = stepWellbeing(s, { at, idleS: x.idleS, locked: x.locked, app: x.app, work: x.work })
    out.push({ at, idleS: x.idleS, locked: x.locked, state: s, prev })
  }
  return out
}

describe('break due', () => {
  it('counts continuous use: a pause under 5 minutes resets nothing, a 5-minute break or a lock starts again', () => {
    let { state, at } = feed(EMPTY_WELLBEING, T0, 30)
    expect(breakMinutes(state, at)).toBe(30)
    // Four minutes with no input: still the same stretch.
    ;({ state, at } = away(state, at, 4))
    ;({ state, at } = feed(state, at, 20))
    expect(breakMinutes(state, at)).toBeGreaterThanOrEqual(BREAK.dueMin)
    // Six minutes away: a break.
    ;({ state, at } = away(state, at, 6))
    expect(breakMinutes(state, at)).toBeNull()
    ;({ state, at } = feed(state, at, 1))
    expect(breakMinutes(state, at)).toBeLessThanOrEqual(1)
    // A lock is a break too.
    ;({ state, at } = feed(state, at, 40))
    state = stepWellbeing(state, { at: at + 2000, idleS: 0, locked: true, app: CODE, work: true })
    expect(state).toEqual(EMPTY_WELLBEING)
  })

  it('never counts across a break of 5 minutes or more, or a lock (property)', () => {
    fc.assert(
      fc.property(fc.array(sampleArb, { minLength: 1, maxLength: 120 }), (steps) => {
        for (const o of run(steps)) {
          const m = breakMinutes(o.state, o.at)
          if (o.locked || o.idleS >= BREAK.restS) expect(m).toBeNull()
          if (m !== null) {
            expect(m).toBeGreaterThanOrEqual(0)
            // The stretch began no earlier than the last input before a 5-minute gap.
            expect(o.state.stretchSince).not.toBeNull()
            expect(o.state.stretchSince!).toBeLessThanOrEqual(o.at)
          }
        }
      }),
    )
  })

  it('once a routine has offered in this stretch, it stays offered until a break, Done or a snooze', () => {
    let { state, at } = feed(EMPTY_WELLBEING, T0, 51)
    state = markBreakOffered(state, 'builtin-break')
    ;({ state, at } = feed(state, at, 30))
    expect(state.offered).toEqual(['builtin-break'])
    const snoozed = snoozeBreak(state, 'builtin-break', at)
    expect(snoozed.offered).toEqual([])
    expect(breakMinutes(snoozed, at + 9 * 60_000)).toBeNull()
    expect(breakMinutes(snoozed, at + BREAK.snoozeMin * 60_000)).toBeGreaterThan(BREAK.dueMin)
    const done = tookBreak(state, at)
    expect(done.offered).toEqual([])
    expect(breakMinutes(done, at + 60_000)).toBe(1)
    ;({ state, at } = away(state, at, 6))
    expect(state.offered).toEqual([])
  })

  it('a snooze is clamped to 1 to 120 minutes', () => {
    fc.assert(
      fc.property(fc.double({ noNaN: false }), (m) => {
        const s = snoozeBreak(EMPTY_WELLBEING, 'x', T0, m)
        expect(s.snoozeUntil! - T0).toBeGreaterThanOrEqual(60_000)
        expect(s.snoozeUntil! - T0).toBeLessThanOrEqual(120 * 60_000)
      }),
    )
  })
})

describe('welcome back', () => {
  it('after 5 to 30 minutes away from mostly work, the first input carries the app that was in front', () => {
    let { state, at } = feed(EMPTY_WELLBEING, T0, 12)
    ;({ state, at } = away(state, at, 10))
    expect(returnedNow(state, at)).toBeNull()
    at += 2000
    state = stepWellbeing(state, { at, idleS: 1, locked: false, app: { bundleId: 'com.apple.finder', name: 'Finder' }, work: false })
    expect(returnedNow(state, at)).toMatchObject({ bundleId: CODE.bundleId, name: 'Code', awayMin: 10 })
    // It stays offerable for a short window, then its moment has passed.
    expect(returnedNow(state, at + RETURN.windowMs)).not.toBeNull()
    expect(returnedNow(state, at + RETURN.windowMs + 1)).toBeNull()
    expect(returnedNow(returnShown(state), at)).toBeNull()
  })

  it('nothing for a short pause, a long absence, a lock, or time spent off work', () => {
    const back = (s: WellbeingState, at: number) => returnedNow(stepWellbeing(s, { at: at + 2000, idleS: 1, locked: false, app: CODE, work: true }), at + 2000)
    const worked = feed(EMPTY_WELLBEING, T0, 12)
    const short = away(worked.state, worked.at, 4)
    expect(back(short.state, short.at)).toBeNull()
    const long = away(worked.state, worked.at, 31)
    expect(back(long.state, long.at)).toBeNull()
    const browsing = feed(EMPTY_WELLBEING, T0, 12, { work: false })
    const after = away(browsing.state, browsing.at, 10)
    expect(back(after.state, after.at)).toBeNull()
    // Work for only two minutes: not enough to call it focused work.
    const brief = feed(EMPTY_WELLBEING, T0, 2)
    const gone = away(brief.state, brief.at, 10)
    expect(back(gone.state, gone.at)).toBeNull()
    const locked = stepWellbeing(away(worked.state, worked.at, 10).state, { at: worked.at + 11 * 60_000, idleS: 650, locked: true, app: CODE, work: true })
    expect(back(locked, worked.at + 11 * 60_000)).toBeNull()
  })

  it('only ever comes right after input that ended 5 to 30 minutes with none, from mostly work (property)', () => {
    fc.assert(
      fc.property(fc.array(sampleArb, { minLength: 1, maxLength: 150 }), (steps) => {
        for (const o of run(steps)) {
          const r = o.state.pendingReturn
          if (!r || r === o.prev.pendingReturn) continue
          // A new welcome back: this sample is the first input after the gap.
          expect(r.at).toBe(o.at)
          expect(o.idleS).toBeLessThan(BREAK.restS)
          expect(o.locked).toBe(false)
          const gap = o.at - o.idleS * 1000 - o.prev.lastInputAt!
          expect(gap).toBeGreaterThanOrEqual(RETURN.minAwayMin * 60_000)
          expect(gap).toBeLessThanOrEqual(RETURN.maxAwayMin * 60_000)
          expect(mostlyWork(o.prev.trail, o.prev.lastInputAt!)).toBe(true)
          expect(o.prev.lastApp).not.toBeNull()
        }
      }),
    )
  })

  it('holds no titles or text: only times, a work flag and the front app', () => {
    fc.assert(
      fc.property(fc.array(sampleArb, { maxLength: 80 }), (steps) => {
        const last = run(steps).at(-1)?.state ?? EMPTY_WELLBEING
        const keys = new Set(Object.keys(last))
        expect([...keys].sort()).toEqual(['lastApp', 'lastInputAt', 'offered', 'pendingReturn', 'snoozeUntil', 'stretchSince', 'trail'])
        for (const t of last.trail) expect(Object.keys(t).sort()).toEqual(['at', 'work'])
        expect(last.trail.length).toBeLessThanOrEqual(600)
      }),
    )
  })

  it('is pure', () => {
    fc.assert(
      fc.property(fc.array(sampleArb, { maxLength: 40 }), (steps) => {
        expect(run(steps).map((o) => o.state)).toEqual(run(steps).map((o) => o.state))
      }),
    )
  })
})

// Truthful timelines, from wave A1's continuous-use tests (one implementation now: this file).
describe('continuous use on a truthful timeline', () => {
  /** Sorted input times, sampled every `stepS` seconds; idleS is the time since the last input. */
  function timeline(inputs: number[], endMs: number, stepS: number): WellbeingSample[] {
    const out: WellbeingSample[] = []
    let j = -1
    for (let at = T0; at <= endMs; at += stepS * 1000) {
      while (j + 1 < inputs.length && inputs[j + 1]! <= at) j++
      const lastInput = j >= 0 ? inputs[j]! : T0 - 3_600_000
      out.push({ at, idleS: (at - lastInput) / 1000, locked: false, app: CODE, work: true })
    }
    return out
  }
  /** Bursts of input every 3 s, with chosen pauses (seconds) between them. */
  const pausesArb = fc.array(fc.oneof(fc.integer({ min: 0, max: 250 }), fc.integer({ min: 310, max: 1790 }), fc.integer({ min: 1810, max: 2400 })), { minLength: 1, maxLength: 5 })
  function inputsFor(pauses: number[], burstS: number): { inputs: number[]; end: number } {
    const inputs: number[] = []
    let t = T0
    for (const p of pauses) {
      for (let k = 0; k < burstS; k += 3) inputs.push((t += 3000))
      t += p * 1000
    }
    for (let k = 0; k < burstS; k += 3) inputs.push((t += 3000))
    return { inputs, end: t + 2000 }
  }

  it('never exceeds wall time, and never reaches back past a pause of 5 minutes or more', () => {
    fc.assert(
      fc.property(pausesArb, fc.constantFrom(2, 6, 15), (pauses, step) => {
        const { inputs, end } = inputsFor(pauses, 60)
        let s = EMPTY_WELLBEING
        const h = timeline(inputs, end, step)
        for (const x of h) s = stepWellbeing(s, x)
        const now = h.at(-1)!.at
        const m = breakMinutes(s, now)
        if (m === null) return
        expect(m * 60_000).toBeLessThanOrEqual(now - h[0]!.at)
        let lastBreakEnd = -Infinity
        for (let i = 1; i < inputs.length; i++) if (inputs[i]! - inputs[i - 1]! >= BREAK.restS * 1000) lastBreakEnd = inputs[i]!
        if (lastBreakEnd > -Infinity) expect(m * 60_000).toBeLessThanOrEqual(now - lastBreakEnd + step * 1000)
      }),
    )
  })

  it('welcomes back once per pause of 5 to 30 minutes after six minutes of work, and never otherwise', () => {
    fc.assert(
      fc.property(pausesArb, fc.constantFrom(2, 6), (pauses, step) => {
        const { inputs, end } = inputsFor(pauses, 360)
        let s = EMPTY_WELLBEING
        let fired = 0
        for (const x of timeline(inputs, end, step)) {
          const before = s.pendingReturn
          s = stepWellbeing(s, x)
          if (s.pendingReturn && s.pendingReturn !== before) fired++
        }
        expect(fired).toBe(pauses.filter((p) => p + 3 >= RETURN.minAwayMin * 60 && p + 3 <= RETURN.maxAwayMin * 60).length)
      }),
    )
  })
})
