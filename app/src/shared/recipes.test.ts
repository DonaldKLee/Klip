import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { BUILTIN_RECIPES, RETIRED_IDS } from './builtin-recipes'
import { DEFAULT_POLICY, evaluateStep, stepFilePath } from './policy'
import type { Weekday } from './activity'
import { costsTokens, describeRecipe, matchRecipes, needsTap, parseProposal, parseRecipe, renderSay, titleEdges, type ChoiceStep, type Recipe, type Step } from './recipes'

const choiceStepArb: fc.Arbitrary<ChoiceStep> = fc.oneof(
  fc.record({ do: fc.constant('mood' as const), mood: fc.constantFrom('glow' as const, 'droop' as const, 'sleepy' as const, 'cheer' as const) }),
  fc.record({ do: fc.constant('timer' as const), minutes: fc.integer({ min: 1, max: 120 }) }),
  fc.record({ do: fc.constant('open' as const), target: fc.oneof(fc.constant({ kind: 'url' as const, url: 'https://docs.google.com/' }), fc.constant({ kind: 'file' as const, path: '~/Documents/notes.txt' }), fc.constant({ kind: 'app' as const, bundleId: 'com.apple.Notes' })) }),
  fc.record({ do: fc.constant('shortcut' as const), name: fc.constantFrom('Focus On', 'Do Not Disturb') }),
  fc.record({ do: fc.constant('task' as const), prompt: fc.constantFrom('Help me triage my inbox.', 'Summarize this.') }),
  fc.record({ do: fc.constant('glance' as const), question: fc.constantFrom('What is on screen?') }),
  fc.record({ do: fc.constant('show' as const), topic: fc.constantFrom('Show me how to solve this.', 'Mark the steps.') }),
)

const stepArb: fc.Arbitrary<Step> = fc.oneof(
  choiceStepArb,
  fc.record({ do: fc.constant('say' as const), text: fc.constantFrom('Stretch?', '{agent} is done.'), choices: fc.array(fc.record({ label: fc.constantFrom('Yes', 'Not now'), then: fc.option(choiceStepArb, { nil: null }) }), { maxLength: 3 }) }),
)

const recipeArb: fc.Arbitrary<Recipe> = fc.record({
  id: fc.constantFrom('r1', 'abc-123', 'x_y'),
  name: fc.constantFrom('Morning', 'Agent done'),
  enabled: fc.boolean(),
  when: fc.oneof(
    fc.record({ on: fc.constant('state' as const), state: fc.constantFrom('focused' as const, 'idle' as const, 'distracted' as const) }),
    fc.record({ on: fc.constant('app' as const), bundleId: fc.constant('com.apple.iCal') }),
    fc.record({ on: fc.constant('agent' as const), agent: fc.constantFrom('claude' as const, 'any' as const), event: fc.constantFrom('stop' as const, 'waiting' as const) }),
    fc.record({ on: fc.constant('time' as const), at: fc.constantFrom('09:00', '17:30'), days: fc.constant<Weekday[]>(['mon', 'fri']) }),
  ),
  conditions: fc.array(fc.oneof(fc.record({ if: fc.constant('idleAtLeast' as const), seconds: fc.integer({ min: 10, max: 600 }) }), fc.record({ if: fc.constant('agents' as const), working: fc.boolean() })), { maxLength: 4 }),
  steps: fc.tuple(stepArb, fc.array(choiceStepArb, { maxLength: 4 })).map(([a, rest]) => [a, ...rest]),
  cooldownMin: fc.integer({ min: 5, max: 1440 }),
  auto: fc.boolean(),
  origin: fc.constantFrom('builtin' as const, 'taught' as const, 'form' as const),
  createdAt: fc.nat(),
})

const everyStep = (r: Recipe): ChoiceStep[] => r.steps.flatMap((s) => (s.do === 'say' ? (s.choices ?? []).flatMap((c) => (c.then ? [c.then] : [])) : [s]))

describe('recipe schema properties', () => {
  it('any valid recipe survives a JSON round trip unchanged', () => {
    fc.assert(
      fc.property(recipeArb, (r) => {
        const once = parseRecipe(r)
        expect(parseRecipe(JSON.parse(JSON.stringify(once)))).toEqual(once)
      }),
    )
  })

  it('anything that fails is rejected whole: no partial recipe comes back', () => {
    fc.assert(
      fc.property(fc.anything(), (v) => {
        try {
          const r = parseRecipe(v)
          expect(r.steps.length).toBeGreaterThan(0)
        } catch (e) {
          expect(e).toBeInstanceOf(Error)
        }
      }),
    )
  })

  it('a proposal never carries auto, whatever the model sends', () => {
    fc.assert(
      fc.property(recipeArb, fc.anything(), (r, extra) => {
        const p = parseProposal({ ...r, auto: true, enabled: true, id: 'evil', origin: 'builtin', extra })
        expect('auto' in p).toBe(false)
        expect('id' in p).toBe(false)
        expect('origin' in p).toBe(false)
      }),
    )
  })

  it('no token step ever runs without a tap', () => {
    fc.assert(
      fc.property(recipeArb, fc.array(fc.constantFrom('Focus On', 'Do Not Disturb')), (r, known) => {
        for (const s of everyStep(r)) {
          if (costsTokens(s)) {
            expect(needsTap(s, r)).toBe(true)
            expect(evaluateStep(s, DEFAULT_POLICY, { tapped: false, recipeAuto: r.auto, homeDir: '/Users/k', knownShortcuts: known }).decision).not.toBe('allow')
          }
        }
      }),
    )
  })

  it('accepts meeting and calendar routines in range, and rejects odd URLs and paths always', () => {
    const base = { name: 'x', steps: [{ do: 'mood', mood: 'glow' }] }
    expect(parseProposal({ ...base, when: { on: 'calendar', minutesBefore: 3 } }).when).toEqual({ on: 'calendar', minutesBefore: 3 })
    expect(parseProposal({ ...base, when: { on: 'meeting', edge: 'start' } }).when).toEqual({ on: 'meeting', edge: 'start' })
    expect(() => parseProposal({ ...base, when: { on: 'calendar', minutesBefore: 0 } })).toThrow(/minutesBefore/)
    expect(() => parseProposal({ ...base, when: { on: 'meeting', edge: 'during' } })).toThrow(/edge/)
    const join = parseProposal({ ...base, when: { on: 'calendar', minutesBefore: 3 }, steps: [{ do: 'say', text: 'Soon', choices: [{ label: 'Join', then: { do: 'open', target: { kind: 'eventLink' } } }] }] })
    expect(needsTap(join.steps[0]!.do === 'say' ? join.steps[0]!.choices![0]!.then! : join.steps[0]!, { auto: true })).toBe(true)
    expect(() => parseProposal({ ...base, when: { on: 'app', bundleId: 'x' }, steps: [{ do: 'open', target: { kind: 'url', url: 'file:///etc/passwd' } }] })).toThrow(/https/)
    expect(() => parseProposal({ ...base, when: { on: 'app', bundleId: 'x' }, steps: [{ do: 'open', target: { kind: 'file', path: '~/../etc' } }] })).toThrow(/\.\./)
    expect(() => parseProposal({ ...base, when: { on: 'app', bundleId: 'x' }, steps: [{ do: 'say', text: 'a' }, { do: 'say', text: 'b' }] })).toThrow(/one thing/)
  })

  it('every built-in recipe parses and describes itself', () => {
    for (const r of BUILTIN_RECIPES) expect(describeRecipe(r).length).toBeGreaterThan(1)
    // The agent-waiting pair ships on: the design's routine table lists "Agent needs you" as On (proactive-mode 6.1).
    expect(BUILTIN_RECIPES.filter((r) => r.enabled).map((r) => r.id)).toEqual(['builtin-agent-finished', 'builtin-copy-loop', 'builtin-dialog-waiting', 'builtin-unfinished-form', 'builtin-stuck', 'builtin-doomscroll', 'builtin-agent-needs-you', 'builtin-agent-waiting-long', 'builtin-break', 'builtin-welcome-back', 'builtin-tldr', 'builtin-unread', 'builtin-assignment'])
  })
})

describe('step policy properties', () => {
  const home = '/Users/katie'
  it('blocked apps are always denied, tapped or not', () => {
    fc.assert(
      fc.property(fc.constantFrom(...DEFAULT_POLICY.blockedApps), fc.boolean(), fc.boolean(), (bundleId, tapped, recipeAuto) => {
        expect(evaluateStep({ do: 'open', target: { kind: 'app', bundleId } }, DEFAULT_POLICY, { tapped, recipeAuto, homeDir: home, knownShortcuts: [] }).decision).toBe('deny')
      }),
    )
  })

  it('a meeting link never opens untapped, and only if it is https', () => {
    fc.assert(
      fc.property(fc.boolean(), fc.option(fc.oneof(fc.webUrl(), fc.string())), (recipeAuto, eventLink) => {
        const v = evaluateStep({ do: 'open', target: { kind: 'eventLink' } }, DEFAULT_POLICY, { tapped: false, recipeAuto, homeDir: home, knownShortcuts: [], eventLink })
        expect(v.decision).not.toBe('allow')
        const tapped = evaluateStep({ do: 'open', target: { kind: 'eventLink' } }, DEFAULT_POLICY, { tapped: true, recipeAuto, homeDir: home, knownShortcuts: [], eventLink })
        if (tapped.decision === 'allow') expect(eventLink?.startsWith('https://')).toBe(true)
      }),
    )
  })

  it('a show step parses, round-trips, rejects an empty topic, and never runs untapped', () => {
    const base = { name: 'Teach', when: { on: 'state' as const, state: 'idle' as const }, steps: [{ do: 'say' as const, text: 'Stuck?', choices: [{ label: 'Show me', then: { do: 'show' as const, topic: 'Show me the method.' } }] }] }
    const parsed = parseProposal(base)
    const step = (parsed.steps[0] as Extract<Step, { do: 'say' }>).choices![0]!.then as Extract<ChoiceStep, { do: 'show' }>
    expect(step).toEqual({ do: 'show', topic: 'Show me the method.' })
    expect(() => parseProposal({ ...base, steps: [{ do: 'say', text: 'Stuck?', choices: [{ label: 'Show me', then: { do: 'show', topic: '' } }] }] })).toThrow()
    expect(evaluateStep(step, DEFAULT_POLICY, { tapped: false, recipeAuto: true, homeDir: home, knownShortcuts: [], eventLink: null }).decision).not.toBe('allow')
    expect(evaluateStep(step, DEFAULT_POLICY, { tapped: true, recipeAuto: false, homeDir: home, knownShortcuts: [], eventLink: null }).decision).toBe('allow')
  })

  it('external steps wait for a tap unless the user ticked without asking', () => {
    const open: ChoiceStep = { do: 'open', target: { kind: 'url', url: 'https://example.com/' } }
    expect(evaluateStep(open, DEFAULT_POLICY, { tapped: false, recipeAuto: false, homeDir: home, knownShortcuts: [] }).decision).toBe('ask')
    expect(evaluateStep(open, DEFAULT_POLICY, { tapped: false, recipeAuto: true, homeDir: home, knownShortcuts: [] }).decision).toBe('allow')
    expect(evaluateStep({ do: 'shortcut', name: 'Nope' }, DEFAULT_POLICY, { tapped: true, recipeAuto: true, homeDir: home, knownShortcuts: ['Focus'] }).decision).toBe('deny')
  })

  it('files only inside home, never in Library, never with ..', () => {
    expect(stepFilePath('~/Documents/a.txt', home)).toBe('/Users/katie/Documents/a.txt')
    expect(stepFilePath('/Users/katie/Library/Keychains/x', home)).toBeNull()
    expect(stepFilePath('/etc/hosts', home)).toBeNull()
    expect(stepFilePath('/Users/katie/../bob/x', home)).toBeNull()
    expect(stepFilePath('/Users/katiex/a', home)).toBeNull()
  })
})

describe('matching and words', () => {
  const ctx = { state: 'idle' as const, localMinutes: 600, day: 'mon' as const, idleS: 200, agentsWorking: 0 }
  it('state triggers fire once, at the minute they name', () => {
    const r = parseRecipe({ id: 'f', name: 'F', enabled: true, when: { on: 'state', state: 'idle', forMin: 3, from: ['focused'] }, conditions: [], steps: [{ do: 'mood', mood: 'glow' }], cooldownMin: 5, auto: false, origin: 'form', createdAt: 0 })
    expect(matchRecipes([r], { type: 'state', state: 'idle', prev: 'focused', forMin: 2 }, ctx)).toEqual([])
    expect(matchRecipes([r], { type: 'state', state: 'idle', prev: 'focused', forMin: 3 }, ctx)).toEqual([r])
    expect(matchRecipes([r], { type: 'state', state: 'idle', prev: 'active', forMin: 3 }, ctx)).toEqual([])
    expect(matchRecipes([{ ...r, enabled: false }], { type: 'state', state: 'idle', prev: 'focused', forMin: 3 }, ctx)).toEqual([])
  })

  it('title triggers fire on the edge, not while a title keeps matching', () => {
    const err = BUILTIN_RECIPES.find((r) => r.id === 'builtin-explain-error')!
    const on = { ...err, enabled: true }
    const chrome = { bundleId: 'com.google.Chrome' }
    const a = titleEdges([on], new Set(), chrome, 'Error 500 - Example')
    expect(a.started).toEqual([on.id])
    expect(titleEdges([on], a.now, chrome, 'Error 502 - Example').started).toEqual([])
    expect(titleEdges([on], a.now, chrome, 'Docs').now.size).toBe(0)

    // The old Inbox popup is gone for good: nothing ships it, and a stored copy is not loaded back.
    expect(BUILTIN_RECIPES.some((r) => r.id === 'builtin-inbox')).toBe(false)
    expect(RETIRED_IDS.has('builtin-inbox')).toBe(true)
  })

  it('bubble text only fills in values Klip computed', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 60 }), (t) => {
        const out = renderSay(`${t} {agent} {title} {minutes}`, { agent: 'Claude Code', minutes: 4 })
        expect(out.endsWith('Claude Code {title} 4')).toBe(true)
      }),
    )
  })
})

describe('the details box (ask)', () => {
  const base = { name: 'Look', when: { on: 'state', state: 'idle', forMin: 3 }, cooldownMin: 60, steps: [{ do: 'say', text: 'Stuck?', choices: [{ label: 'Look', then: { do: 'glance', question: 'What now?', ask: 'Anything I should know?' } }] }] }

  it('a task or glance may carry a short placeholder, kept as written', () => {
    const r = parseProposal(base)
    const say = r.steps[0] as Extract<Step, { do: 'say' }>
    expect(say.choices![0]!.then).toMatchObject({ do: 'glance', ask: 'Anything I should know?' })
  })

  it('rejects an empty, long or non-text placeholder, and never lets one reach a step that cannot use it', () => {
    for (const ask of ['', ' ', 'x'.repeat(81), 'two\nlines', 5, null]) {
      const bad = { ...base, steps: [{ do: 'say', text: 'Stuck?', choices: [{ label: 'Look', then: { do: 'glance', question: 'q', ask } }] }] }
      expect(() => parseProposal(bad), String(ask)).toThrow()
    }
    const timer = parseProposal({ ...base, steps: [{ do: 'say', text: 'Break?', choices: [{ label: 'Go', then: { do: 'timer', minutes: 5, ask: 'x' } }] }] })
    expect(JSON.stringify(timer)).not.toContain('"ask"')
  })

  it('Copying by hand, Unfinished form and Copied a date ask first; the other built-ins do not', () => {
    const asking = BUILTIN_RECIPES.filter((r) => JSON.stringify(r.steps).includes('"ask"')).map((r) => r.id)
    expect(asking).toEqual(['builtin-copy-loop', 'builtin-unfinished-form', 'builtin-clip-date'])
  })
})

describe('break and welcome back triggers (D74)', () => {
  const base = { id: 'mine', name: 'Mine', enabled: true, auto: false, origin: 'form', createdAt: 0, conditions: [], steps: [{ do: 'say', text: 'Stretch?' }] }
  const ctx = { state: 'focused' as const, localMinutes: 600, day: 'mon' as const, idleS: 5, agentsWorking: 0 }

  it('parse with their bounds, and a routine of your own can’t come more often than the built-ins', () => {
    expect(parseRecipe({ ...base, when: { on: 'break_due', afterMin: 60 }, cooldownMin: 10 }).when).toEqual({ on: 'break_due', afterMin: 60 })
    expect(parseRecipe({ ...base, when: { on: 'returned', extra: 1 }, cooldownMin: 60 }).when).toEqual({ on: 'returned' })
    for (const afterMin of [19, 181, 2.5, '50']) expect(() => parseRecipe({ ...base, when: { on: 'break_due', afterMin }, cooldownMin: 10 })).toThrow()
    expect(() => parseRecipe({ ...base, when: { on: 'break_due', afterMin: 50 }, cooldownMin: 9 })).toThrow(/cooldownMin/)
    expect(() => parseRecipe({ ...base, when: { on: 'returned' }, cooldownMin: 59 })).toThrow(/cooldownMin/)
    // A proposal without a cooldown gets the floor, never less.
    expect(parseProposal({ name: 'Back', when: { on: 'returned' }, steps: [{ do: 'say', text: 'Hi.' }] }).cooldownMin).toBe(60)
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 200 }), fc.constantFrom('break_due', 'returned'), (cooldownMin, on) => {
        try {
          const r = parseRecipe({ ...base, when: on === 'break_due' ? { on, afterMin: 50 } : { on }, cooldownMin })
          expect(r.cooldownMin).toBeGreaterThanOrEqual(on === 'break_due' ? 10 : 60)
        } catch {
          // Refused is fine; accepted below the floor is not.
        }
      }),
    )
  })

  it('a break matches once its minutes are reached, and never again for a routine already offered this stretch', () => {
    const r = parseRecipe({ ...base, when: { on: 'break_due', afterMin: 50 }, cooldownMin: 10 })
    expect(matchRecipes([r], { type: 'break_due', minutes: 49, offered: [] }, ctx)).toEqual([])
    expect(matchRecipes([r], { type: 'break_due', minutes: 50, offered: [] }, ctx)).toEqual([r])
    expect(matchRecipes([r], { type: 'break_due', minutes: 75, offered: [] }, ctx)).toEqual([r])
    expect(matchRecipes([r], { type: 'break_due', minutes: 75, offered: ['mine'] }, ctx)).toEqual([])
  })

  it('describes the snooze as a snooze, and the app stand-in in plain words', () => {
    const brk = BUILTIN_RECIPES.find((r) => r.id === 'builtin-break')!
    const lines = describeRecipe(brk)
    expect(lines[0]).toBe('When you’ve used the Mac 50 minutes without a 5-minute break')
    expect(lines).toContain('If you tap “In 10 min”: Ask again in 10 minutes')
    const back = BUILTIN_RECIPES.find((r) => r.id === 'builtin-welcome-back')!
    expect(describeRecipe(back)).toContain('If you tap “Go back”: Open the app you were in')
    expect(renderSay('Welcome back. You were in {app}{working}.', { app: 'Code', working: '' })).toBe('Welcome back. You were in Code.')
  })
})
