/** Shared by the habit-memory tests: a HabitService on a fake disk and a fake clock. */

import type { HabitDraft } from '@shared/ipc'
import { FakeHabitDisk } from './fake-disk'
import { HabitService } from './service'

export const DIR = '/data/habits'
export const CHROME = { bundleId: 'com.google.Chrome', name: 'Google Chrome' }
export const GMAIL = { ...CHROME, site: 'Gmail' }
/** Monday 2026-10-05, six weeks before Monday 2026-11-16. */
export const mondayAt = (week: number, h = 9, m = 4) => new Date(2026, 9, 5 + 7 * week, h, m).getTime()

export class MemoryStore {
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

export interface HabitHarnessOpts {
  store?: MemoryStore
  disk?: FakeHabitDisk
  history?: Array<{ chatId: string; at: number; text: string }>
  message?: string | null
}

export function habitHarness(o: HabitHarnessOpts = {}) {
  const clock = { now: mondayAt(0) }
  const paused = { value: false }
  const store = o.store ?? new MemoryStore()
  const disk = o.disk ?? new FakeHabitDisk()
  const calls = { runRoutine: [] as string[], draftTask: [] as string[], drafts: [] as HabitDraft[] }
  const habits = new HabitService({
    store,
    disk,
    dir: DIR,
    now: () => clock.now,
    paused: () => paused.value,
    routines: () => ({ runnable: [{ id: 'weekly-report' }], names: new Map([['weekly-report', 'Weekly report']]) }),
    chatHistory: () => o.history ?? [],
    chatMessage: () => o.message ?? null,
    runRoutine: (id) => (calls.runRoutine.push(id), { ok: true }),
    draftTask: (_d, prompt) => (calls.draftTask.push(prompt), { ok: true }),
    showDraft: (d) => void calls.drafts.push(d),
    emit: () => {},
  })
  const gate = { verdict: () => ({ ok: true as const }), budget: 3 }
  /** A run of Weekly report from Gmail, started now, taking 3 minutes. */
  const runInGmail = (key: string, why: 'manual' | 'quick_bar' = 'manual') => {
    habits.onSample(GMAIL, clock.now)
    habits.startRun(key, 'weekly-report', why)
    clock.now += 180_000
    habits.endRun(key, 'done')
  }
  /** In Gmail now, ask for an offer. */
  const offerInGmail = () => {
    habits.onSample(GMAIL, clock.now)
    return habits.offer(gate)
  }
  const sixWeeks = () => {
    for (let w = 0; w < 6; w++) {
      clock.now = mondayAt(w)
      runInGmail(`t${w}`, w % 2 ? 'quick_bar' : 'manual')
    }
  }
  return { habits, store, disk, clock, paused, calls, gate, runInGmail, offerInGmail, sixWeeks }
}

