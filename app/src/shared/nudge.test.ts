import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { BUILTIN_RECIPES, attentionOf, signalOf } from './builtin-recipes'
import { AGENT_HOLD_MS, DEFAULT_PROACTIVE, EMPTY_COUNTERS, HEALTH_PER_DAY, HOLD_MS, allowNudge, healthToday, usesHealthBudget, parseCounters, parseProactiveSettings, pauseGate, studyActive, recordOutcome, shownToday, signalRank, tipCount, type DurableCounters, type LedgerEntry, type NudgeContext, type ProactiveSettings } from './nudge'
import { MAX_SIGNAL_AGE_S, parseSignal } from './signals'
import { isWipeEvent, wipeReasonFor, type SystemEvent } from './privacy'
import { EMPTY_PREFS, recordReaction } from './prefs-memory'
import { showsBubble, type Recipe, type SignalClass } from './recipes'
import { templateFile, toRecipe } from './routine-file'

const settings: ProactiveSettings = { ...DEFAULT_PROACTIVE, on: true, helperId: 'h1', perDay: 3, groups: { hand: true, productivity: true, messages: true, study: true, clipboard: true, focus: true, health: true, shortcuts: true } }
// Only routines that show a bubble: silent ones (a mood) may run in quiet hours.
const bubbleRecipes = BUILTIN_RECIPES.map((r) => ({ ...r, enabled: true, cooldownMin: 5 })).filter((r) => showsBubble(r) && attentionOf(r) === 'bubble')
const guesses = bubbleRecipes.filter((r) => signalOf(r) !== 'fact')
const aboutDistraction = (r: Recipe) => (r.when.on === 'state' && r.when.state === 'distracted') || r.when.on === 'feed'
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
  inCall: fc.boolean(),
  graceUntil: fc.constant(0),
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
  const healthPerDay = new Map<string, number>()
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
      if (allowNudge(r, ledger, counters, EMPTY_PREFS, settings, ctx).ok) {
        ;({ ledger, counters } = recordOutcome(ledger, counters, { at: now, recipeId: r.id, trigger: r.when.on, outcome: 'shown' }, ctx.localDate))
        const perDay = usesHealthBudget(r.id) ? healthPerDay : shownPerDay
        perDay.set(ctx.localDate, (perDay.get(ctx.localDate) ?? 0) + 1)
        // Full screen blocks a nudge unless it's a routine about doomscrolling, which the user turned on.
        if (ctx.state === 'meeting' || ctx.inCall || (ctx.fullScreen && !aboutDistraction(r))) violations.push('shown in a meeting, on a call or in protected full screen')
      }
    } else {
      ;({ ledger, counters } = recordOutcome(ledger, counters, { at: now, recipeId: r.id, trigger: r.when.on, outcome: e.kind === 'dismiss' ? 'dismissed' : 'tapped' }, '2026-11-01'))
    }
  })
  return { counters, shownPerDay, healthPerDay, violations }
}

describe('nudge budget properties', () => {
  it('never more nudges a day than the budget, wipes or not, and none in a meeting or protected full screen', () => {
    fc.assert(
      fc.property(fc.array(evArb, { maxLength: 80 }), (evs) => {
        const { shownPerDay, healthPerDay, violations } = run(evs)
        for (const n of shownPerDay.values()) expect(n).toBeLessThanOrEqual(settings.perDay)
        for (const n of healthPerDay.values()) expect(n).toBeLessThanOrEqual(HEALTH_PER_DAY)
        expect(violations).toEqual([])
      }),
    )
  })

  it('only facts come through quiet hours', () => {
    fc.assert(
      fc.property(ctxArb, fc.nat({ max: bubbleRecipes.length - 1 }), (ctx, i) => {
        const r = bubbleRecipes[i]!
        const quiet = ctx.localMinutes >= 22 * 60 || ctx.localMinutes < 8 * 60
        if (quiet && allowNudge(r, [], EMPTY_COUNTERS, EMPTY_PREFS, settings, ctx).ok) expect(signalOf(r)).toBe('fact')
      }),
    )
  })

  it('a dismissal, a wake or a quiet day stops guesses and comments, and never facts', () => {
    const open: NudgeContext = { now: 3_600_000, localDate: '2026-11-02', localMinutes: 600, state: 'focused', fullScreen: false, desktopHeld: false, helperBusy: false, bubbleShowing: false, inCall: false, graceUntil: 0 }
    const later: LedgerEntry = { at: open.now - 60_000, recipeId: 'other', trigger: 'state', outcome: 'later' }
    const quietDay = { ...EMPTY_PREFS, quietDate: open.localDate }
    const fact = bubbleRecipes.find((r) => signalOf(r) === 'fact')!
    for (const r of guesses) {
      const ctx = aboutDistraction(r) ? { ...open, state: 'distracted' as const } : open
      expect(allowNudge(r, [], EMPTY_COUNTERS, EMPTY_PREFS, settings, ctx).ok).toBe(true)
      expect(allowNudge(r, [later], EMPTY_COUNTERS, EMPTY_PREFS, settings, ctx)).toEqual({ ok: false, why: 'grace' })
      expect(allowNudge(r, [], EMPTY_COUNTERS, EMPTY_PREFS, settings, { ...ctx, graceUntil: ctx.now + 1 })).toEqual({ ok: false, why: 'grace' })
      expect(allowNudge(r, [], EMPTY_COUNTERS, quietDay, settings, ctx)).toEqual({ ok: false, why: 'quiet_day' })
    }
    expect(allowNudge(fact, [later], EMPTY_COUNTERS, quietDay, settings, { ...open, graceUntil: open.now + 1 }).ok).toBe(true)
  })

  it('a resting or retired routine never fires, whatever else is true', () => {
    fc.assert(
      fc.property(ctxArb, fc.nat({ max: bubbleRecipes.length - 1 }), (ctx, i) => {
        const r = bubbleRecipes[i]!
        const never = recordReaction(EMPTY_PREFS, r.id, signalOf(r), 'never', { date: ctx.localDate, minutes: ctx.localMinutes })
        expect(allowNudge(r, [], EMPTY_COUNTERS, never, settings, ctx).ok).toBe(false)
      }),
    )
  })

  it('ambient cues spend no budget, and an empty budget doesn’t stop them', () => {
    const ambient = BUILTIN_RECIPES.filter((r) => attentionOf(r) === 'ambient')
    expect(ambient.length).toBeGreaterThan(0)
    const spent = { date: '2026-11-02', shown: 99 }
    for (const r of ambient) {
      const state = r.when.on === 'state' ? r.when.state : 'focused'
      expect(allowNudge(r, [], spent, EMPTY_PREFS, settings, { now: 0, localDate: spent.date, localMinutes: 600, state, fullScreen: false, desktopHeld: false, helperBusy: false, bubbleShowing: true, inCall: false, graceUntil: 0 }).ok).toBe(true)
    }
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
        expect(allowNudge(bubbleRecipes[i]!, [], EMPTY_COUNTERS, EMPTY_PREFS, settings, ctx)).toEqual(allowNudge(bubbleRecipes[i]!, [], EMPTY_COUNTERS, EMPTY_PREFS, settings, ctx))
      }),
    )
  })
})

describe('health budget (D74)', () => {
  const brk = BUILTIN_RECIPES.find((r) => r.id === 'builtin-break')!
  const work = bubbleRecipes.find((r) => r.id === 'builtin-copy-loop')!
  const open: NudgeContext = { now: 0, localDate: '2026-11-02', localMinutes: 600, state: 'focused', fullScreen: false, desktopHeld: false, helperBusy: false, bubbleShowing: false, inCall: false, graceUntil: 0 }

  it('a health tip never goes past its own limit, and never shows in a meeting, on a call or in full screen', () => {
    fc.assert(
      fc.property(fc.array(fc.record({ ctx: ctxArb, perDay: fc.integer({ min: 0, max: 10 }), other: fc.boolean() }), { maxLength: 80 }), (tries) => {
        let ledger: LedgerEntry[] = []
        let counters: DurableCounters = EMPTY_COUNTERS
        const shown = new Map<string, number>()
        tries.forEach((t, i) => {
          const now = i * 15 * 60_000
          const ctx = { ...t.ctx, now }
          const s = { ...settings, perDay: t.perDay }
          const r = t.other ? work : brk
          if (!allowNudge(r, ledger, counters, EMPTY_PREFS, s, ctx).ok) return
          ;({ ledger, counters } = recordOutcome(ledger, counters, { at: now, recipeId: r.id, trigger: r.when.on, outcome: 'shown' }, ctx.localDate))
          if (r !== brk) return
          expect(ctx.state).not.toBe('meeting')
          expect(ctx.inCall).toBe(false)
          expect(ctx.fullScreen).toBe(false)
          expect(t.perDay).toBeGreaterThan(0)
          shown.set(ctx.localDate, (shown.get(ctx.localDate) ?? 0) + 1)
          expect(shown.get(ctx.localDate)!).toBeLessThanOrEqual(HEALTH_PER_DAY)
          expect(healthToday(counters, ctx.localDate)).toBe(shown.get(ctx.localDate))
        })
      }),
    )
  })

  it('health tips don’t use the user’s daily tips, and the user’s tips don’t use theirs', () => {
    let counters: DurableCounters = EMPTY_COUNTERS
    let ledger: LedgerEntry[] = []
    for (let i = 0; i < HEALTH_PER_DAY; i++) ({ ledger, counters } = recordOutcome(ledger, counters, { at: i, recipeId: brk.id, trigger: 'break_due', outcome: 'shown' }, open.localDate))
    expect(shownToday(counters, open.localDate)).toBe(0)
    expect(allowNudge(brk, [], counters, EMPTY_PREFS, settings, open)).toEqual({ ok: false, why: 'budget' })
    expect(allowNudge(work, [], counters, EMPTY_PREFS, settings, open).ok).toBe(true)
    const spent = { date: open.localDate, shown: 99 }
    expect(allowNudge(brk, [], spent, EMPTY_PREFS, settings, open).ok).toBe(true)
    // "How often" at none means none, health included.
    expect(allowNudge(brk, [], EMPTY_COUNTERS, EMPTY_PREFS, { ...settings, perDay: 0 }, open)).toEqual({ ok: false, why: 'budget' })
    // Another day starts both at zero.
    expect(healthToday(counters, '2026-11-03')).toBe(0)
  })

  it('the existing gates hold for a break: pause, study, a focus session, quiet hours, and an agent that needs you', () => {
    expect(allowNudge(brk, [], EMPTY_COUNTERS, EMPTY_PREFS, settings, open).ok).toBe(true)
    expect(allowNudge(brk, [], EMPTY_COUNTERS, EMPTY_PREFS, { ...settings, pausedUntil: 10 }, open).ok).toBe(false)
    expect(allowNudge(brk, [], EMPTY_COUNTERS, EMPTY_PREFS, settings, { ...open, focusActive: true }).ok).toBe(false)
    expect(allowNudge(brk, [], EMPTY_COUNTERS, EMPTY_PREFS, settings, { ...open, studyTitle: true }).ok).toBe(false)
    expect(allowNudge(brk, [], EMPTY_COUNTERS, EMPTY_PREFS, settings, { ...open, localMinutes: 23 * 60 })).toEqual({ ok: false, why: 'quiet_hours' })
    expect(allowNudge(brk, [], EMPTY_COUNTERS, EMPTY_PREFS, settings, { ...open, agentWaiting: true })).toEqual({ ok: false, why: 'busy' })
    const welcome = BUILTIN_RECIPES.find((r) => r.id === 'builtin-welcome-back')!
    expect(allowNudge(welcome, [], EMPTY_COUNTERS, EMPTY_PREFS, settings, { ...open, agentWaiting: true })).toEqual({ ok: false, why: 'busy' })
    // A fact still comes through while an agent waits.
    const fact = bubbleRecipes.find((r) => signalOf(r) === 'fact')!
    expect(allowNudge(fact, [], EMPTY_COUNTERS, EMPTY_PREFS, settings, { ...open, agentWaiting: true }).ok).toBe(true)
  })

  it('old counters without a health count read as none', () => {
    expect(parseCounters({ date: '2026-11-02', shown: 2 })).toEqual({ date: '2026-11-02', shown: 2, health: 0 })
    expect(parseCounters({ date: '2026-11-02', shown: 2, health: -1 }).health).toBe(0)
  })
})

describe('pause gate', () => {
  const signalArb = fc.constantFrom<SignalClass>('fact', 'inference', 'wellbeing')
  const open = { keyIdleS: 10, idleS: 10, now: 1000, watching: false }

  it('never shows a bubble while the user is typing or moving', () => {
    fc.assert(
      fc.property(signalArb, fc.integer({ min: 0, max: 3 }), fc.integer({ min: 0, max: 100 }), fc.boolean(), (signal, keyIdleS, idleS, watching) => {
        expect(pauseGate(1000, signal, { keyIdleS, idleS, now: 1000, watching })).not.toBe('show')
      }),
    )
    expect(pauseGate(1000, 'fact', { ...open, idleS: 1 })).toBe('hold')
  })

  it('shows at a pause', () => {
    expect(pauseGate(1000, 'inference', open)).toBe('show')
    expect(pauseGate(1000, 'fact', { ...open, keyIdleS: 4, idleS: 2 })).toBe('show')
  })

  it('a guess waits out an empty room, but a fact doesn’t, and neither does someone watching a video', () => {
    const away = { ...open, keyIdleS: 400, idleS: 400 }
    expect(pauseGate(1000, 'inference', away)).toBe('hold')
    expect(pauseGate(1000, 'wellbeing', away)).toBe('hold')
    expect(pauseGate(1000, 'fact', away)).toBe('show')
    expect(pauseGate(1000, 'wellbeing', { ...away, watching: true })).toBe('show')
  })

  it('reading for minutes still counts: a long time without typing isn’t an empty room', () => {
    expect(pauseGate(1000, 'inference', { ...open, keyIdleS: 900, idleS: 5 })).toBe('show')
  })

  it('a nudge held too long has missed its moment', () => {
    fc.assert(
      fc.property(signalArb, fc.integer({ min: 0, max: 1000 }), fc.integer({ min: 0, max: 1000 }), (signal, keyIdleS, idleS) => {
        expect(pauseGate(0, signal, { keyIdleS, idleS, now: HOLD_MS, watching: false })).toBe('drop')
      }),
    )
  })

  it('a fact outranks a guess, and a guess outranks a comment', () => {
    expect(signalRank('fact')).toBeGreaterThan(signalRank('inference'))
    expect(signalRank('inference')).toBeGreaterThan(signalRank('wellbeing'))
  })
})

describe('built-in routines', () => {
  const says = (r: Recipe) => r.steps.flatMap((s) => (s.do === 'say' ? [s] : []))

  it('only facts and offers of real work ship on, plus Break and Doomscroll, which offer a choice rather than a remark (D74)', () => {
    const comments = BUILTIN_RECIPES.filter((x) => x.enabled && signalOf(x) === 'wellbeing')
    expect(comments.map((r) => r.id).sort()).toEqual(['builtin-break', 'builtin-doomscroll'])
    for (const r of comments) expect(says(r).some((s) => (s.choices ?? []).some((c) => c.then !== null))).toBe(true)
  })

  it('a proposal can’t claim to be a fact: an unknown id is a guess with a bubble', () => {
    expect(signalOf({ id: 'a-fresh-uuid' })).toBe('inference')
    expect(attentionOf({ id: 'a-fresh-uuid' })).toBe('bubble')
  })

  it('every nudge is at most 12 words and can’t carry a window title or page text', () => {
    for (const r of BUILTIN_RECIPES) {
      for (const s of says(r)) {
        expect(s.text.split(/\s+/).length).toBeLessThanOrEqual(12)
        expect(s.text).not.toMatch(/\{(?!agent\}|nextEventIn\}|from\}|to\}|rounds\}|minutes\}|shortcut\}|app\}|working\}|count\}|site\}|error\})/)
      }
    }
  })

  it('no jokes at the user’s expense, no "Did you know", no "Not now" posing as a choice', () => {
    for (const r of BUILTIN_RECIPES) {
      for (const s of says(r)) {
        expect(s.text).not.toMatch(/bored|did you know|tip:/i)
        for (const c of s.choices ?? []) expect(c.label).not.toMatch(/^not now$/i)
      }
    }
  })

  it('every guess offers one thing Klip can do now', () => {
    for (const r of BUILTIN_RECIPES.filter((x) => signalOf(x) === 'inference')) expect(says(r).some((s) => (s.choices ?? []).some((c) => c.then !== null))).toBe(true)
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
          expect(r.value.at).toBeGreaterThanOrEqual(1000 - MAX_SIGNAL_AGE_S)
        }
      }),
    )
    const good = { v: 1, agent: 'claude', event: 'stop', pid: 42, at: 1000 }
    expect(parseSignal(JSON.stringify(good), 1000).ok).toBe(true)
    expect(parseSignal(JSON.stringify({ ...good, at: 900 }), 1000).ok).toBe(true)
    expect(parseSignal(JSON.stringify({ ...good, at: 1000 - MAX_SIGNAL_AGE_S - 1 }), 1000).ok).toBe(false)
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

describe('memory stays flat (.kiro/specs/snapshot-performance, requirement 4)', () => {
  it('keeps at most 500 ledger entries however many outcomes are recorded', () => {
    let ledger: LedgerEntry[] = []
    let counters: DurableCounters = EMPTY_COUNTERS
    for (let i = 0; i < 10_000; i++) {
      const r = recordOutcome(ledger, counters, { at: i, recipeId: 'builtin-stuck', trigger: 'state', outcome: i % 3 === 0 ? 'shown' : 'ignored' }, '2026-11-09')
      ledger = r.ledger
      counters = r.counters
    }
    expect(ledger.length).toBe(500)
    expect(ledger.at(-1)!.at).toBe(9_999)
    // The newest are the ones kept.
    expect(ledger[0]!.at).toBe(9_500)
  })
})

// Property 3 (.kiro/specs/proactive-mode, requirement 4.5 to 4.7): study mode wins.
describe('study mode', () => {
  const on: ProactiveSettings = { ...DEFAULT_PROACTIVE, on: true, helperId: 'h1' }
  const anyRecipe = fc.constantFrom(...BUILTIN_RECIPES.map((r) => ({ ...r, enabled: true })))

  it('with study mode on, allowNudge allows nothing but help with the coursework itself (D84), in any context', () => {
    fc.assert(
      fc.property(anyRecipe, ctxArb, fc.integer({ min: 1, max: 10 ** 9 }), (r, ctx, ahead) => {
        const s = { ...on, studyUntil: ctx.now + ahead }
        const v = allowNudge(r, [], EMPTY_COUNTERS, EMPTY_PREFS, s, ctx)
        if (r.when.on === 'assignment') expect(v).not.toEqual({ ok: false, why: 'study' })
        else expect(v).toEqual({ ok: false, why: 'study' })
      }),
    )
  })

  it('a study term in the front title counts as study mode, for every routine', () => {
    fc.assert(
      fc.property(anyRecipe, ctxArb, (r, ctx) => {
        expect(allowNudge(r, [], EMPTY_COUNTERS, EMPTY_PREFS, on, { ...ctx, studyTitle: true }).ok).toBe(false)
      }),
    )
  })

  it('never allows what study mode off would deny: turning it on only takes things away', () => {
    fc.assert(
      fc.property(anyRecipe, ctxArb, fc.option(fc.integer({ min: -1000, max: 1000 }), { nil: null }), (r, ctx, offset) => {
        const plain = allowNudge(r, [], EMPTY_COUNTERS, EMPTY_PREFS, on, ctx)
        const studied = allowNudge(r, [], EMPTY_COUNTERS, EMPTY_PREFS, { ...on, studyUntil: offset === null ? null : ctx.now + offset }, ctx)
        if (studied.ok) expect(plain.ok).toBe(true)
      }),
    )
  })

  it('ends at its end time, and the title match ignores case', () => {
    expect(studyActive({ studyUntil: 100, studyTerms: [] }, 99, null)).toBe(true)
    expect(studyActive({ studyUntil: 100, studyTerms: [] }, 100, null)).toBe(false)
    expect(studyActive({ studyUntil: null, studyTerms: ['midterm'] }, 0, 'CHEM 101 MIDTERM – Canvas')).toBe(true)
    expect(studyActive({ studyUntil: null, studyTerms: ['midterm'] }, 0, 'Inbox')).toBe(false)
  })

  it('reads its settings defensively', () => {
    expect(parseProactiveSettings({ studyTerms: ['  Quiz ', 'quiz', 'Lab report'] }).studyTerms).toEqual(['quiz', 'lab report'])
    expect(parseProactiveSettings({ studyTerms: ['x'] }).studyTerms).toEqual(DEFAULT_PROACTIVE.studyTerms)
    expect(parseProactiveSettings({ studyUntil: 'soon' }).studyUntil).toBeNull()
    expect(DEFAULT_PROACTIVE.studyUntil).toBeNull()
  })
})

describe('routine files in allowNudge', () => {
  const file = toRecipe(templateFile('t', 'daily'), true, 1)
  const free: NudgeContext = { now: 10 * 3_600_000, localDate: '2026-11-02', localMinutes: 8 * 60 + 30, state: 'active', fullScreen: false, desktopHeld: false, helperBusy: false, bubbleShowing: false, inCall: false, graceUntil: 0 }

  it('is not held back by the tip budget, quiet hours or tip groups', () => {
    const full: DurableCounters = { date: '2026-11-02', shown: 99 }
    expect(allowNudge(file, [], full, EMPTY_PREFS, settings, free).ok).toBe(true)
    expect(allowNudge(file, [], EMPTY_COUNTERS, EMPTY_PREFS, { ...settings, groups: { hand: false, productivity: false, messages: false, study: false, clipboard: false, focus: false, health: false, shortcuts: false } }, { ...free, localMinutes: 23 * 60 }).ok).toBe(true)
  })

  it('still waits whenever the Mac is not free, in every state', () => {
    fc.assert(
      fc.property(ctxArb, (ctx) => {
        const r = allowNudge(file, [], EMPTY_COUNTERS, EMPTY_PREFS, settings, ctx)
        if (ctx.state === 'meeting' || ctx.state === 'away' || ctx.fullScreen || ctx.desktopHeld || ctx.helperBusy || ctx.inCall || ctx.bubbleShowing) expect(r.ok).toBe(false)
      }),
    )
  })

  it('does nothing while the assistant is off, paused or studying', () => {
    expect(allowNudge(file, [], EMPTY_COUNTERS, EMPTY_PREFS, { ...settings, on: false }, free).ok).toBe(false)
    expect(allowNudge(file, [], EMPTY_COUNTERS, EMPTY_PREFS, { ...settings, pausedUntil: free.now + 1000 }, free).ok).toBe(false)
    expect(allowNudge(file, [], EMPTY_COUNTERS, EMPTY_PREFS, { ...settings, studyUntil: free.now + 1000 }, free).ok).toBe(false)
  })
})

describe('Doomscroll on a feed, and sites of your own (D76)', () => {
  const doom = BUILTIN_RECIPES.find((r) => r.id === 'builtin-doomscroll')!

  it('fires on the feed trigger, and never again within its hour', () => {
    expect(doom.when).toEqual({ on: 'feed' })
    expect(doom.cooldownMin).toBe(60)
    fc.assert(
      fc.property(ctxArb, fc.integer({ min: 0, max: 59 * 60_000 }), (ctx, ago) => {
        const ledger: LedgerEntry[] = [{ at: 1_000_000, recipeId: doom.id, trigger: 'feed', outcome: 'shown' }]
        const v = allowNudge(doom, ledger, EMPTY_COUNTERS, EMPTY_PREFS, settings, { ...ctx, now: 1_000_000 + ago })
        expect(v.ok).toBe(false)
      }),
    )
  })

  it('a site of your own is a bare host for a browser; anything else is dropped', () => {
    const rules = parseProactiveSettings({
      rules: [
        { bundleId: 'com.google.Chrome', domain: 'News.YCombinator.com', category: 'distracting' },
        { bundleId: 'com.google.Chrome', domain: 'https://x.com/home', category: 'distracting' },
        { bundleId: 'com.google.Chrome', domain: '192.168.1.1', category: 'distracting' },
        { bundleId: 'com.microsoft.VSCode', domain: 'example.com', category: 'distracting' },
        { bundleId: 'com.google.Chrome', domain: 42, category: 'distracting' },
      ],
    }).rules
    expect(rules).toEqual([{ bundleId: 'com.google.Chrome', domain: 'news.ycombinator.com', category: 'distracting' }])
  })
})

describe('agent facts from the user’s own agents (agent-signal-reliability)', () => {
  const done = BUILTIN_RECIPES.find((r) => r.id === 'builtin-agent-finished')!
  const ctx: NudgeContext = { now: 3_600_000, localDate: '2026-11-02', localMinutes: 600, state: 'focused', fullScreen: false, desktopHeld: false, helperBusy: false, bubbleShowing: false, inCall: false, graceUntil: 0 }
  const spent: DurableCounters = { date: '2026-11-02', shown: 99, health: 0 }
  const justShown: LedgerEntry[] = [{ at: ctx.now - 60_000, recipeId: done.id, trigger: 'agent', outcome: 'shown' }]

  it('a stop from Claude Code shows over budget, in cooldown, and with no screen sample (bug condition)', () => {
    const agent = { ...ctx, agentSignal: true }
    expect(allowNudge(done, [], spent, EMPTY_PREFS, settings, agent).ok).toBe(true)
    expect(allowNudge(done, justShown, EMPTY_COUNTERS, EMPTY_PREFS, settings, agent).ok).toBe(true)
    expect(allowNudge(done, [], EMPTY_COUNTERS, EMPTY_PREFS, settings, { ...agent, state: 'unknown' }).ok).toBe(true)
  })

  it('a Klip helper finishing keeps the budget and the cooldown (preservation)', () => {
    expect(allowNudge(done, [], spent, EMPTY_PREFS, settings, ctx)).toEqual({ ok: false, why: 'budget' })
    expect(allowNudge(done, justShown, EMPTY_COUNTERS, EMPTY_PREFS, settings, ctx)).toEqual({ ok: false, why: 'cooldown' })
  })

  it('the hard rules still hold for an agent fact', () => {
    const agent = { ...ctx, agentSignal: true }
    expect(allowNudge(done, [], EMPTY_COUNTERS, EMPTY_PREFS, { ...settings, pausedUntil: ctx.now + 1 }, agent)).toEqual({ ok: false, why: 'paused' })
    expect(allowNudge(done, [], EMPTY_COUNTERS, EMPTY_PREFS, settings, { ...agent, studyTitle: true })).toEqual({ ok: false, why: 'study' })
    expect(allowNudge(done, [], EMPTY_COUNTERS, EMPTY_PREFS, settings, { ...agent, state: 'meeting' })).toEqual({ ok: false, why: 'meeting' })
    expect(allowNudge(done, [], EMPTY_COUNTERS, EMPTY_PREFS, settings, { ...agent, bubbleShowing: true })).toEqual({ ok: false, why: 'busy' })
  })

  it('agentSignal changes nothing for a guess or a wellbeing routine', () => {
    fc.assert(
      fc.property(fc.nat({ max: guesses.length - 1 }), ctxArb, (i, c) => {
        const r = guesses[i]!
        expect(allowNudge(r, [], EMPTY_COUNTERS, EMPTY_PREFS, settings, { ...c, agentSignal: true })).toEqual(allowNudge(r, [], EMPTY_COUNTERS, EMPTY_PREFS, settings, c))
      }),
    )
  })

  it('a held agent fact waits ten minutes, not two', () => {
    const typing = { keyIdleS: 0, idleS: 0, now: HOLD_MS + 1, watching: false }
    expect(pauseGate(0, 'fact', typing)).toBe('drop')
    expect(pauseGate(0, 'fact', typing, AGENT_HOLD_MS)).toBe('hold')
    expect(pauseGate(0, 'fact', { ...typing, now: AGENT_HOLD_MS }, AGENT_HOLD_MS)).toBe('drop')
  })
})
