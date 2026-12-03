import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { SensorSample } from '@shared/activity'
import type { HabitDraft } from '@shared/ipc'
import { ProactiveService } from '../proactive/service'
import type { SensorConfig, SensorSource } from '../proactive/sensor-host'
import { realHabitDisk, type HabitDisk } from './disk'
import { HabitService } from './service'
import { MemoryStore, mondayAt } from './test-harness'

// Sentinels for everything spec 3.1 says is never recorded. Each is shaped so it could slip
// through a careless check (a title next to a watch-list word, a URL, a file name).
const S = {
  title: 'KIROGO-SENTINEL-title Inbox (3) - Gmail',
  url: 'https://kirogo-sentinel.example/receipts?id=42',
  prompt: 'please KIROGO-SENTINEL-prompt summarize the weekly sales numbers into bullets',
  answer: 'KIROGO-SENTINEL-answer Acme Corp',
  clip: 'KIROGO-SENTINEL-clip 1Z999AA10123456784',
  file: 'KIROGO-SENTINEL-file receipt.pdf',
}
// This test's own sentinels all carry the KIROGO-SENTINEL token (S below and the kirogo-sentinel URL).
// The shared OS temp dir is scanned for leaks, and other test files legitimately write the bare word
// "sentinel" into their own temp dirs at the same time, so a generic /sentinel/i match flags theirs and
// flakes under parallel runs. Match only this test's token so the scan stays exact without false hits.
const NEEDLE = /kirogo-sentinel/i
const CHROME = { name: 'Google Chrome', bundleId: 'com.google.Chrome', pid: 901 }
const HELPER = 'helper-1'

class FakeSensors implements SensorSource {
  on = false
  start(_c: SensorConfig) {
    this.on = true
  }
  configure() {}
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

function filesUnder(dir: string): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesUnder(join(dir, e.name)) : [join(dir, e.name)]))
}

/** Habit memory and proactive mode wired as in the app, on a real disk under `dir`. */
function app(dir: string, disk: HabitDisk = realHabitDisk) {
  let now = mondayAt(0, 9, 0)
  let timers: Array<{ at: number; fn: () => void; id: number }> = []
  let id = 1
  const store = new MemoryStore()
  const calls = { model: 0, drafts: [] as HabitDraft[] }
  const history: Array<{ chatId: string; at: number; text: string }> = []
  const habits = new HabitService({
    store,
    disk,
    dir: join(dir, 'habits'),
    now: () => now,
    paused: () => proactive.isPaused(),
    routines: () => ({ runnable: [{ id: 'weekly-report' }], names: new Map([['weekly-report', 'Weekly report']]) }),
    chatHistory: () => history,
    chatMessage: () => S.prompt,
    runRoutine: () => (calls.model++, { ok: true }),
    draftTask: () => (calls.model++, { ok: true }),
    showDraft: (d) => void calls.drafts.push(d),
    emit: () => {},
  })
  const sensors = new FakeSensors()
  const proactive: ProactiveService = new ProactiveService({
    store,
    habits,
    sensors,
    now: () => now,
    emit: () => {},
    helpers: () => [{ id: HELPER, busy: false }],
    desktopHeld: () => false,
    helperTasksRunning: () => 0,
    system: () => ({ idleS: 8, locked: false }),
    excludePids: () => [],
    log: () => {},
    setTimer: (fn, ms) => {
      timers.push({ at: now + ms, fn, id: id++ })
      return id - 1
    },
    clearTimer: (h) => {
      timers = timers.filter((t) => t.id !== h)
    },
  })
  const advance = (ms: number) => {
    now += ms
    for (const t of timers.filter((x) => x.at <= now)) {
      timers = timers.filter((x) => x !== t)
      t.fn()
    }
  }
  const sample = (o: Partial<SensorSample> = {}): SensorSample => ({ at: now, app: CHROME, title: S.title, fullScreen: false, keyIdleS: 8, lidClosed: false, accessibility: true, mic: null, camera: null, events: null, copies: null, dialog: null, clip: null, ...o })
  const feed = (seconds: number, o: Partial<SensorSample> = {}) => {
    for (let i = 0; i < seconds / 2; i++) {
      advance(2000)
      proactive.onSample(sample(o))
    }
  }
  /** Samples every 2 s until a bubble is up, for at most `seconds`. */
  const untilNudge = (seconds: number) => {
    for (let i = 0; i < seconds / 2 && !proactive.view().nudge; i++) {
      advance(2000)
      proactive.onSample(sample())
    }
  }
  return { store, habits, proactive, calls, history, advance, feed, untilNudge, sample, setNow: (t: number) => (now = t), now: () => now }
}

describe('habit memory privacy sentinel (requirement 3.2, task 3.5)', () => {
  let dir: string | null = null
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true })
    dir = null
  })

  it('no title, URL, prompt, Inputs answer, clipboard text or file name reaches the store, the log, habits.md or temp folders', () => {
    const started = Date.now()
    dir = mkdtempSync(join(tmpdir(), 'klip-habit-sentinel-'))
    const a = app(dir)
    a.proactive.acceptPact()
    expect(a.proactive.setSettings({ on: true, helperId: HELPER })).toEqual({ ok: true })
    expect(a.habits.setOn(true).ok).toBe(true)
    const day = 86_400_000
    a.history.push({ chatId: 'c1', at: mondayAt(0) - 3 * day, text: S.prompt }, { chatId: 'c2', at: mondayAt(0) - 2 * day, text: S.prompt })
    for (let w = 0; w < 6; w++) {
      a.setNow(mondayAt(w, 9, 0))
      // Titles and URLs in the sample; clipboard text and copies; a file name where a site label would go.
      a.feed(20, { title: w % 2 ? S.title : `${S.url} ${S.file}`, copies: w, clip: { kind: 'tracking', text: S.clip } })
      a.habits.onSample({ bundleId: 'com.google.Chrome', name: 'Google Chrome', site: S.file }, a.now())
      a.habits.onSample({ bundleId: S.url, name: 'Chrome', site: S.title }, a.now())
      a.habits.onSample({ bundleId: 'com.google.Chrome', name: 'Google Chrome', site: 'Gmail' }, a.now())
      a.habits.startRun(`t${w}`, 'weekly-report', 'manual')
      // Inputs answers and file names never travel with a run; one passed where an id goes is refused.
      a.habits.startRun(`bad${w}`, S.answer, 'manual')
      a.habits.startRun(`bad-file${w}`, S.file, 'quick_bar')
      a.habits.onUserMessage('c3', S.prompt)
      a.habits.onUserMessage(S.answer, S.answer)
      a.advance(180_000)
      a.habits.endRun(`t${w}`, 'done')
      a.habits.endRun(`bad${w}`, 'done')
      a.habits.endRun(`bad-file${w}`, 'failed')
    }
    // The seventh Monday: offers come and are answered every way but a tap.
    a.setNow(mondayAt(6, 9, 0))
    for (let i = 0; i < 40; i++) {
      a.feed(10, { title: S.title })
      const n = a.proactive.view().nudge
      if (n?.habit) a.proactive.answerHabitOffer(n.id, i % 2 ? 'later' : 'never')
    }
    const r = a.habits.read()
    if (r.ok) a.habits.saveFile(r.text.replace('## What Klip noticed', `- never suggest on: Chase\n\n## What Klip noticed`))
    a.habits.saveFile(`---\n---\n\n## Rules\n- never suggest on: ${S.url}\n`)
    a.habits.lastRun('weekly-report')
    a.proactive.wipe('lid_closed')

    const disk = filesUnder(dir).map((f) => [f, readFileSync(f, 'utf8')] as const)
    expect(disk.length).toBeGreaterThan(0)
    for (const [f, text] of disk) expect({ f, hit: NEEDLE.test(text) }).toEqual({ f, hit: false })
    expect(JSON.stringify([...a.store.data.entries()])).not.toMatch(NEEDLE)
    // Temp folders: nothing written there since the test started holds a sentinel either. Other
    // test files share this folder and delete their files as they go, so one that vanishes
    // between the listing and the read is skipped, not an error.
    const safe = <T,>(f: () => T): T | null => {
      try {
        return f()
      } catch {
        return null
      }
    }
    const tmp = readdirSync(tmpdir(), { withFileTypes: true })
      .map((e) => join(tmpdir(), e.name))
      .filter((p) => p !== dir && (statSync(p, { throwIfNoEntry: false })?.mtimeMs ?? 0) >= started)
      .flatMap((p) => (safe(() => statSync(p).isDirectory()) ? (safe(() => filesUnder(p).slice(0, 200)) ?? []) : [p]))
      .filter((p) => (safe(() => statSync(p).size) ?? Infinity) < 1_000_000)
    for (const p of tmp) {
      const text = safe(() => readFileSync(p, 'utf8'))
      if (text !== null) expect({ p, hit: NEEDLE.test(text) }).toEqual({ p, hit: false })
    }
    // No tap, so no model call.
    expect(a.calls.model).toBe(0)
  }, 30_000)

  it('through the proactive path, a habit offer shows only within the nudge rules, and Run now is the only thing that runs it', () => {
    dir = mkdtempSync(join(tmpdir(), 'klip-habit-offer-'))
    const a = app(dir)
    a.proactive.acceptPact()
    a.proactive.setSettings({ on: true, helperId: HELPER })
    a.habits.setOn(true)
    for (let w = 0; w < 6; w++) {
      // The run starts first thing in Gmail, so no offer comes before it (a running Routine is never offered).
      a.setNow(mondayAt(w, 9, 0))
      a.habits.onSample({ bundleId: CHROME.bundleId, name: CHROME.name, site: 'Gmail' }, a.now())
      a.habits.startRun(`t${w}`, 'weekly-report', 'manual')
      a.feed(10)
      a.advance(60_000)
      a.habits.endRun(`t${w}`, 'done')
    }
    // Quiet for an hour (the menu-bar Pause): nothing.
    a.setNow(mondayAt(6, 9, 0))
    a.proactive.setSettings({ pausedUntil: mondayAt(6, 10, 0) })
    a.feed(120)
    expect(a.proactive.view().nudge).toBeNull()
    a.proactive.setSettings({ pausedUntil: null })
    a.untilNudge(120)
    const n = a.proactive.view().nudge
    expect(n?.habit).toMatchObject({ offerId: 'habit-weekly-report', kind: 'run', routineId: 'weekly-report' })
    expect(n?.choices).toEqual(['Run now', 'Not now', 'Never here'])
    expect(a.habits.log.all().filter((r) => r.kind === 'offer_shown')).toHaveLength(1)
    expect(a.calls.model).toBe(0)
    // The bubble times out: logged as "ignored", which is not a no (D73), so nothing backs off.
    a.feed(60)
    expect(a.proactive.view().nudge).toBeNull()
    expect(a.habits.log.all().at(-1)).toMatchObject({ kind: 'offer_answer', answer: 'ignored' })
    expect((a.store.get('proactivePrefs', { routines: {} }) as { routines: Record<string, { ignored: number }> }).routines['habit-weekly-report']?.ignored).toBe(1)
    // Next Monday: Run now (choice 0) runs it, once.
    a.setNow(mondayAt(7, 9, 0))
    a.untilNudge(120)
    const m = a.proactive.view().nudge!
    expect(m.habit?.kind).toBe('run')
    a.proactive.choose(m.id, 0)
    expect(a.calls.model).toBe(1)
    expect(a.habits.log.all().at(-1)).toMatchObject({ kind: 'offer_answer', answer: 'accepted', where: 'site:Gmail' })
  })
})
