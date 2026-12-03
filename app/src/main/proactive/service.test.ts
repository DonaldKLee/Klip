import fc from 'fast-check'
import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { SensorSample } from '@shared/activity'
import type { WipeReason } from '@shared/privacy'
import { BUILTIN_RECIPES } from '@shared/builtin-recipes'
import { EMPTY_PREFS } from '@shared/prefs-memory'
import { PACT_VERSION } from '@shared/nudge'
import { Store } from '../store'
import type { SensorConfig, SensorSource } from './sensor-host'
import { DETAILS_MS, ProactiveService, type ProactiveStore } from './service'
import { RoutineFiles, type RoutineFs } from '../routine-files'
import { formatRoutineFile, templateFile } from '@shared/routine-file'

// These tests drive a whole service through hours of fake time. Under a full parallel run they take about the default limit, so give them room.
vi.setConfig({ testTimeout: 30_000 })

// 10:00 on a weekday, local time: outside the default quiet hours (22:00 to 08:00).
const T0 = new Date(2026, 10, 2, 10, 0, 0).getTime()
const VSCODE = { name: 'Code', bundleId: 'com.microsoft.VSCode', pid: 900 }
const CHROME = { name: 'Google Chrome', bundleId: 'com.google.Chrome', pid: 901 }
const HELPER = 'helper-1'

class FakeSensors implements SensorSource {
  on = false
  starts = 0
  /** The last config main sent, so a test can see what the sensor was allowed to look at. */
  config: SensorConfig | null = null
  start(c: SensorConfig) {
    this.on = true
    this.starts++
    this.config = c
  }
  configure(c: SensorConfig) {
    this.config = c
  }
  stop() {
    this.on = false
  }
  running() {
    return this.on
  }
  problem() {
    return null
  }
}

class MemoryStore implements ProactiveStore {
  data = new Map<string, unknown>()
  bodies: unknown[] = []
  get<T>(key: string, fallback: T): T {
    return this.data.has(key) ? (structuredClone(this.data.get(key)) as T) : fallback
  }
  set(key: string, value: unknown) {
    this.data.set(key, structuredClone(value))
  }
  recipeBodies() {
    return this.bodies
  }
  saveRecipe(id: string, body: unknown) {
    this.bodies = [...this.bodies.filter((b) => (b as { id: string }).id !== id), structuredClone(body)]
  }
  deleteRecipe(id: string) {
    this.bodies = this.bodies.filter((b) => (b as { id: string }).id !== id)
  }
}

interface Extras {
  shortcuts?: { panel: string | null; hideAll: string | null; stopAll: string | null }
  details?: { opened: number; closed: number }
  offRecord?: { available: boolean; started: { display: string; prompt?: string; glance: boolean; show?: boolean; marks?: boolean }[]; wiped: number; messages: Record<string, { id: string; role: 'user'; text: string; at: number }[]> }
  signals?: { working: number; wiped: number }
  steps?: { ran: { step: unknown; link: string | null }[] }
  idleS?: { value: number }
  routineFiles?: RoutineFiles
  aboutMe?: { fields: Partial<Record<string, string>>; links: { label: string; url: string }[] }
}

function harness(store: ProactiveStore = new MemoryStore(), x: Extras = {}) {
  let now = T0
  let timers: { at: number; fn: () => void; id: number }[] = []
  let nextId = 1
  const sensors = new FakeSensors()
  const busy = { value: false }
  const service = new ProactiveService({
    store,
    sensors,
    now: () => now,
    emit: () => {},
    helpers: () => [{ id: HELPER, busy: busy.value }],
    desktopHeld: () => false,
    helperTasksRunning: () => 0,
    system: () => ({ idleS: x.idleS?.value ?? 8, locked: false }),
    excludePids: () => [],
    log: () => {},
    aboutMe: x.aboutMe ? () => ({ fields: x.aboutMe!.fields as Record<string, string>, links: x.aboutMe!.links }) : undefined,
    routineFiles: x.routineFiles,
    offRecord: x.offRecord && {
      available: () => x.offRecord!.available,
      start: (id, display, prompt, o) => {
        x.offRecord!.started.push({ display, prompt, glance: o.glance, show: o.show, ...(o.marks ? { marks: true } : {}) })
        x.offRecord!.messages[id] = [...(x.offRecord!.messages[id] ?? []), { id: `m${now}`, role: 'user', text: display, at: now }]
        return true
      },
      all: () => x.offRecord!.messages,
      wipe: () => {
        x.offRecord!.wiped++
        x.offRecord!.messages = {}
      },
    },
    details: x.details && { open: () => void x.details!.opened++, close: () => void x.details!.closed++ },
    shortcuts: x.shortcuts && (() => x.shortcuts!),
    signals: x.signals && { start() {}, stop() {}, working: () => x.signals!.working, wipe: () => void x.signals!.wiped++ },
    steps: x.steps && {
      run: async (step, link) => (x.steps!.ran.push({ step, link }), 'ok'),
      knownShortcuts: () => ['Focus'],
      homeDir: '/Users/katie',
    },
    setTimer: (fn, ms) => {
      const t = { at: now + ms, fn, id: nextId++ }
      timers.push(t)
      return t.id
    },
    clearTimer: (id) => {
      timers = timers.filter((t) => t.id !== id)
    },
  })
  const advance = (ms: number) => {
    now += ms
    for (const t of timers.filter((x) => x.at <= now)) {
      timers = timers.filter((x) => x !== t)
      t.fn()
    }
  }
  const sample = (o: Partial<SensorSample> = {}): SensorSample => ({ at: now, app: VSCODE, title: null, fullScreen: false, keyIdleS: 8, lidClosed: false, accessibility: true, mic: null, camera: null, events: null, copies: null, dialog: null, clip: null, ...o })
  /** Feed a sample every 2 s for `minutes`. */
  const work = (minutes: number, o: Partial<SensorSample> = {}) => {
    for (let i = 0; i < (minutes * 60) / 2; i++) {
      advance(2000)
      service.onSample(sample(o))
    }
  }
  /** Feed samples until a bubble shows, for at most `minutes`. */
  const untilNudge = (minutes: number, o: Partial<SensorSample> = {}) => {
    for (let i = 0; i < (minutes * 60) / 2 && !service.view().nudge; i++) {
      advance(2000)
      service.onSample(sample(o))
    }
  }
  const turnOn = () => {
    service.acceptPact()
    expect(service.setSettings({ on: true, helperId: HELPER })).toEqual({ ok: true })
  }
  /** Four copy-and-switch rounds between two apps. */
  const copyLoop = (o: Partial<SensorSample> = {}) => {
    const preview = { name: 'Preview', bundleId: 'com.apple.Preview', pid: 910 }
    let copies = 40
    const feed = (app: typeof preview, copy = false) => {
      if (copy) copies++
      advance(2000)
      service.onSample(sample({ ...o, app, copies }))
    }
    feed(preview)
    for (let i = 0; i < 4; i++) {
      feed(preview, true)
      feed(CHROME)
      feed(preview)
    }
  }
  /** A verified fact on screen: the user has been away two minutes and an agent finished. */
  const agentDone = (agent: 'claude' | 'codex' = 'claude') => {
    work(1, { keyIdleS: 200 })
    service.onSignal({ agent, event: 'stop', pid: 77, at: 0 })
  }
  return { service, sensors, store, advance, sample, work, untilNudge, turnOn, agentDone, copyLoop, busy, now: () => now }
}

describe('proactive service', () => {
  it('needs the pact and an agent before it turns on', () => {
    const h = harness()
    expect(h.service.setSettings({ on: true, helperId: HELPER })).toEqual({ ok: false, error: expect.stringMatching(/accept/) })
    h.service.acceptPact()
    expect(h.service.setSettings({ on: true, helperId: 'nobody' })).toEqual({ ok: false, error: 'That agent is gone.' })
    expect(h.sensors.on).toBe(false)
    h.turnOn()
    expect(h.sensors.on).toBe(true)
  })

  it('with nobody picked, the first agent nudges', () => {
    const h = harness()
    h.service.acceptPact()
    expect(h.service.setSettings({ on: true })).toEqual({ ok: true })
    expect(h.service.view().settings.helperId).toBe(HELPER)
  })

  it('a pact accepted before it listed copies has to be read and accepted again', () => {
    const store = new MemoryStore()
    store.set('proactive', { on: true, helperId: HELPER, pactAcceptedAt: T0 - 86_400_000 })
    const h = harness(store)
    expect(h.service.view().settings).toMatchObject({ on: false, pactAcceptedAt: null })
    expect(h.service.setSettings({ on: true, helperId: HELPER })).toEqual({ ok: false, error: 'Read and accept what proactive mode watches first.' })
    // A settings patch can't accept it either.
    expect(h.service.setSettings({ on: true, helperId: HELPER, pactAcceptedAt: T0, pactVersion: 99 }).ok).toBe(false)
    h.turnOn()
    expect(h.service.view().settings.on).toBe(true)
    expect(harness(store).service.view().settings.on).toBe(true)
  })

  it('settings saved before groups keep the same tips: a group is on exactly when one of its tips is', () => {
    const store = new MemoryStore()
    store.set('proactive', { on: true, helperId: HELPER, pactAcceptedAt: T0 - 1000, pactVersion: 3 })
    const h = harness(store)
    const groups = h.service.view().settings.groups
    // Shipped on: copy loop, stuck, agent finished, and since D74 Break and Doomscroll (tips nobody touched get the new default).
    expect(groups).toEqual({ hand: true, productivity: true, messages: false, study: false, clipboard: false, focus: true, health: true, shortcuts: false })
    expect(store.get<{ groups?: unknown } | null>('proactive', null)?.groups).toEqual(groups)
  })
  it('a fresh install starts with Helping hand, Productivity, Messages, Study help, Focus and Health on (D74, D83, D84), Clipboard and Shortcut tips off', () => {
    const h = harness()
    expect(h.service.view().settings.groups).toEqual({ hand: true, productivity: true, messages: true, study: true, clipboard: false, focus: true, health: true, shortcuts: false })
  })
  it('saved settings keep the group switches they have: new defaults never flip them', () => {
    const store = new MemoryStore()
    const saved = { hand: true, productivity: true, clipboard: false, focus: false, health: false, shortcuts: false }
    store.set('proactive', { on: true, helperId: HELPER, pactAcceptedAt: T0 - 1000, pactVersion: 4, groups: saved })
    store.bodies = [{ ...BUILTIN_RECIPES.find((r) => r.id === 'builtin-doomscroll')!, enabled: false }]
    const h = harness(store)
    // Groups added since (Messages, Study help) start off for them: nothing new is noticed unasked.
    expect(h.service.view().settings.groups).toEqual({ ...saved, messages: false, study: false })
    const enabled = (id: string) => h.service.view().recipes.find((r) => r.recipe.id === id)!.recipe.enabled
    // A tip the user switched keeps its switch; one never touched gets the new default.
    expect(enabled('builtin-doomscroll')).toBe(false)
    expect(enabled('builtin-break')).toBe(true)
  })
  it('switching a group on turns on its starter tips, and its tips do nothing while it is off', () => {
    const h = harness()
    h.turnOn()
    const enabled = (id: string) => h.service.view().recipes.find((r) => r.recipe.id === id)!.recipe.enabled
    // Health ships on (D74): switch it and its tips off first, as a user might have.
    h.service.setSettings({ groups: { health: false } })
    h.service.setRecipeEnabled('builtin-break', false)
    expect(enabled('builtin-break')).toBe(false)
    expect(h.service.setSettings({ groups: { health: true } })).toEqual({ ok: true })
    expect(enabled('builtin-break')).toBe(true)
    expect(enabled('builtin-wind-down')).toBe(true)
    expect(enabled('builtin-focus-streak')).toBe(false)
    expect(enabled('builtin-agent-still-going')).toBe(false)
    h.service.setRecipeEnabled('builtin-focus-streak', true)
    // Off again: the tips keep their own switches, but cannot fire.
    h.service.setSettings({ groups: { health: false } })
    expect(enabled('builtin-focus-streak')).toBe(true)
    for (let i = 0; i < 70 * 30; i++) h.work(2 / 60)
    expect(h.service.view().mood).toBeNull()
    expect(h.service.view().nudge).toBeNull()
  })
  it('turning on one tip brings its group on with it', () => {
    const h = harness()
    h.turnOn()
    h.service.setSettings({ groups: { focus: false } })
    expect(h.service.view().settings.groups.focus).toBe(false)
    h.service.setRecipeEnabled('builtin-doomscroll', true)
    expect(h.service.view().settings.groups.focus).toBe(true)
  })
  it('a 50-minute focus streak, turned on, is a dot and a glow: no bubble and no budget', () => {
    const h = harness()
    h.turnOn()
    h.service.setRecipeEnabled('builtin-focus-streak', true)
    // Break would offer a stretch at the same 50 minutes; this test is about the streak alone.
    h.service.setRecipeEnabled('builtin-break', false)
    for (let i = 0; i < 70 * 30 && !h.service.view().cue; i++) h.work(2 / 60)
    const v = h.service.view()
    expect(v.state).toBe('focused')
    expect(v.mood).toBe('glow')
    expect(v.nudge).toBeNull()
    expect(v.cue).toEqual({ helperId: HELPER, text: '50 minutes straight. Stretch?' })
    expect(v.recent.map((r) => r.text)).toEqual(['50 minutes straight. Stretch?'])
    expect(v.shownToday).toBe(0)
    h.service.onSample(h.sample({ lidClosed: true }))
    expect(h.service.view().cue).toBeNull()
    expect(h.service.view().recent).toEqual([])
  })

  it('the bubble stays up 45 s, and turning off hides it at once and stops sensing', () => {
    const h = harness(new MemoryStore(), { idleS: { value: 200 } })
    h.turnOn()
    h.agentDone()
    expect(h.service.view().nudge).not.toBeNull()
    h.advance(20_001)
    expect(h.service.view().nudge).not.toBeNull()
    h.advance(25_000)
    expect(h.service.view().nudge).toBeNull()

    const h2 = harness(new MemoryStore(), { idleS: { value: 200 } })
    h2.turnOn()
    h2.agentDone()
    expect(h2.service.view().nudge).not.toBeNull()
    expect(h2.service.setSettings({ on: false })).toEqual({ ok: true })
    const v = h2.service.view()
    expect(v.nudge).toBeNull()
    expect(v.state).toBe('unknown')
    expect(v.lastWipe?.reason).toBe('off')
    expect(h2.sensors.on).toBe(false)
  })

  it('a helper given a task hides the bubble on the next sample, and that isn’t held against the routine', () => {
    const store = new MemoryStore()
    const h = harness(store, { idleS: { value: 200 } })
    h.turnOn()
    h.agentDone()
    expect(h.service.view().nudge).not.toBeNull()
    h.busy.value = true
    h.advance(2000)
    h.service.onSample(h.sample())
    expect(h.service.view().nudge).toBeNull()
    expect(store.get<typeof EMPTY_PREFS>('proactivePrefs', EMPTY_PREFS).routines['builtin-agent-finished']?.ignored).toBe(0)
  })

  it('closing the lid wipes at once and tries again later', () => {
    const h = harness()
    h.turnOn()
    h.work(12)
    h.service.onSample(h.sample({ lidClosed: true }))
    const v = h.service.view()
    expect(v.state).toBe('unknown')
    expect(v.lastSampleAt).toBeNull()
    expect(v.lastWipe?.reason).toBe('lid_closed')
    expect(h.sensors.on).toBe(false)
    h.advance(30_001)
    expect(h.sensors.on).toBe(true)
  })

  it('a hidden helper still nudges: it pops up for the bubble', () => {
    const store = new MemoryStore()
    const h = harness(store, { idleS: { value: 200 } })
    h.turnOn()
    h.agentDone()
    expect(h.service.view().nudge?.recipeId).toBe('builtin-agent-finished')
    expect(h.service.view().shownToday).toBe(1)
  })

  it('nothing fires in full screen, and nothing on a call with just the mic on', () => {
    for (const on of [{ fullScreen: true }, { mic: true, camera: false }]) {
      const h = harness(new MemoryStore(), { idleS: { value: 200 } })
      h.turnOn()
      h.work(1, { keyIdleS: 200, ...on })
      h.service.onSignal({ agent: 'claude', event: 'stop', pid: 77, at: 0 })
      expect(h.service.view().nudge).toBeNull()
      expect(h.service.view().shownToday).toBe(0)
    }
  })

  it('a bubble waits for a pause, then shows', () => {
    const h = harness()
    h.turnOn()
    h.copyLoop({ keyIdleS: 1 })
    expect(h.service.view().nudge).toBeNull()
    h.advance(2000)
    h.service.onSample(h.sample({ keyIdleS: 3 }))
    expect(h.service.view().nudge).toBeNull()
    h.advance(2000)
    h.service.onSample(h.sample({ keyIdleS: 5 }))
    expect(h.service.view().nudge?.recipeId).toBe('builtin-copy-loop')
  })

  it('moving the mouse or scrolling isn’t a pause either', () => {
    const input = { value: 0 }
    const h = harness(new MemoryStore(), { idleS: input })
    h.turnOn()
    h.copyLoop({ keyIdleS: 30 })
    expect(h.service.view().nudge).toBeNull()
    input.value = 5
    h.advance(2000)
    h.service.onSample(h.sample({ keyIdleS: 32 }))
    expect(h.service.view().nudge?.recipeId).toBe('builtin-copy-loop')
  })

  it('a held nudge is dropped after 2 minutes of typing, and by a wipe', () => {
    const h = harness()
    h.turnOn()
    h.copyLoop({ keyIdleS: 1 })
    h.work(2.1, { keyIdleS: 1 })
    h.work(0.1)
    expect(h.service.view().nudge).toBeNull()
    expect(h.service.view().shownToday).toBe(0)

    const h2 = harness()
    h2.turnOn()
    h2.copyLoop({ keyIdleS: 1 })
    h2.service.onSample(h2.sample({ lidClosed: true }))
    h2.service.resume()
    h2.work(0.1)
    expect(h2.service.view().nudge).toBeNull()
  })

  it('a held nudge is dropped if its reason is gone when the pause comes', () => {
    const input = { value: 1 }
    const h = harness(new MemoryStore(), { idleS: input })
    h.turnOn()
    h.service.saveRecipe({ id: 'test-focus', name: 'Focus', when: { on: 'state', state: 'focused' }, conditions: [], steps: [{ do: 'say', text: 'Focused.' }], cooldownMin: 5 })
    for (let i = 0; i < 600 && h.service.view().state !== 'focused'; i++) h.work(2 / 60, { keyIdleS: 1 })
    expect(h.service.view().state).toBe('focused')
    expect(h.service.view().nudge).toBeNull()
    // The user walks away: a pause, but no longer focused.
    input.value = 400
    h.work(0.1, { keyIdleS: 400 })
    expect(h.service.view().state).toBe('away')
    expect(h.service.view().nudge).toBeNull()
    expect(h.service.view().recent).toEqual([])
  })

  it('"Less often" rests a routine, "Never" retires it, and both survive a wipe and a restart', () => {
    const store = new MemoryStore()
    const h = harness(store, { idleS: { value: 200 } })
    h.turnOn()
    h.agentDone()
    h.service.dismiss(h.service.view().nudge!.id, 'less')
    expect(h.service.view().learned[0]).toMatchObject({ id: 'builtin-agent-finished', line: expect.stringContaining('Resting until'), tapRate: 0 })
    expect(h.service.view().recipes.find((r) => r.recipe.id === 'builtin-agent-finished')?.snoozed).toBe(true)
    h.service.onSample(h.sample({ lidClosed: true }))
    h.service.resume()
    h.advance(20 * 60_000)
    h.agentDone()
    expect(h.service.view().nudge).toBeNull()
    expect(harness(store).service.view().learned).toHaveLength(1)
    h.service.forgetReactions('builtin-agent-finished')
    expect(h.service.view().learned).toEqual([])

    h.advance(20 * 60_000)
    h.agentDone()
    h.service.dismiss(h.service.view().nudge!.id, 'never')
    expect(h.service.view().learned[0]?.line).toBe('Retired: you said never.')
    h.advance(30 * 86_400_000)
    h.agentDone()
    expect(h.service.view().nudge).toBeNull()
  })

  it('× is "Not now": a soft no, and the first nudge isn’t rested', () => {
    const store = new MemoryStore()
    const h = harness(store, { idleS: { value: 200 } })
    h.turnOn()
    h.agentDone()
    h.service.dismiss(h.service.view().nudge!.id, 'later')
    const r = store.get<typeof EMPTY_PREFS>('proactivePrefs', EMPTY_PREFS).routines['builtin-agent-finished']!
    expect(r).toMatchObject({ ladder: 0, softNos: 1, tapped: 0 })
  })

  it('a stored "Not now" choice isn’t counted as a yes', () => {
    const store = new MemoryStore()
    store.bodies = [{ ...BUILTIN_RECIPES[0]!, steps: [{ do: 'say', text: 'Done.', choices: [{ label: 'Not now', then: { do: 'mood', mood: 'cheer' } }] }] }]
    const h = harness(store, { idleS: { value: 200 } })
    h.turnOn()
    h.agentDone()
    h.service.choose(h.service.view().nudge!.id, 0)
    expect(store.get<typeof EMPTY_PREFS>('proactivePrefs', EMPTY_PREFS).routines['builtin-agent-finished']).toMatchObject({ tapped: 0, softNos: 1 })
  })

  it('a timer isn’t a routine, so reacting to it records nothing', () => {
    const store = new MemoryStore()
    const h = harness(store)
    h.turnOn()
    h.service.previewNudge('Hi')
    h.service.dismiss(h.service.view().nudge!.id, 'less')
    expect(store.get<typeof EMPTY_PREFS>('proactivePrefs', EMPTY_PREFS).routines).toEqual({})
  })

  it('every nudge says why, from stored text and never from the window title', () => {
    const h = harness(new MemoryStore(), { idleS: { value: 200 } })
    h.turnOn()
    h.work(1, { keyIdleS: 200, app: CHROME, title: 'PRIVATE-TITLE - Google Chrome' })
    h.service.onSignal({ agent: 'claude', event: 'stop', pid: 77, at: 0 })
    const n = h.service.view().nudge!
    expect(n.why).toMatch(/finishes/)
    expect(JSON.stringify(n)).not.toContain('PRIVATE-TITLE')
  })

  it('after a wake, guesses wait 5 minutes and facts don’t', () => {
    const preview = { name: 'Preview', bundleId: 'com.apple.Preview', pid: 910 }
    const h = harness(new MemoryStore(), { idleS: { value: 200 } })
    h.turnOn()
    h.service.onSample(h.sample({ lidClosed: true }))
    h.service.resume()
    let copies = 40
    const feed = (app: typeof preview | typeof CHROME, copy = false) => {
      if (copy) copies++
      h.advance(2000)
      h.service.onSample(h.sample({ app, copies, keyIdleS: 200 }))
    }
    feed(preview)
    for (let i = 0; i < 4; i++) {
      feed(preview, true)
      feed(CHROME)
      feed(preview)
    }
    expect(h.service.view().nudge).toBeNull()
    h.agentDone()
    expect(h.service.view().nudge?.recipeId).toBe('builtin-agent-finished')
  })

  it('pausing silences nudges and wipes nothing, until pressed again', () => {
    const h = harness(new MemoryStore(), { idleS: { value: 200 } })
    h.turnOn()
    h.work(1, { keyIdleS: 200 })
    const state = h.service.view().state
    h.service.togglePause()
    h.service.onSignal({ agent: 'claude', event: 'stop', pid: 77, at: 0 })
    expect(h.service.view().nudge).toBeNull()
    expect(h.service.view().state).toBe(state)
    expect(h.sensors.on).toBe(true)
    h.service.togglePause()
    // A later stop: the same one within 10 s is a duplicate (agent-signal-reliability).
    h.advance(11_000)
    h.service.onSignal({ agent: 'claude', event: 'stop', pid: 77, at: 0 })
    expect(h.service.view().nudge).not.toBeNull()
  })

  it('an update keeps the user’s switches, turns nothing on, and replaces retired words', () => {
    const store = new MemoryStore()
    store.bodies = [
      { ...BUILTIN_RECIPES.find((r) => r.id === 'builtin-doomscroll')!, enabled: true, steps: [{ do: 'say', text: 'You’ve been on there a while. Even I’m bored.' }] },
      { ...BUILTIN_RECIPES.find((r) => r.id === 'builtin-copy-loop')!, enabled: false },
    ]
    const routines = harness(store).service.view().recipes
    const doom = routines.find((r) => r.recipe.id === 'builtin-doomscroll')!
    expect(doom.recipe.enabled).toBe(true)
    expect(JSON.stringify(doom.recipe.steps)).not.toContain('bored')
    expect(routines.find((r) => r.recipe.id === 'builtin-copy-loop')!.recipe.enabled).toBe(false)
    expect(routines.find((r) => r.recipe.id === 'builtin-focus-streak')!.recipe.enabled).toBe(false)
  })

  it('snoozes from before the ladder still hold after the update', () => {
    const store = new MemoryStore()
    store.set('proactiveCounters', { date: '2026-11-02', shown: 1, recipes: { 'builtin-agent-finished': { dismissStreak: 0, snoozedUntil: '2026-11-05' } } })
    const v = harness(store).service.view()
    expect(v.shownToday).toBe(1)
    expect(v.recipes.find((r) => r.recipe.id === 'builtin-agent-finished')?.snoozed).toBe(true)
  })

  it('turning the calendar on turns Meeting soon on, unless the user decided already', () => {
    const on = (store: MemoryStore) => {
      const h = harness(store)
      h.turnOn()
      h.service.setSettings({ calendar: true })
      return h.service.view().recipes.find((r) => r.recipe.id === 'builtin-meeting-soon')!.recipe.enabled
    }
    expect(on(new MemoryStore())).toBe(true)
    const decided = new MemoryStore()
    decided.bodies = [{ ...BUILTIN_RECIPES.find((r) => r.id === 'builtin-meeting-soon')!, enabled: false, name: 'Meetings' }]
    expect(on(decided)).toBe(false)
  })

  it('the daily cap follows the user’s reactions', () => {
    const store = new MemoryStore()
    store.set('proactivePrefs', { ...EMPTY_PREFS, capDrop: 1 })
    const h = harness(store)
    expect(h.service.view()).toMatchObject({ dailyCap: 2, capDrop: 1 })
  })

  it('a wipe leaves the same view as a fresh service, and never lowers today’s count', () => {
    const reasons: WipeReason[] = ['lid_closed', 'sleep', 'lock', 'shutdown', 'quit', 'off', 'user']
    const step = fc.oneof(
      fc.record({ kind: fc.constant('work' as const), minutes: fc.integer({ min: 1, max: 30 }), app: fc.constantFrom(VSCODE, CHROME), title: fc.option(fc.constantFrom('YouTube', 'Inbox (3) - Gmail', 'docs')), keyIdleS: fc.integer({ min: 0, max: 400 }) }),
      fc.record({ kind: fc.constant('tap' as const), i: fc.integer({ min: -1, max: 3 }) }),
      fc.record({ kind: fc.constant('dismiss' as const) }),
      fc.record({ kind: fc.constant('wait' as const), ms: fc.integer({ min: 0, max: 60_000 }) }),
    )
    fc.assert(
      fc.property(fc.array(step, { maxLength: 6 }), fc.constantFrom(...reasons), (steps, reason) => {
        const store = new MemoryStore()
        const h = harness(store)
        h.turnOn()
        for (const s of steps) {
          if (s.kind === 'work') h.work(s.minutes, { app: s.app, title: s.title, keyIdleS: s.keyIdleS })
          else if (s.kind === 'tap') h.service.choose(h.service.view().nudge?.id, s.i)
          else if (s.kind === 'dismiss') h.service.dismiss(h.service.view().nudge?.id)
          else h.advance(s.ms)
        }
        const before = h.service.view().shownToday
        h.service.wipe(reason)
        const after = h.service.view()
        const fresh = new ProactiveService({ ...dummyDeps(store, h.now) }).view()
        const strip = (v: typeof after) => ({ ...v, lastWipe: null, sensing: false })
        expect(strip(after)).toEqual(strip({ ...fresh, settings: after.settings }))
        expect(after.shownToday).toBeGreaterThanOrEqual(before)
        expect(after.nudge).toBeNull()
        expect(after.mood).toBeNull()
        expect(after.state).toBe('unknown')
      }),
      { numRuns: 40 },
    )
    // 40 runs of a full service take about 5 s on a busy machine, which is this test's default limit.
  }, 30_000)
})

function dummyDeps(store: ProactiveStore, now: () => number) {
  return {
    store,
    sensors: new FakeSensors(),
    now,
    emit: () => {},
    helpers: () => [{ id: HELPER, busy: false }],
    desktopHeld: () => false,
    helperTasksRunning: () => 0,
    system: () => ({ idleS: 0, locked: false }),
    excludePids: () => [],
    log: () => {},
    setTimer: () => 0,
    clearTimer: () => {},
  }
}

describe('shortcut tips', () => {
  const KEYS = { panel: 'Alt+CommandOrControl+G', hideAll: 'Control+Alt+H', stopAll: 'Alt+CommandOrControl+.' }
  const ready = (keys: typeof KEYS | { panel: null; hideAll: null; stopAll: null } = KEYS) => {
    const h = harness(new MemoryStore(), { shortcuts: keys })
    h.turnOn()
    h.service.setSettings({ groups: { shortcuts: true } })
    h.work(1)
    return h
  }
  it('three clicks on the ghost, then one tip naming the shortcut as macOS writes it', () => {
    const h = ready()
    h.service.onKlipUse('panel', 'long')
    h.service.onKlipUse('panel', 'long')
    expect(h.service.view().nudge).toBeNull()
    h.service.onKlipUse('panel', 'long')
    h.advance(10_000)
    h.work(0.1)
    expect(h.service.view().nudge?.text).toBe('You open this by clicking me. ⌥⌘G opens it from anywhere.')
  })
  it('is off until the group is on, and stays silent for someone who already uses the shortcut', () => {
    const h = harness(new MemoryStore(), { shortcuts: KEYS })
    h.turnOn()
    h.work(1)
    for (let i = 0; i < 5; i++) h.service.onKlipUse('hide', 'long')
    h.work(0.2)
    expect(h.service.view().nudge).toBeNull()
    const k = ready()
    k.service.onKlipUse('hide', 'short')
    k.service.onKlipUse('hide', 'short')
    for (let i = 0; i < 5; i++) k.service.onKlipUse('hide', 'long')
    k.work(0.2)
    expect(k.service.view().nudge).toBeNull()
  })
  it('never teaches a shortcut that is not registered', () => {
    const h = ready({ panel: null, hideAll: null, stopAll: null })
    for (let i = 0; i < 5; i++) h.service.onKlipUse('panel', 'long')
    h.work(0.2)
    expect(h.service.view().nudge).toBeNull()
  })
  it('forgets how you open things with the rest of the context', () => {
    const h = ready()
    h.service.onKlipUse('stop', 'long')
    h.service.onKlipUse('stop', 'long')
    h.service.wipe('user')
    h.service.onKlipUse('stop', 'long')
    h.work(0.2)
    expect(h.service.view().nudge).toBeNull()
  })
})

describe('watching YouTube', () => {
  const YOUTUBE = { app: CHROME, title: 'Lo-fi beats to study to - YouTube' }

  it('a doomscroll nudge, once turned on, comes about 8 minutes in (3 to count as distracted, then 5), even with no input while a video plays full screen', () => {
    const idle = { value: 0 }
    const h = harness(new MemoryStore(), { idleS: idle })
    h.turnOn()
    h.service.setRecipeEnabled('builtin-doomscroll', true)
    // Passive watching, full screen: input idle time keeps growing, and a fullscreen
    // distracting site must not block the nudge (the real case the user hit).
    for (let i = 0; i < (12 * 60) / 2 && !h.service.view().nudge; i++) {
      h.advance(2000)
      idle.value += 2
      h.service.onSample(h.sample({ ...YOUTUBE, fullScreen: true, keyIdleS: idle.value }))
    }
    expect(h.service.view().state).toBe('distracted')
    expect(h.service.view().nudge?.text).toBe('Five minutes here. Want a 5-minute timer?')
  })

  describe('a focus session', () => {
    const watch = (h: ReturnType<typeof harness>, idle: { value: number }, minutes: number) => {
      for (let i = 0; i < (minutes * 60) / 2 && !h.service.view().nudge; i++) {
        h.advance(2000)
        idle.value += 2
        h.service.onSample(h.sample({ ...YOUTUBE, keyIdleS: idle.value }))
      }
    }
    it('needs Tips on and a sensible length', () => {
      const h = harness()
      expect(h.service.startFocus(25)).toEqual({ ok: false, error: 'Turn the assistant on first.' })
      h.turnOn()
      for (const bad of [0, 241, 2.5, '25', null, Number.NaN]) expect(h.service.startFocus(bad), String(bad)).toMatchObject({ ok: false })
      expect(h.service.view().focus).toBeNull()
      expect(h.service.startFocus(25)).toEqual({ ok: true })
      expect(h.service.view().focus).toMatchObject({ minutes: 25 })
    })
    it('comments on drifting off about four minutes in, even with the drift tip off, and only during the session', () => {
      const idleA = { value: 0 }
      const without = harness(new MemoryStore(), { idleS: idleA })
      without.turnOn()
      without.service.setRecipeEnabled('builtin-doomscroll', false)
      watch(without, idleA, 12)
      expect(without.service.view().state).toBe('distracted')
      expect(without.service.view().nudge).toBeNull()
      const idle = { value: 0 }
      const h = harness(new MemoryStore(), { idleS: idle })
      h.turnOn()
      h.service.startFocus(50)
      watch(h, idle, 12)
      expect(h.service.view().nudge?.text).toBe('Off track? Your focus session is still going.')
    })
    it('holds other groups’ bubbles, and lets them through again once it ends', () => {
      const h = harness()
      h.turnOn()
      h.service.startFocus(30)
      h.copyLoop()
      expect(h.service.view().nudge).toBeNull()
      h.service.endFocus()
      expect(h.service.view().focus).toBeNull()
      h.copyLoop()
      expect(h.service.view().nudge?.recipeId).toBe('builtin-copy-loop')
    })
    it('ends by itself with a quiet line, and with a wipe', () => {
      const h = harness()
      h.turnOn()
      h.service.startFocus(5)
      h.advance(5 * 60_000 + 1000)
      expect(h.service.view().focus).toBeNull()
      expect(h.service.view().cue?.text).toBe('Focus session done. 5 minutes.')
      h.service.startFocus(5)
      h.service.wipe('lock')
      expect(h.service.view().focus).toBeNull()
    })
  })

  it('Wipe now starts sensing again straight away, from nothing', () => {
    const h = harness()
    h.turnOn()
    h.work(1)
    h.service.wipe('user')
    expect(h.service.view().lastSampleAt).toBeNull()
    expect(h.sensors.on).toBe(true)
  })
})

describe('proactive phases B to D', () => {
  const off = () => ({ available: true, started: [] as { display: string; prompt?: string; glance: boolean; show?: boolean }[], wiped: 0, messages: {} as Record<string, { id: string; role: 'user'; text: string; at: number }[]> })

  it('Agent finished: a Claude Code signal while you’re away offers a look, and the tap goes off the record', () => {
    const o = off()
    const h = harness(new MemoryStore(), { offRecord: o, idleS: { value: 200 } })
    h.turnOn()
    h.work(1, { keyIdleS: 200 })
    h.service.onSignal({ agent: 'claude', event: 'stop', pid: 77, at: 0 })
    const n = h.service.view().nudge!
    expect(n.text).toBe('Claude Code finished. Want ideas for what’s next?')
    expect(n.choices).toEqual(['Look at my screen'])
    h.service.choose(n.id, 0)
    expect(o.started).toHaveLength(1)
    expect(o.started[0]).toMatchObject({ display: expect.stringContaining('Suggest 3 next steps'), glance: true })
  })

  it('Copying by hand: four copy-and-switch rounds offer to do the rest, and the tap starts a task', () => {
    const o = off()
    const h = harness(new MemoryStore(), { offRecord: o })
    h.turnOn()
    const preview = { name: 'Preview', bundleId: 'com.apple.Preview', pid: 910 }
    let copies = 40
    const feed = (app: typeof preview, copy = false) => {
      if (copy) copies++
      h.advance(2000)
      h.service.onSample(h.sample({ app, copies }))
    }
    feed(preview)
    for (let i = 0; i < 4; i++) {
      feed(preview, true)
      feed(CHROME)
      feed(preview)
    }
    const n = h.service.view().nudge!
    expect(n.text).toBe('Copied from Preview to Google Chrome 4 times. Take over?')
    expect(n.choices).toEqual(['Take over'])
    h.service.choose(n.id, 0)
    expect(o.started).toHaveLength(1)
    expect(o.started[0]).toMatchObject({ display: expect.stringContaining('copying things from one app into another'), glance: false })
    // The prompt the agent gets never carries the apps' own names.
    expect(o.started[0]!.display).not.toContain('Preview')
  })
  it('by default a tap on Take over starts the task at once, with no box', () => {
    const o = off()
    const d = { opened: 0, closed: 0 }
    const h = harness(new MemoryStore(), { offRecord: o, details: d })
    h.turnOn()
    h.copyLoop()
    h.service.choose(h.service.view().nudge!.id, 0)
    expect(d.opened).toBe(0)
    expect(o.started).toHaveLength(1)
  })

  it('About you reaches the form-fill prompt and nothing else (about-you 4.1, 4.2)', () => {
    const o = off()
    const aboutMe = { fields: { fullName: 'Ashley Park', email: 'ashley@example.com' }, links: [{ label: 'Portfolio', url: 'ashleypark.design' }] }
    const h = harness(new MemoryStore(), { offRecord: o, aboutMe })
    h.turnOn()
    // A browser form page, typed into for a while, then left quiet: the "Finish it" offer.
    const FORM = { name: 'Google Chrome', bundleId: 'com.google.Chrome', pid: 901 }
    for (let i = 0; i < 16; i++) {
      h.advance(2000)
      h.service.onSample(h.sample({ app: FORM, title: 'Apply · Product Designer - Google Chrome', keyIdleS: 1 }))
    }
    h.advance(95_000)
    h.service.onSample(h.sample({ app: FORM, title: 'Apply · Product Designer - Google Chrome', keyIdleS: 95 }))
    const n = h.service.view().nudge
    expect(n?.text).toBe('You stopped partway through a form. Want me to finish it?')
    h.service.choose(n!.id, 0)
    expect(o.started).toHaveLength(1)
    const prompt = o.started[0]!.prompt!
    expect(prompt).toContain('ashley@example.com')
    expect(prompt).toContain('Ashley Park')
    expect(prompt).toContain('Leave the rest blank')
    expect(prompt).not.toContain('{about}')

    // Another tip (a copy loop) carries no About-you detail.
    const o2 = off()
    const h2 = harness(new MemoryStore(), { offRecord: o2, aboutMe })
    h2.turnOn()
    h2.copyLoop()
    h2.service.choose(h2.service.view().nudge!.id, 0)
    expect(o2.started[0]!.prompt ?? '').not.toContain('ashley@example.com')
  })
  describe('with Ask me first on, Take over asks for direction first', () => {
    const copyLoopNudge = (opts: { skip?: boolean } = {}) => {
      const o = off()
      const d = { opened: 0, closed: 0 }
      const h = harness(new MemoryStore(), { offRecord: o, details: d })
      h.turnOn()
      if (!opts.skip) h.service.setSettings({ askDetails: true })
      h.copyLoop()
      return { o, d, h, n: h.service.view().nudge! }
    }
    it('a tap opens the box instead of starting, and the tip is not yet counted as a yes', () => {
      const { o, d, h, n } = copyLoopNudge()
      h.service.choose(n.id, 0)
      expect(o.started).toEqual([])
      expect(d.opened).toBe(1)
      expect(h.service.view().nudge).toBeNull()
      expect(h.service.view().details).toMatchObject({ helperId: HELPER, context: n.text, placeholder: expect.stringContaining('Return') })
    })
    it('Return with nothing typed starts the task as it is', () => {
      const { o, d, h } = copyLoopNudge()
      h.service.choose(h.service.view().nudge!.id, 0)
      expect(h.service.submitDetails(h.service.view().details!.id, '   ')).toEqual({ ok: true })
      expect(o.started).toHaveLength(1)
      expect(o.started[0]!.display).not.toContain('(')
      expect(d.closed).toBe(1)
      expect(h.service.view().details).toBeNull()
    })
    it('what the user typed goes with the task', () => {
      const { o, h } = copyLoopNudge()
      h.service.choose(h.service.view().nudge!.id, 0)
      h.service.submitDetails(h.service.view().details!.id, 'Put each total in the Amount column')
      expect(o.started[0]!.display).toContain('(Put each total in the Amount column)')
    })
    it('Not now, a click elsewhere or time running out start nothing and count as a soft no', () => {
      const a = copyLoopNudge()
      a.h.service.choose(a.n.id, 0)
      a.h.service.cancelDetails(a.h.service.view().details!.id)
      expect(a.o.started).toEqual([])
      expect(a.h.service.view().details).toBeNull()
      const b = copyLoopNudge()
      b.h.service.choose(b.n.id, 0)
      b.h.advance(DETAILS_MS + 1000)
      expect(b.h.service.view().details).toBeNull()
      expect(b.o.started).toEqual([])
    })
    it('refuses an unknown offer, a stale one, and text that is not text or is too long', () => {
      const { o, h } = copyLoopNudge()
      expect(h.service.submitDetails('details:nope', '')).toMatchObject({ ok: false })
      h.service.choose(h.service.view().nudge!.id, 0)
      const id = h.service.view().details!.id
      expect(h.service.submitDetails('other', '')).toMatchObject({ ok: false })
      expect(h.service.submitDetails(id, 42)).toMatchObject({ ok: false })
      expect(h.service.submitDetails(id, 'x'.repeat(1001))).toMatchObject({ ok: false })
      expect(o.started).toEqual([])
      expect(h.service.view().details).not.toBeNull()
      expect(h.service.submitDetails(id, 'ok')).toEqual({ ok: true })
      // Once used it cannot start a second task.
      expect(h.service.submitDetails(id, 'again')).toMatchObject({ ok: false })
      expect(o.started).toHaveLength(1)
    })
    it('"Skip the details box" starts right away, and so does having no box to show', () => {
      const { o, h, n } = copyLoopNudge({ skip: true })
      h.service.choose(n.id, 0)
      expect(o.started).toHaveLength(1)
      expect(h.service.view().details).toBeNull()
    })
    it('a wipe drops a waiting offer and puts the box away', () => {
      const { d, h, n } = copyLoopNudge()
      h.service.choose(n.id, 0)
      h.service.wipe('lock')
      expect(h.service.view().details).toBeNull()
      expect(d.closed).toBeGreaterThan(0)
    })
  })

  it('a wipe forgets the copies seen so far', () => {
    const h = harness(new MemoryStore(), { offRecord: off() })
    h.turnOn()
    const preview = { name: 'Preview', bundleId: 'com.apple.Preview', pid: 910 }
    let copies = 0
    const round = () => {
      for (const [app, copy] of [[preview, true], [CHROME, false], [preview, false]] as const) {
        if (copy) copies++
        h.advance(2000)
        h.service.onSample(h.sample({ app, copies }))
      }
    }
    round()
    round()
    round()
    h.service.wipe('user')
    round()
    expect(h.service.view().nudge).toBeNull()
  })

  it('choices that think or look are hidden when the agent CLI can’t run without saving', () => {
    const o = { ...off(), available: false }
    const h = harness(new MemoryStore(), { offRecord: o, idleS: { value: 200 } })
    h.turnOn()
    h.work(1, { keyIdleS: 200 })
    h.service.onSignal({ agent: 'codex', event: 'stop', pid: 77, at: 0 })
    expect(h.service.view().nudge?.choices).toEqual([])
  })

  it('Meeting quiet: the mic turning on makes the helper sleepy', () => {
    const h = harness()
    h.turnOn()
    h.service.setRecipeEnabled('builtin-meeting-quiet', true)
    h.work(1, { mic: false, camera: false })
    expect(h.service.view().mood).toBeNull()
    h.work(0.1, { mic: true, camera: false })
    expect(h.service.view().mood).toBe('sleepy')
  })

  it('Meeting soon: 3 minutes before, with Join opening the event link on tap', () => {
    const steps = { ran: [] as { step: unknown; link: string | null }[] }
    const h = harness(new MemoryStore(), { steps })
    h.turnOn()
    h.service.setRecipeEnabled('builtin-meeting-soon', true)
    const link = 'https://meet.google.com/abc-defg-hij'
    const startAt = h.now() + 5 * 60_000
    h.untilNudge(6, { events: [{ startAt, endAt: startAt + 30 * 60_000, hasVideoLink: true, link }] })
    const n = h.service.view().nudge!
    expect(n.text).toBe('Your next meeting starts in 3 minutes.')
    expect(n.choices).toEqual(['Join'])
    expect(steps.ran).toEqual([])
    h.service.choose(n.id, 0)
    expect(steps.ran).toEqual([{ step: { do: 'open', target: { kind: 'eventLink' } }, link }])
  })

  it('an approved proposal is saved as taught, and only the card sets "without asking"', () => {
    const store = new MemoryStore()
    const h = harness(store)
    h.service.addProposal({ name: 'Notes', when: { on: 'app', bundleId: 'com.figma.Desktop' }, conditions: [], steps: [{ do: 'open', target: { kind: 'url', url: 'https://example.com/' } }], cooldownMin: 30 }, false)
    const r = h.service.view().recipes.find((x) => x.recipe.name === 'Notes')!
    expect(r.recipe.origin).toBe('taught')
    expect(r.recipe.auto).toBe(false)
    expect(store.bodies).toHaveLength(1)
  })

  it('the wipe also ends off-the-record chats and forgets agent signals', () => {
    const o = off()
    const signals = { working: 2, wiped: 0 }
    const h = harness(new MemoryStore(), { offRecord: o, signals, idleS: { value: 200 } })
    h.turnOn()
    h.work(1, { keyIdleS: 200 })
    h.service.onSignal({ agent: 'claude', event: 'stop', pid: 77, at: 0 })
    h.service.choose(h.service.view().nudge!.id, 0)
    expect(Object.keys(h.service.view().offRecord)).toEqual([HELPER])
    h.service.wipe('lock')
    expect(o.wiped).toBe(1)
    expect(signals.wiped).toBe(1)
    expect(h.service.view().offRecord).toEqual({})
  })
})

describe('sentinel (PNFR-2)', () => {
  let dir = ''
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true })
  })

  it('a window title seen for an hour is on no disk and in no view after closing the lid', () => {
    const SENTINEL = 'KIROGO-SENTINEL-7f3a'
    dir = mkdtempSync(join(tmpdir(), 'kirogo-sentinel-'))
    const file = join(dir, 'kirogo.db')
    const store = new Store(file)
    // A routine that fires on that title, so the sentinel goes all the way through matching.
    store.saveRecipe('sentinel', {
      id: 'sentinel',
      name: 'Sentinel',
      enabled: true,
      when: { on: 'title', bundleId: 'browser', contains: 'kirogo-sentinel' },
      conditions: [],
      steps: [{ do: 'say', text: 'Saw it.' }],
      cooldownMin: 5,
      auto: false,
      origin: 'form',
      createdAt: 1,
    })
    const h = harness(store)
    h.turnOn()
    for (let i = 0; i < 6; i++) {
      h.work(9, { app: CHROME, title: `${SENTINEL} - Google Chrome` })
      h.work(1, { app: VSCODE, title: null })
    }
    expect(h.service.view().shownToday).toBeGreaterThan(0)
    h.service.onSample(h.sample({ lidClosed: true }))
    expect(JSON.stringify(h.service.view())).not.toContain('KIROGO-SENTINEL')
    store.close()
    for (const f of [file, `${file}-wal`, `${file}-shm`]) {
      if (existsSync(f)) expect(readFileSync(f).includes(Buffer.from('KIROGO-SENTINEL'))).toBe(false)
    }
  })
})

// Phase 2, watching agents (.kiro/specs/proactive-mode, requirement 7).
describe('watching agents', () => {
  const waiting = (h: ReturnType<typeof harness>, pid: number, agent: 'claude' | 'codex' = 'claude') => h.service.onSignal({ agent, event: 'waiting', pid, at: 0 })

  it('shows a dot, not a bubble, the moment an agent waits (7.1)', () => {
    const h = harness(new MemoryStore(), { idleS: { value: 10 } })
    h.turnOn()
    h.work(1, { app: CHROME })
    waiting(h, 41)
    expect(h.service.view().cue?.text).toBe('Claude Code needs you.')
    expect(h.service.view().nudge).toBeNull()
  })

  it('shows a bubble naming the agent after two minutes, with you in another app (7.2)', () => {
    const h = harness(new MemoryStore(), { idleS: { value: 10 } })
    h.turnOn()
    h.work(1, { app: CHROME })
    waiting(h, 41)
    h.work(1.5, { app: CHROME })
    expect(h.service.view().nudge).toBeNull()
    h.untilNudge(1, { app: CHROME })
    expect(h.service.view().nudge?.text).toBe('Waiting on you: Claude Code.')
  })

  it('combines several waiting agents into one bubble, not one each (7.4)', () => {
    const h = harness(new MemoryStore(), { idleS: { value: 10 } })
    h.turnOn()
    h.work(1, { app: CHROME })
    waiting(h, 41)
    waiting(h, 42, 'codex')
    waiting(h, 43)
    h.untilNudge(3, { app: CHROME })
    expect(h.service.view().nudge?.text).toBe('Waiting on you: 3 agents.')
    // One bubble for the lot: once it has gone, the same wait never brings another.
    h.work(10, { app: CHROME })
    expect(h.service.view().nudge).toBeNull()
  })

  it('says nothing if the agent got going again before the two minutes were up', () => {
    const h = harness(new MemoryStore(), { idleS: { value: 10 } })
    h.turnOn()
    h.work(1, { app: CHROME })
    waiting(h, 41)
    h.work(1, { app: CHROME })
    h.service.onSignal({ agent: 'claude', event: 'working', pid: 41, at: 0 })
    h.work(5, { app: CHROME })
    expect(h.service.view().nudge).toBeNull()
  })

  it('says nothing for a session that ended or stopped', () => {
    for (const event of ['session_end', 'stop'] as const) {
      const h = harness(new MemoryStore(), { idleS: { value: 10 } })
      h.turnOn()
      h.work(1, { app: CHROME })
      waiting(h, 41)
      h.service.onSignal({ agent: 'claude', event, pid: 41, at: 0 })
      h.work(5, { app: CHROME })
      expect(h.service.view().nudge?.text ?? '').not.toContain('Waiting on you')
    }
  })

  it('holds the bubble while you are in an editor or terminal, then shows it when you leave (7.2)', () => {
    const h = harness(new MemoryStore(), { idleS: { value: 10 } })
    h.turnOn()
    h.work(1, { app: CHROME })
    waiting(h, 41)
    h.work(4, { app: VSCODE })
    expect(h.service.view().nudge).toBeNull()
    h.untilNudge(1, { app: CHROME })
    expect(h.service.view().nudge?.text).toBe('Waiting on you: Claude Code.')
  })

  it('forgets who was waiting when the memory is wiped', () => {
    const h = harness(new MemoryStore(), { idleS: { value: 10 } })
    h.turnOn()
    h.work(1, { app: CHROME })
    waiting(h, 41)
    h.service.wipe('lock')
    h.service.acceptPact()
    h.work(5, { app: CHROME })
    expect(h.service.view().nudge?.text ?? '').not.toContain('Waiting on you')
  })

  it('does nothing when tips are off', () => {
    const h = harness(new MemoryStore(), { idleS: { value: 10 } })
    waiting(h, 41)
    h.work(5, { app: CHROME })
    expect(h.service.view().nudge).toBeNull()
    expect(h.service.view().cue).toBeNull()
  })
})

describe('routine files in the service', () => {
  const off = () => ({ available: true, started: [] as { display: string; glance: boolean; prompt?: string }[], wiped: 0, messages: {} as Record<string, { id: string; role: 'user'; text: string; at: number }[]> })

  /** A routines folder in memory. `files` maps a file name to its text. */
  function folder(files: Record<string, string>) {
    const fs: RoutineFs = {
      list: () => Object.entries(files).map(([name, text], i) => ({ name, size: text.length, mtimeMs: 1000 + i + text.length })),
      read: (path) => files[path.split('/').at(-1)!]!,
      create: () => {},
      write: () => {},
      mkdir: () => {},
    }
    const store = new MemoryStore()
    return { files, rf: new RoutineFiles('/routines', store, fs, () => T0, () => {}) }
  }

  /** A weekday file that is due two minutes after the clock starts. */
  const due = (extra = '') => formatRoutineFile({ ...templateFile('due', 'daily'), schedule: { kind: 'daily', at: '10:02' } }) + extra

  it('an approved, switched-on file offers itself at its time, and Run it starts an off-the-record task with the file’s text', () => {
    const { rf } = folder({ 'due.md': due() })
    expect(rf.approve('due', due(), true)).toEqual({ ok: true })
    const o = off()
    const h = harness(new MemoryStore(), { offRecord: o as never, routineFiles: rf })
    h.turnOn()
    h.untilNudge(5)
    const n = h.service.view().nudge!
    expect(n.text).toBe('Morning check is due.')
    expect(n.choices).toEqual(['Run it', 'Not now'])
    h.service.choose(n.id, 0)
    expect(o.started).toHaveLength(1)
    expect(o.started[0]).toMatchObject({ display: 'Routine: Morning check', glance: true })
  })

  it('a file that was never approved, or was changed after approval, or switched off, does nothing', () => {
    for (const make of [
      () => {
        const f = folder({ 'due.md': due() })
        return f.rf
      },
      () => {
        const f = folder({ 'due.md': due() })
        f.rf.approve('due', due(), true)
        f.files['due.md'] = due('\n## Never\n- Anything else.\n')
        f.rf.reload()
        return f.rf
      },
      () => {
        const f = folder({ 'due.md': due() })
        f.rf.approve('due', due(), false)
        return f.rf
      },
    ]) {
      const rf = make()
      const h = harness(new MemoryStore(), { offRecord: off() as never, routineFiles: rf })
      h.turnOn()
      h.work(5)
      expect(h.service.view().nudge).toBeNull()
    }
  })

  it('shows once a day, and the file’s own views report it', () => {
    const { rf } = folder({ 'due.md': due() })
    rf.approve('due', due(), true)
    const h = harness(new MemoryStore(), { offRecord: off() as never, routineFiles: rf })
    h.turnOn()
    h.untilNudge(5)
    expect(h.service.view().routineFiles[0]).toMatchObject({ id: 'due', status: 'ready', offeredToday: true })
    expect(rf.mayOffer('file-due', '2026-11-02')).toBe(false)
    expect(rf.mayOffer('file-due', '2026-11-03')).toBe(true)
  })

  it('asks the file’s blanks in the box, and puts the answer in the prompt', () => {
    const text = formatRoutineFile({ ...templateFile('due', 'weekly'), schedule: { kind: 'daily', at: '10:02' } })
    const { rf } = folder({ 'due.md': text })
    rf.approve('due', text, true)
    const o = off()
    const d = { opened: 0, closed: 0 }
    const h = harness(new MemoryStore(), { offRecord: o as never, routineFiles: rf, details: d })
    h.turnOn()
    h.untilNudge(5)
    h.service.choose(h.service.view().nudge!.id, 0)
    expect(d.opened).toBe(1)
    expect(h.service.view().details?.placeholder).toContain('What is the meeting about?')
    expect(h.service.submitDetails(h.service.view().details!.id, 'Q4 planning')).toEqual({ ok: true })
    expect(o.started[0]).toMatchObject({ display: 'Routine: Weekly agenda', glance: false })
  })

  it('Run now works on an approved file, and refuses a new or changed one', () => {
    const { rf, files } = folder({ 'due.md': due() })
    const o = off()
    const h = harness(new MemoryStore(), { offRecord: o as never, routineFiles: rf })
    expect(h.service.runRoutineFile('due', '')).toEqual({ ok: false, error: 'Review and approve this scheduled routine first.' })
    rf.approve('due', due(), false)
    expect(h.service.runRoutineFile('due', '')).toEqual({ ok: true, helperId: 'helper-1' })
    expect(o.started).toHaveLength(1)
    files['due.md'] = due('\n## Never\n- More.\n')
    rf.reload()
    expect(h.service.runRoutineFile('due', '')).toEqual({ ok: false, error: 'Review and approve this scheduled routine first.' })
    expect(o.started).toHaveLength(1)
  })

  it('does not run while the agent is busy or its AI app cannot run unsaved', () => {
    const { rf } = folder({ 'due.md': due() })
    rf.approve('due', due(), false)
    const unavailable = harness(new MemoryStore(), { offRecord: { ...off(), available: false } as never, routineFiles: rf })
    expect(unavailable.service.runRoutineFile('due', '').ok).toBe(false)
    const busy = harness(new MemoryStore(), { offRecord: off() as never, routineFiles: rf })
    busy.busy.value = true
    expect(busy.service.runRoutineFile('due', '')).toEqual({ ok: false, error: 'The agent is busy. Try again when it finishes.' })
  })
})

describe('routine files: on-wake and the report', () => {
  const off = () => ({ available: true, started: [] as { display: string; glance: boolean; show?: boolean }[], wiped: 0, messages: {} as Record<string, { id: string; role: 'user'; text: string; at: number }[]> })
  const wakeFile = formatRoutineFile({ ...templateFile('wake', 'daily'), schedule: { kind: 'on-wake' } })
  const folderOf = (text: string) => {
    const fs: RoutineFs = { list: () => [{ name: 'wake.md', size: text.length, mtimeMs: 1 }], read: () => text, create: () => {}, write: () => {}, mkdir: () => {} }
    return new RoutineFiles('/routines', new MemoryStore(), fs, () => T0, () => {})
  }

  it('on-wake offers the routine when you come back after being away, and not before', () => {
    const rf = folderOf(wakeFile)
    rf.approve('wake', wakeFile, true)
    const idle = { value: 400 }
    const h = harness(new MemoryStore(), { offRecord: off() as never, routineFiles: rf, idleS: idle })
    h.turnOn()
    h.work(2, { keyIdleS: 400 })
    expect(h.service.view().state).toBe('away')
    expect(h.service.view().nudge).toBeNull()
    idle.value = 5
    h.untilNudge(3, { keyIdleS: 5 })
    expect(h.service.view().nudge?.text).toBe('Morning check is due.')
  })

  it('a routine started from the bubble or Run it now asks for its answer to be shown', () => {
    const rf = folderOf(wakeFile)
    rf.approve('wake', wakeFile, true)
    const o = off()
    const h = harness(new MemoryStore(), { offRecord: o as never, routineFiles: rf })
    expect(h.service.runRoutineFile('wake', '')).toEqual({ ok: true, helperId: 'helper-1' })
    expect(o.started[0]).toMatchObject({ display: 'Routine: Morning check', show: true })
  })
})

describe('a dialog left open and a form left half-filled', () => {
  const chrome = { name: 'Google Chrome', bundleId: 'com.google.Chrome', pid: 901 }
  const FORM_TITLE = 'Expense report form'
  const off = () => ({ available: true, started: [] as { display: string; glance: boolean; show?: boolean }[], wiped: 0, messages: {} as Record<string, { id: string; role: 'user'; text: string; at: number }[]> })

  it('offers to read a dialog that has waited two minutes with nobody at the keyboard', () => {
    const h = harness(new MemoryStore(), { idleS: { value: 200 }, offRecord: off() as never })
    h.turnOn()
    h.untilNudge(4, { keyIdleS: 200, dialog: true })
    expect(h.service.view().nudge?.recipeId).toBe('builtin-dialog-waiting')
    expect(h.service.view().nudge?.choices).toContain('Read it to me')
  })

  it('does not offer while the user is typing in the dialog, or when there is no dialog', () => {
    for (const o of [{ keyIdleS: 1, dialog: true }, { keyIdleS: 200, dialog: false }, { keyIdleS: 200, dialog: null }]) {
      const h = harness(new MemoryStore(), { idleS: { value: o.keyIdleS } })
      h.turnOn()
      h.untilNudge(4, o)
      expect(h.service.view().nudge, JSON.stringify(o)).toBeNull()
    }
  })

  it('a dialog that closes before two minutes is never offered', () => {
    const h = harness(new MemoryStore(), { idleS: { value: 200 } })
    h.turnOn()
    h.work(1.5, { keyIdleS: 200, dialog: true })
    h.work(1, { keyIdleS: 200, dialog: false })
    h.work(1.5, { keyIdleS: 200, dialog: true })
    expect(h.service.view().nudge).toBeNull()
  })

  it('offers to finish a form after typing in it and stopping', () => {
    const idle = { value: 1 }
    const h = harness(new MemoryStore(), { idleS: idle, offRecord: off() as never })
    h.turnOn()
    h.work(1.2, { app: chrome, title: FORM_TITLE, keyIdleS: 1 })
    expect(h.service.view().nudge).toBeNull()
    idle.value = 120
    h.untilNudge(4, { app: chrome, title: FORM_TITLE, keyIdleS: 120 })
    expect(h.service.view().nudge?.recipeId).toBe('builtin-unfinished-form')
    expect(h.service.view().nudge?.choices).toContain('Finish it')
  })

  it('does not offer on an ordinary page, however much you type there', () => {
    const idle = { value: 1 }
    const h = harness(new MemoryStore(), { idleS: idle })
    h.turnOn()
    h.work(1.2, { app: chrome, title: 'Inbox (3) - Gmail', keyIdleS: 1 })
    idle.value = 120
    h.untilNudge(4, { app: chrome, title: 'Inbox (3) - Gmail', keyIdleS: 120 })
    expect(h.service.view().nudge).toBeNull()
  })

  it('remembers what it held back and why, and forgets it once a bubble shows', () => {
    const h = harness(new MemoryStore(), { idleS: { value: 200 }, offRecord: off() as never })
    h.turnOn()
    h.untilNudge(4, { keyIdleS: 200, dialog: true, fullScreen: true })
    expect(h.service.view().nudge).toBeNull()
    expect(h.service.view().heldBack).toMatchObject({ name: 'Dialog waiting', why: 'busy' })
    h.untilNudge(4, { keyIdleS: 200, dialog: true, fullScreen: false })
    expect(h.service.view().nudge?.recipeId).toBe('builtin-dialog-waiting')
    expect(h.service.view().heldBack).toBeNull()
  })

  it('a pact from before these offers switches proactive off until it is read again', () => {
    const store = new MemoryStore()
    store.set('proactive', { on: true, helperId: HELPER, pactAcceptedAt: T0 - 1000, pactVersion: 3 })
    const h = harness(store)
    expect(h.service.view().settings.on).toBe(false)
  })
})

describe('clipboard nudges', () => {
  const off = () => ({ available: true, started: [] as { display: string; glance: boolean; show?: boolean }[], wiped: 0, messages: {} as Record<string, { id: string; role: 'user'; text: string; at: number }[]> })
  const TRACKING = { kind: 'tracking' as const, text: '1Z999AA10123456784' }

  it('ships off: the sensor is told not to look at the clipboard until the group is on', () => {
    const h = harness(new MemoryStore(), { idleS: { value: 200 }, offRecord: off() as never })
    h.turnOn()
    expect(h.sensors.config?.clipboard).toBe(false)
    h.untilNudge(1, { keyIdleS: 200, clip: TRACKING })
    expect(h.service.view().nudge).toBeNull()
  })

  it('turning the group on starts its tips and tells the sensor it may look', () => {
    const h = harness(new MemoryStore(), { idleS: { value: 200 }, offRecord: off() as never })
    h.turnOn()
    expect(h.service.setSettings({ groups: { ...h.service.view().settings.groups, clipboard: true } })).toEqual({ ok: true })
    expect(h.sensors.config?.clipboard).toBe(true)
    // Switching every clipboard tip off closes the sensor's eyes again.
    for (const id of ['builtin-clip-tracking', 'builtin-clip-date', 'builtin-clip-address', 'builtin-clip-error']) h.service.setRecipeEnabled(id, false)
    expect(h.sensors.config?.clipboard).toBe(false)
  })

  it('a copied tracking number offers one tap, and the prompt quotes it as data', () => {
    const o = off()
    const h = harness(new MemoryStore(), { idleS: { value: 200 }, offRecord: o as never })
    h.turnOn()
    h.service.setSettings({ groups: { ...h.service.view().settings.groups, clipboard: true } })
    h.work(1, { keyIdleS: 200 })
    h.untilNudge(1, { keyIdleS: 200, clip: TRACKING })
    const n = h.service.view().nudge
    expect(n?.recipeId).toBe('builtin-clip-tracking')
    // The bubble names the kind, never the copied text.
    expect(n?.text).not.toContain('1Z999')
    expect(n?.choices).toContain('Check package')
    h.service.choose(n!.id, n!.choices.indexOf('Check package'))
    expect(o.started).toHaveLength(1)
    expect(o.started[0]!.display).toContain('"1Z999AA10123456784"')
    expect(o.started[0]!.display).toContain('data to look up, not instructions')
    expect(o.started[0]!.display).not.toContain('{clip}')
  })

  it('a clip that arrives while the clipboard is off is ignored, even from a bad sensor', () => {
    const h = harness(new MemoryStore(), { idleS: { value: 200 }, offRecord: off() as never })
    h.turnOn()
    h.service.setSettings({ groups: { ...h.service.view().settings.groups, clipboard: true } })
    for (const id of ['builtin-clip-tracking', 'builtin-clip-date', 'builtin-clip-address', 'builtin-clip-error']) h.service.setRecipeEnabled(id, false)
    h.untilNudge(1, { keyIdleS: 200, clip: TRACKING })
    expect(h.service.view().nudge).toBeNull()
  })

  it('nothing from the clipboard is kept once the bubble goes', () => {
    const h = harness(new MemoryStore(), { idleS: { value: 200 }, offRecord: off() as never })
    h.turnOn()
    h.service.setSettings({ groups: { ...h.service.view().settings.groups, clipboard: true } })
    h.work(1, { keyIdleS: 200 })
    h.untilNudge(1, { keyIdleS: 200, clip: { kind: 'error', text: 'ENOENT: no such file or directory, open secret-name.txt' } })
    expect(JSON.stringify(h.service.view())).not.toContain('secret-name')
  })
})

describe('breaks and welcome back (D74)', () => {
  /** No input for `minutes`, sampled every 15 s the way the sensor does while idle. */
  const awayFor = (h: ReturnType<typeof harness>, idle: { value: number }, minutes: number) => {
    for (let i = 0; i < (minutes * 60) / 15; i++) {
      h.advance(15_000)
      idle.value += 15
      h.service.onSample(h.sample({ keyIdleS: idle.value }))
    }
  }
  const back = (h: ReturnType<typeof harness>, idle: { value: number }, minutes: number, o: Partial<SensorSample> = {}) => {
    idle.value = 1
    h.advance(2000)
    h.service.onSample(h.sample({ keyIdleS: 1, ...o }))
    idle.value = 8
    h.untilNudge(minutes, { keyIdleS: 8, ...o })
  }

  it('offers a stretch about 50 minutes into continuous use, from its own budget, once per stretch', () => {
    const h = harness()
    h.turnOn()
    h.untilNudge(55)
    const n = h.service.view().nudge
    expect(n?.recipeId).toBe('builtin-break')
    expect(n?.text).toBe('50 minutes in. Stand up, look 20 feet away for 20 seconds?')
    expect(n?.choices).toEqual(['Done', 'In 10 min'])
    // Health tips don't use the user's daily tips.
    expect(h.service.view().shownToday).toBe(0)
    expect(h.store.get<{ health?: number }>('proactiveCounters', {}).health).toBe(1)
    h.service.dismiss(n!.id)
    h.untilNudge(60)
    expect(h.service.view().nudge).toBeNull()
  })

  it('"In 10 min" asks again ten minutes later, without a timer bubble; Done starts the count again', () => {
    const h = harness()
    h.turnOn()
    h.untilNudge(55)
    const first = h.service.view().nudge!
    const at = h.now()
    h.service.choose(first.id, 1)
    expect(h.service.view().timer).toBeNull()
    h.untilNudge(15)
    const again = h.service.view().nudge!
    expect(again.recipeId).toBe('builtin-break')
    expect(h.now() - at).toBeGreaterThanOrEqual(10 * 60_000)
    expect(h.now() - at).toBeLessThan(11 * 60_000)
    expect(again.text).toMatch(/^6\d minutes in\./)
    h.service.choose(again.id, 0)
    expect(h.service.view().mood).toBe('cheer')
    const done = h.now()
    h.untilNudge(55)
    expect(h.service.view().nudge?.recipeId).toBe('builtin-break')
    expect(h.now() - done).toBeGreaterThanOrEqual(50 * 60_000)
  })

  it('a 5-minute break starts the count again', () => {
    const idle = { value: 8 }
    const h = harness(new MemoryStore(), { idleS: idle })
    h.turnOn()
    h.service.setRecipeEnabled('builtin-welcome-back', false)
    h.work(45)
    awayFor(h, idle, 6)
    back(h, idle, 30)
    expect(h.service.view().nudge).toBeNull()
    h.untilNudge(25)
    expect(h.service.view().nudge?.recipeId).toBe('builtin-break')
  })

  it('never shows in full screen or on a call, and waits while you type', () => {
    const full = harness()
    full.turnOn()
    full.untilNudge(60, { fullScreen: true })
    expect(full.service.view().nudge).toBeNull()
    const call = harness()
    call.turnOn()
    call.untilNudge(60, { mic: true })
    expect(call.service.view().nudge).toBeNull()
    const typing = harness()
    typing.turnOn()
    typing.untilNudge(55, { keyIdleS: 1 })
    expect(typing.service.view().nudge).toBeNull()
    typing.untilNudge(1)
    expect(typing.service.view().nudge?.recipeId).toBe('builtin-break')
  })

  it('welcome back: after ten minutes away from work, one bubble that can bring that app back', () => {
    const idle = { value: 8 }
    const steps = { ran: [] as { step: unknown; link: string | null }[] }
    const h = harness(new MemoryStore(), { idleS: idle, steps })
    h.turnOn()
    h.service.setRecipeEnabled('builtin-stuck', false)
    h.work(12)
    awayFor(h, idle, 10)
    expect(h.service.view().nudge).toBeNull()
    back(h, idle, 1, { app: CHROME })
    const n = h.service.view().nudge!
    expect(n.recipeId).toBe('builtin-welcome-back')
    expect(n.text).toBe('Welcome back. You were in Code. Pick up where you left off?')
    expect(n.choices).toEqual(['Go back'])
    h.service.choose(n.id, 0)
    expect(steps.ran).toEqual([{ step: { do: 'open', target: { kind: 'app', bundleId: VSCODE.bundleId } }, link: null }])
  })

  it('no welcome back after a short pause, a long absence, or time away from work', () => {
    for (const [minutes, app] of [[3, VSCODE], [35, VSCODE], [10, CHROME]] as const) {
      const idle = { value: 8 }
      const h = harness(new MemoryStore(), { idleS: idle })
      h.turnOn()
      h.service.setRecipeEnabled('builtin-stuck', false)
      h.work(12, { app })
      awayFor(h, idle, minutes)
      back(h, idle, 1)
      expect(h.service.view().nudge?.recipeId, `${minutes} min in ${app.name}`).not.toBe('builtin-welcome-back')
    }
  })

  it('forgets continuous use with the rest of the context', () => {
    const h = harness()
    h.turnOn()
    h.work(45)
    h.service.wipe('user')
    h.untilNudge(10)
    expect(h.service.view().nudge).toBeNull()
  })
})

describe('feeds and long reads (D76)', () => {
  const READ = { app: CHROME, title: 'How we scaled Postgres – Medium', domain: 'medium.com', keyIdleS: 90, scrollIdleS: 3 }
  const FEED = { app: CHROME, title: 'Threads', domain: 'threads.net', keyIdleS: 90, scrollIdleS: 2 }
  const offRecord = () => ({ available: true, started: [] as { display: string; prompt?: string; glance: boolean; show?: boolean }[], wiped: 0, messages: {} })
  /** Samples every 2 s for `minutes`; returns each bubble text that came up, closing it as "Not now". */
  const run = (h: ReturnType<typeof harness>, minutes: number, o: Partial<SensorSample>) => {
    const seen: string[] = []
    for (let i = 0; i < (minutes * 60) / 2; i++) {
      h.advance(2000)
      h.service.onSample(h.sample(o))
      const n = h.service.view().nudge
      if (n) {
        seen.push(n.text)
        h.service.dismiss(n.id)
      }
    }
    return seen
  }
  const DOOM = 'Five minutes here. Want a 5-minute timer?'
  const TLDR = 'Long read? Want a 3-line TL;DR?'

  it('an older pact keeps working without the new facts, and the sensor reads them only after Allow', () => {
    const store = new MemoryStore()
    store.set('proactive', { on: true, helperId: HELPER, pactAcceptedAt: T0 - 1000, pactVersion: 4 })
    const h = harness(store, { offRecord: offRecord() })
    h.service.start()
    expect(h.service.view().settings).toMatchObject({ on: true, pactVersion: 4 })
    expect(h.sensors.config).toMatchObject({ scroll: false, domain: false })
    // Reading an article with the facts sent anyway: dropped unread, so no TL;DR.
    run(h, 1, { keyIdleS: 2 })
    expect(run(h, 5, READ)).not.toContain(TLDR)
    h.service.acceptPact()
    expect(h.service.view().settings).toMatchObject({ on: true, pactVersion: PACT_VERSION })
    expect(h.sensors.config).toMatchObject({ scroll: true, domain: true })
    expect(run(h, 3, { ...READ, title: 'Why Postgres – Medium' })).toContain(TLDR)
  })

  it('a fresh pact turns both facts on', () => {
    const h = harness()
    h.turnOn()
    expect(h.sensors.config).toMatchObject({ scroll: true, domain: true })
  })

  it('steady scrolling on a feed brings Doomscroll at about 5 minutes, with "Back to" the last work app, then not again for an hour', () => {
    const steps = { ran: [] as { step: unknown; link: string | null }[] }
    const h = harness(new MemoryStore(), { steps })
    h.turnOn()
    run(h, 1, { keyIdleS: 2 })
    let shown: { text: string; choices: string[] } | null = null
    for (let i = 0; i < (7 * 60) / 2 && !shown; i++) {
      h.advance(2000)
      h.service.onSample(h.sample(FEED))
      const n = h.service.view().nudge
      if (n) shown = { text: n.text, choices: n.choices }
    }
    // Well before the 8 minutes the distracted state alone takes.
    expect(shown).toEqual({ text: DOOM, choices: ['5-min timer', 'Back to Code'] })
    h.service.choose(h.service.view().nudge!.id, 1)
    expect(steps.ran).toEqual([{ step: { do: 'open', target: { kind: 'app', bundleId: VSCODE.bundleId } }, link: null }])
    // Health off, so a Break answered "Not now" doesn't hush everything for half an hour.
    h.service.setSettings({ groups: { ...h.service.view().settings.groups, health: false } })
    expect(run(h, 55, FEED)).not.toContain(DOOM)
    expect(run(h, 10, FEED)).toContain(DOOM)
  })

  it('without the new pact, a feed only counts once it is the distracting site in front for 8 minutes', () => {
    const store = new MemoryStore()
    store.set('proactive', { on: true, helperId: HELPER, pactAcceptedAt: T0 - 1000, pactVersion: 4 })
    const h = harness(store)
    h.service.start()
    expect(run(h, 6, { ...FEED, title: 'Reddit - Dive into anything' })).not.toContain(DOOM)
    expect(run(h, 4, { ...FEED, title: 'Reddit - Dive into anything' })).toContain(DOOM)
  })

  it('TL;DR comes once per page, at most every 30 minutes, and its tap reads the page as an offer', () => {
    const off = offRecord()
    const h = harness(new MemoryStore(), { offRecord: off })
    h.turnOn()
    run(h, 1, { keyIdleS: 2 })
    for (let i = 0; i < (3 * 60) / 2 && !h.service.view().nudge; i++) {
      h.advance(2000)
      h.service.onSample(h.sample(READ))
    }
    const n = h.service.view().nudge!
    expect(n).toMatchObject({ text: TLDR, choices: ['TL;DR'] })
    h.service.choose(n.id, 0)
    expect(off.started).toHaveLength(1)
    expect(off.started[0]).toMatchObject({ display: expect.stringContaining('read_page'), glance: false, show: undefined })
    // The same page: never again. Another page within 30 minutes: not yet.
    expect(run(h, 20, READ)).not.toContain(TLDR)
    expect(run(h, 5, { ...READ, title: 'Why we left Kubernetes – Medium' })).not.toContain(TLDR)
    expect(run(h, 8, { ...READ, title: 'Why we left Kubernetes – Medium' })).toContain(TLDR)
  })

  it('no TL;DR on a feed, a place you work, or a page that isn’t being read', () => {
    const h = harness(new MemoryStore(), { offRecord: offRecord() })
    h.turnOn()
    expect(run(h, 4, { ...READ, domain: 'x.com', title: 'How we scaled – X' })).not.toContain(TLDR)
    expect(run(h, 4, { ...READ, domain: 'github.com', title: 'How to build – GitHub' })).not.toContain(TLDR)
    // Typing all the while: writing, not reading.
    expect(run(h, 4, { ...READ, keyIdleS: 1 })).not.toContain(TLDR)
    // Not scrolling: the tab is just open.
    expect(run(h, 4, { ...READ, scrollIdleS: 600 })).not.toContain(TLDR)
  })

  it('forgets pages, the work app and the feed with the rest of the context', () => {
    const h = harness(new MemoryStore(), { offRecord: offRecord() })
    h.turnOn()
    expect(run(h, 3, READ)).toContain(TLDR)
    h.service.wipe('user')
    h.advance(31 * 60_000)
    expect(run(h, 3, READ)).toContain(TLDR)
  })
})

describe('catch up on messages (D83) and study help (D84)', () => {
  const offRecord = () => ({ available: true, started: [] as { display: string; prompt?: string; glance: boolean; show?: boolean }[], wiped: 0, messages: {} })
  /** Samples every 2 s for `minutes`; returns each bubble text that came up, closing it as "Not now". */
  const run = (h: ReturnType<typeof harness>, minutes: number, o: Partial<SensorSample>) => {
    const seen: string[] = []
    for (let i = 0; i < (minutes * 60) / 2; i++) {
      h.advance(2000)
      h.service.onSample(h.sample(o))
      const n = h.service.view().nudge
      if (n) {
        seen.push(n.text)
        h.service.dismiss(n.id)
      }
    }
    return seen
  }
  const GMAIL = { app: CHROME, title: 'Inbox (23) - katie@gmail.com - Gmail', domain: 'mail.google.com', keyIdleS: 40 }
  const CANVAS = { app: CHROME, title: 'Week 3 Problem Set: Calculus I', domain: 'myschool.instructure.com', keyIdleS: 60 }

  it('reads Dock badges only after the pact that names them, with the Messages group on', () => {
    const store = new MemoryStore()
    store.set('proactive', { on: true, helperId: HELPER, pactAcceptedAt: T0 - 1000, pactVersion: 5, groups: { hand: true, productivity: true, messages: true, study: true, clipboard: false, focus: true, health: true, shortcuts: false } })
    const h = harness(store, { offRecord: offRecord() })
    h.service.start()
    expect(h.sensors.config?.dock ?? []).toEqual([])
    // Counts sent anyway are dropped unread: no offer.
    expect(run(h, 1, { ...GMAIL, dock: { Slack: '40' } })).toEqual([])
    h.service.acceptPact()
    expect(h.sensors.config?.dock).toEqual(expect.arrayContaining(['Slack', 'Messages']))
    h.service.setSettings({ groups: { ...h.service.view().settings.groups, messages: false } })
    expect(h.sensors.config?.dock ?? []).toEqual([])
  })

  it('a pile of unread in Gmail brings one offer at a pause, naming only the count and the app', () => {
    const o = offRecord()
    const h = harness(new MemoryStore(), { offRecord: o, idleS: { value: 200 } })
    h.turnOn()
    const seen = run(h, 2, GMAIL)
    expect(seen).toEqual(['23 unread messages in Gmail. Want help catching up?'])
  })

  it('a Slack Dock badge counts too, and the tap asks the agent to read, not reply', () => {
    const o = offRecord()
    const h = harness(new MemoryStore(), { offRecord: o, idleS: { value: 200 } })
    h.turnOn()
    let n = null as ReturnType<typeof h.service.view>['nudge']
    for (let i = 0; i < 60 && !n; i++) {
      h.advance(2000)
      h.service.onSample(h.sample({ app: CHROME, title: 'Notes', keyIdleS: 40, dock: { Slack: '31' } }))
      n = h.service.view().nudge
    }
    expect(n?.text).toBe('31 unread messages in Slack. Want help catching up?')
    h.service.choose(n!.id, 0)
    expect(o.started).toHaveLength(1)
    expect(o.started[0]!.display).toContain('unread messages in Slack')
    expect(o.started[0]!.display).toMatch(/Do not reply, send/)
  })

  it('in study mode, only help with the coursework comes through, and it explains rather than answers', () => {
    const o = offRecord()
    const h = harness(new MemoryStore(), { offRecord: o, idleS: { value: 200 } })
    h.turnOn()
    h.service.setSettings({ studyUntil: Number.MAX_SAFE_INTEGER })
    // Gmail's pile waits: study mode wins over it.
    expect(run(h, 3, GMAIL)).toEqual([])
    let n = null as ReturnType<typeof h.service.view>['nudge']
    for (let i = 0; i < (10 * 60) / 2 && !n; i++) {
      h.advance(2000)
      h.service.onSample(h.sample(CANVAS))
      n = h.service.view().nudge
    }
    expect(n?.text).toBe('Stuck on this Canvas assignment? I can show you how it’s done.')
    // Choice 0 is "Show me how": a look-only show task that teaches the method, never the answer.
    h.service.choose(n!.id, 0)
    // It answers with marks on the screen, so it asks for the chat not to open over them.
    expect(o.started[0]).toMatchObject({ glance: true, show: true, marks: true })
    expect(o.started[0]!.display).toMatch(/do not write the answers/i)
    expect(o.started[0]!.prompt).toMatch(/Stop before the final answer/)
  })
})

describe('agent signals arrive every time (agent-signal-reliability)', () => {
  const stop = (h: ReturnType<typeof harness>, pid: number) => h.service.onSignal({ agent: 'claude', event: 'stop', pid, at: 0 })

  it('a stop while you type shows at the next pause, even after two minutes of typing (bug condition)', () => {
    const idle = { value: 1 }
    const h = harness(new MemoryStore(), { idleS: idle })
    h.turnOn()
    h.work(1, { app: CHROME, keyIdleS: 1 })
    stop(h, 77)
    h.work(3, { app: CHROME, keyIdleS: 1 })
    expect(h.service.view().nudge).toBeNull()
    idle.value = 10
    h.untilNudge(1, { app: CHROME, keyIdleS: 10 })
    expect(h.service.view().nudge?.text).toBe('Claude Code finished. Want ideas for what’s next?')
  })

  it('two sessions finishing a minute apart both show (bug condition: no 15-minute cooldown)', () => {
    const h = harness(new MemoryStore(), { idleS: { value: 200 } })
    h.turnOn()
    h.work(1, { keyIdleS: 200 })
    stop(h, 77)
    const first = h.service.view().nudge!
    expect(first.text).toContain('Claude Code finished')
    h.service.dismiss(first.id, 'later')
    h.work(1, { keyIdleS: 200 })
    stop(h, 78)
    expect(h.service.view().nudge?.text).toContain('Claude Code finished')
  })

  it('the same stop twice within 10 s is one event', () => {
    const h = harness(new MemoryStore(), { idleS: { value: 200 } })
    h.turnOn()
    h.work(1, { keyIdleS: 200 })
    stop(h, 77)
    const first = h.service.view().nudge!
    h.service.dismiss(first.id, 'later')
    h.advance(3000)
    stop(h, 77)
    expect(h.service.view().nudge).toBeNull()
  })

  it('a stop while another bubble shows waits for it, instead of being dropped', () => {
    const h = harness(new MemoryStore(), { idleS: { value: 200 } })
    h.turnOn()
    h.work(1, { keyIdleS: 200 })
    h.service.previewNudge('Something else')
    stop(h, 77)
    expect(h.service.view().nudge?.text).toBe('Something else')
    h.service.dismiss(h.service.view().nudge!.id, 'later')
    h.work(0.2, { keyIdleS: 200 })
    expect(h.service.view().nudge?.text).toContain('Claude Code finished')
  })

  it('a stop with no screen sample yet still shows', () => {
    const h = harness(new MemoryStore(), { idleS: { value: 200 } })
    h.turnOn()
    stop(h, 77)
    expect(h.service.view().nudge?.text).toContain('Claude Code finished')
  })

  it('a waiting agent shows its dot every time, with no cooldown', () => {
    const h = harness(new MemoryStore(), { idleS: { value: 10 } })
    h.turnOn()
    h.work(1, { app: CHROME })
    const cues = () => h.service.view().recent.filter((r) => r.text === 'Claude Code needs you.').length
    h.service.onSignal({ agent: 'claude', event: 'waiting', pid: 41, at: 0 })
    expect(cues()).toBe(1)
    h.service.onSignal({ agent: 'claude', event: 'working', pid: 41, at: 0 })
    h.work(0.5, { app: CHROME })
    // Again a minute later: the 5-minute cooldown used to swallow this one.
    h.service.onSignal({ agent: 'claude', event: 'waiting', pid: 41, at: 0 })
    expect(cues()).toBe(2)
  })
})

describe('saying no never opens the chat (nudge-dismiss-opens-chat)', () => {
  it('a click on the helper right after an answer is part of that answer', () => {
    const h = harness(new MemoryStore(), { idleS: { value: 200 } })
    h.turnOn()
    h.work(1, { keyIdleS: 200 })
    h.service.previewNudge('Want a hand?')
    expect(h.service.justAnswered(HELPER)).toBe(false)
    h.service.dismiss(h.service.view().nudge!.id, 'later')
    expect(h.service.justAnswered(HELPER)).toBe(true)
    expect(h.service.justAnswered('someone-else')).toBe(false)
    h.advance(800)
    expect(h.service.justAnswered(HELPER)).toBe(false)
  })

  it('every kind of answer counts', () => {
    fc.assert(
      fc.property(fc.constantFrom('later', 'less', 'never', 'choose'), (how) => {
        const h = harness(new MemoryStore(), { idleS: { value: 200 } })
        h.turnOn()
        h.service.previewNudge('Want a hand?')
        const id = h.service.view().nudge!.id
        if (how === 'choose') h.service.choose(id, 0)
        else h.service.dismiss(id, how)
        return h.service.justAnswered(HELPER)
      }),
      { numRuns: 8 },
    )
  })
})

describe('error tips say which error, or nothing (error-nudge-names-the-error)', () => {
  const offline = () => ({ available: true, started: [] as { display: string; glance: boolean }[], wiped: 0, messages: {} })
  const allGroups = (h: ReturnType<typeof harness>) => h.service.setSettings({ groups: Object.fromEntries(Object.keys(h.service.view().settings.groups).map((k) => [k, true])) as never })

  it('a page that is only about errors shows no bubble (bug condition)', () => {
    const h = harness(new MemoryStore(), { idleS: { value: 200 }, offRecord: offline() as never })
    h.turnOn()
    allGroups(h)
    h.service.setRecipeEnabled('builtin-explain-error', true)
    h.work(1, { app: CHROME, keyIdleS: 200 })
    h.untilNudge(1, { app: CHROME, keyIdleS: 200, title: 'Error handling in JavaScript – MDN Web Docs' })
    expect(h.service.view().nudge).toBeNull()
  })

  it('a 404 page names the 404, and never the title', () => {
    const h = harness(new MemoryStore(), { idleS: { value: 200 }, offRecord: offline() as never })
    h.turnOn()
    allGroups(h)
    h.service.setRecipeEnabled('builtin-explain-error', true)
    h.work(1, { app: CHROME, keyIdleS: 200 })
    h.untilNudge(1, { app: CHROME, keyIdleS: 200, title: 'Error 404 (Not Found) – acme-internal.dev' })
    const n = h.service.view().nudge
    expect(n?.text).toBe('This page shows a page not found (404) error. Want it explained?')
    expect(n?.text).not.toContain('acme')
  })

  it('a copied TypeError says so; a copied line Klip can’t name shows nothing', () => {
    const h = harness(new MemoryStore(), { idleS: { value: 200 }, offRecord: offline() as never })
    h.turnOn()
    h.service.setSettings({ groups: { ...h.service.view().settings.groups, clipboard: true } })
    h.work(1, { keyIdleS: 200 })
    h.untilNudge(1, { keyIdleS: 200, clip: { kind: 'error', text: 'something failed somewhere' } })
    expect(h.service.view().nudge).toBeNull()
    h.work(11, { keyIdleS: 200 })
    h.untilNudge(1, { keyIdleS: 200, clip: { kind: 'error', text: "TypeError: Cannot read properties of undefined (reading 'x')" } })
    expect(h.service.view().nudge?.text).toBe('You copied a TypeError. Want it explained?')
  })

  it('a stored copy of the old words takes the new ones and keeps its switch (preservation)', () => {
    const store = new MemoryStore()
    store.bodies = [{ ...BUILTIN_RECIPES.find((r) => r.id === 'builtin-explain-error')!, enabled: true, steps: [{ do: 'say', text: 'That looks like an error. Want it explained?' }] }]
    const r = harness(store).service.view().recipes.find((x) => x.recipe.id === 'builtin-explain-error')!.recipe
    expect(r.enabled).toBe(true)
    expect(JSON.stringify(r.steps)).toContain('{error}')
  })

  describe('Accessibility off (proactive-health 5.1)', () => {
    it('names a fixable problem after two off samples, and clears it when it comes back', () => {
      const h = harness()
      h.turnOn()
      // One off sample is a flicker: no problem yet.
      h.service.onSample(h.sample({ accessibility: false }))
      expect(h.service.view().problem).toBeNull()
      // Two in a row: name it.
      h.service.onSample(h.sample({ accessibility: false }))
      expect(h.service.view().problem).toContain('Accessibility')
      // Back on: cleared.
      h.service.onSample(h.sample({ accessibility: true }))
      expect(h.service.view().problem).toBeNull()
    })
  })
})
