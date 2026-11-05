import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { BUILTIN_RECIPES } from './builtin-recipes'
import { DEFAULT_PROACTIVE, EMPTY_COUNTERS, allowNudge, parseCounters, recordOutcome, shownToday, tipCount, type DurableCounters, type LedgerEntry, type NudgeContext, type ProactiveSettings } from './nudge'
import { parseSignal } from './signals'
import { isWipeEvent, wipeReasonFor, type SystemEvent } from './privacy'
import { showsBubble, type Recipe } from './recipes'

const settings: ProactiveSettings = { ...DEFAULT_PROACTIVE, on: true, helperId: 'h1', perDay: 3 }
// Only routines that show a bubble: silent ones (a mood) may run in quiet hours.
const bubbleRecipes = BUILTIN_RECIPES.map((r) => ({ ...r, enabled: true, cooldownMin: 5 })).filter((r) => showsBubble(r))
const states = ['active', 'focused', 'idle', 'distracted', 'waiting_on_agent', 'winding_down', 'meeting', 'away', 'unknown'] as const

const ctxArb = fc.record<NudgeContext>({
  now: fc.constant(0),
  localDate: fc.constantFrom('2026-11-01', '2026-11-02'),
  localMinutes: fc.integer({ min: 0, max: 1439 }),
  state: fc.constantFrom(...states),
  fullScreen: fc.boolean(),
  desktopHeld: fc.boolean(),
  helperBusy: fc.boolean(),
  bubbleShowing: fc.boolean(),
})

type Ev = { kind: 'try'; recipe: number; ctx: NudgeContext } | { kind: 'dismiss'; recipe: number } | { kind: 'tap'; recipe: number } | { kind: 'wipe' }

const evArb: fc.Arbitrary<Ev> = fc.oneof(
  fc.record({ kind: fc.constant('try' as const), recipe: fc.nat({ max: bubbleRecipes.length - 1 }), ctx: ctxArb }),
  fc.record({ kind: fc.constant('dismiss' as const), recipe: fc.nat({ max: bubbleRecipes.length - 1 }) }),
  fc.record({ kind: fc.constant('tap' as const), recipe: fc.nat({ max: bubbleRecipes.length - 1 }) }),
  fc.constant({ kind: 'wipe' as const }),
)

/** Runs events in order with the clock moving 10 minutes a step, the way the service does. */
function run(evs: Ev[]) {
  let ledger: LedgerEntry[] = []
  let counters: DurableCounters = EMPTY_COUNTERS
  const shownPerDay = new Map<string, number>()
  const violations: string[] = []
  evs.forEach((e, i) => {
    const now = i * 600_000
    if (e.kind === 'wipe') {
      ledger = []
      return
    }
    const r: Recipe = bubbleRecipes[e.recipe]!
    if (e.kind === 'try') {
      const ctx = { ...e.ctx, now }
      if (allowNudge(r, ledger, counters, settings, ctx).ok) {
        ;({ ledger, counters } = recordOutcome(ledger, counters, { at: now, recipeId: r.id, trigger: r.when.on, outcome: 'shown' }, ctx.localDate))
        shownPerDay.set(ctx.localDate, (shownPerDay.get(ctx.localDate) ?? 0) + 1)
        // Full screen blocks a nudge unless the user is doomscrolling (that's the one it's for).
        if (ctx.state === 'meeting' || (ctx.fullScreen && ctx.state !== 'distracted')) violations.push('shown in meeting or protected full screen')
      }
    } else {
      ;({ ledger, counters } = recordOutcome(ledger, counters, { at: now, recipeId: r.id, trigger: r.when.on, outcome: e.kind === 'dismiss' ? 'dismissed' : 'tapped' }, '2026-11-01'))
    }
  })
  return { counters, shownPerDay, violations }
}

describe('nudge budget properties', () => {
  it('never more nudges a day than the budget, wipes or not, and none in a meeting or protected full screen', () => {
    fc.assert(
      fc.property(fc.array(evArb, { maxLength: 80 }), (evs) => {
        const { shownPerDay, violations } = run(evs)
        for (const n of shownPerDay.values()) expect(n).toBeLessThanOrEqual(settings.perDay)
        expect(violations).toEqual([])
      }),
    )
  })

  it('no bubble during quiet hours, except wind-down routines', () => {
    fc.assert(
      fc.property(ctxArb, fc.nat({ max: bubbleRecipes.length - 1 }), (ctx, i) => {
        const r = bubbleRecipes[i]!
        const quiet = ctx.localMinutes >= 22 * 60 || ctx.localMinutes < 8 * 60
        if (quiet && allowNudge(r, [], EMPTY_COUNTERS, settings, ctx).ok) expect(r.when.on === 'state' && r.when.state === 'winding_down').toBe(true)
      }),
    )
  })

  it('two dismissals in a row snooze for 7 days; a tap in between resets the streak', () => {
    const r = bubbleRecipes[0]!
    const d = (c: DurableCounters, outcome: 'dismissed' | 'tapped') => recordOutcome([], c, { at: 0, recipeId: r.id, trigger: 'agent', outcome }, '2026-11-01').counters
    expect(d(d(EMPTY_COUNTERS, 'dismissed'), 'dismissed').recipes[r.id]!.snoozedUntil).toBe('2026-11-08')
    expect(d(d(d(EMPTY_COUNTERS, 'dismissed'), 'tapped'), 'dismissed').recipes[r.id]!.snoozedUntil).toBeNull()
  })

  it('durable counters hold no timestamps: only a date, small counts and recipe ids', () => {
    fc.assert(
      fc.property(fc.array(evArb, { maxLength: 60 }), (evs) => {
        const { counters } = run(evs)
        const json = JSON.stringify(counters)
        for (const n of json.match(/\d+/g) ?? []) expect(Number(n) < 100_000).toBe(true)
        expect(parseCounters(JSON.parse(json))).toEqual(counters)
      }),
    )
  })

  it('a wipe never lowers today’s count', () => {
    const c = recordOutcome([], EMPTY_COUNTERS, { at: 0, recipeId: 'a', trigger: 'agent', outcome: 'shown' }, '2026-11-01').counters
    expect(shownToday(c, '2026-11-01')).toBe(1)
    expect(shownToday(c, '2026-11-02')).toBe(0)
  })

  it('is pure', () => {
    fc.assert(
      fc.property(ctxArb, fc.nat({ max: bubbleRecipes.length - 1 }), (ctx, i) => {
        expect(allowNudge(bubbleRecipes[i]!, [], EMPTY_COUNTERS, settings, ctx)).toEqual(allowNudge(bubbleRecipes[i]!, [], EMPTY_COUNTERS, settings, ctx))
      }),
    )
  })
})

describe('agent signals', () => {
  it('rejects oversized, unknown or out-of-range files', () => {
    fc.assert(
      fc.property(fc.oneof(fc.string({ maxLength: 700 }), fc.jsonValue().map((v) => JSON.stringify(v))), (t) => {
        const r = parseSignal(t, 1000)
        if (r.ok) {
          expect(t.length).toBeLessThanOrEqual(512)
          expect(['claude', 'codex']).toContain(r.value.agent)
          expect(r.value.at).toBeGreaterThanOrEqual(940)
        }
      }),
    )
    const good = { v: 1, agent: 'claude', event: 'stop', pid: 42, at: 1000 }
    expect(parseSignal(JSON.stringify(good), 1000).ok).toBe(true)
    expect(parseSignal(JSON.stringify({ ...good, at: 900 }), 1000).ok).toBe(false)
    expect(parseSignal(JSON.stringify({ ...good, prompt: 'hi' }), 1000).ok).toBe(false)
    expect(parseSignal(JSON.stringify({ ...good, event: 'tool' }), 1000).ok).toBe(false)
  })
})

describe('wipe events', () => {
  it('every lid close, sleep, lock, logout and quit wipes; resume and unlock don’t', () => {
    for (const e of ['lid-closed', 'suspend', 'lock-screen', 'shutdown', 'before-quit', 'proactive-off', 'wipe-now'] as SystemEvent[]) expect(isWipeEvent(e)).toBe(true)
    for (const e of ['resume', 'unlock-screen', 'lid-opened'] as SystemEvent[]) expect(wipeReasonFor(e)).toBeNull()
  })
})

describe('tip count', () => {
  it('says which of today\'s tips this is', () => {
    expect(tipCount('stretch', 2, 3)).toBe('Tip 2 of 3 today')
    expect(tipCount('stretch', 1, 1)).toBe('Tip 1 of 1 today')
  })

  it('stays quiet for timers, previews and an empty budget', () => {
    expect(tipCount('timer', 1, 3)).toBeNull()
    expect(tipCount('preview', 1, 3)).toBeNull()
    expect(tipCount('stretch', 0, 3)).toBeNull()
    expect(tipCount('stretch', 1, 0)).toBeNull()
  })

  it('never counts past the budget', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 50 }), fc.integer({ min: 1, max: 10 }), (shown, perDay) => {
        const m = /^Tip (\d+) of (\d+) today$/.exec(tipCount('r', shown, perDay)!)
        expect(m).not.toBeNull()
        expect(Number(m![1])).toBeLessThanOrEqual(Number(m![2]))
      }),
    )
  })
})
