/**
 * Style (costumes and hairstyles) unlocks by milestones: things you and your helpers do
 * together, like finishing a first task. Nothing is bought, and nothing costs money or
 * tokens. Unlocking is pure and idempotent: the same progress always unlocks the same
 * items, and more progress never takes one away. Items unlocked or bought under older
 * rules stay unlocked.
 */
export type CostumeId =
  | 'witch-hat' | 'bolts' | 'cape' | 'pumpkin' | 'bow-tie' | 'scarf' | 'shades' | 'headphones' | 'top-hat' | 'horns' | 'halo' | 'crown'
  | 'baseball-cap' | 'laptop' | 'lab-coat' | 'suit' | 'mustache' | 'santa-hat' | 'antlers' | 'xmas-lights' | 'candy-cane'
export type HairId = 'middle-part' | 'quiff' | 'curly-bob' | 'space-buns' | 'mohawk' | 'long-waves' | 'middle-perm' | 'afro' | 'sprout'
export type ItemId = CostumeId | HairId

/** What counts toward milestones. Only counts; never task content. */
export interface Progress {
  /** Tasks that finished. */
  tasks: number
  /** Finished tasks where a helper used the Mac (clicked, typed). */
  desktopTasks: number
  /** Finished "about my screen" questions. */
  screenQuestions: number
  /** Most different apps one finished task worked in. */
  mostApps: number
  /** Steps you approved, and steps you declined. */
  approved: number
  declined: number
  /** Most helpers you've had at once. */
  helpers: number
  /** Routines you have saved (the most at one time). */
  routinesMade: number
  /** Routine and Scheduled runs that finished. */
  routineRuns: number
  /** Times you turned a Scheduled routine on. */
  scheduledOn: number
  /** Habit offers you said yes to. */
  habitsAccepted: number
}

export const NO_PROGRESS: Progress = { tasks: 0, desktopTasks: 0, screenQuestions: 0, mostApps: 0, approved: 0, declined: 0, helpers: 0, routinesMade: 0, routineRuns: 0, scheduledOn: 0, habitsAccepted: 0 }

type Counter = keyof Progress

export interface Item<Id extends ItemId = ItemId> {
  id: Id
  kind: 'costume' | 'hair'
  name: string
  /** One line for the style card. */
  blurb: string
  /** Unlocked once `progress[count] >= need`. */
  count: Counter
  need: number
  /** How to earn it, in the user's words. */
  hint: string
}

export const COSTUMES: readonly Item<CostumeId>[] = [
  { id: 'bow-tie', kind: 'costume', name: 'Bow tie', blurb: 'Dressed for the meeting it wasn’t invited to.', count: 'tasks', need: 1, hint: 'Finish your first task' },
  { id: 'scarf', kind: 'costume', name: 'Scarf', blurb: 'Ghosts run cold.', count: 'tasks', need: 3, hint: 'Finish 3 tasks' },
  { id: 'witch-hat', kind: 'costume', name: 'Witch hat', blurb: 'Classic.', count: 'desktopTasks', need: 1, hint: 'Let an agent use your Mac once' },
  { id: 'shades', kind: 'costume', name: 'Shades', blurb: 'Too cool to be seen.', count: 'screenQuestions', need: 1, hint: 'Ask about your screen' },
  { id: 'headphones', kind: 'costume', name: 'Headphones', blurb: 'Lo-fi beats to haunt to.', count: 'tasks', need: 5, hint: 'Finish 5 tasks' },
  { id: 'bolts', kind: 'costume', name: 'Neck bolts', blurb: 'Stitched together from three apps.', count: 'mostApps', need: 3, hint: 'Finish a task across 3 apps' },
  { id: 'cape', kind: 'costume', name: 'Vampire cape', blurb: 'Dramatic exits only.', count: 'declined', need: 1, hint: 'Say no to an agent once' },
  { id: 'pumpkin', kind: 'costume', name: 'Pumpkin pail', blurb: 'Holds exactly zero candy.', count: 'tasks', need: 10, hint: 'Finish 10 tasks' },
  { id: 'top-hat', kind: 'costume', name: 'Top hat', blurb: 'A gentleghost.', count: 'approved', need: 10, hint: 'Approve 10 important steps' },
  { id: 'horns', kind: 'costume', name: 'Little horns', blurb: 'Mostly harmless.', count: 'tasks', need: 25, hint: 'Finish 25 tasks' },
  { id: 'halo', kind: 'costume', name: 'Halo', blurb: 'Never once skipped an approval.', count: 'tasks', need: 50, hint: 'Finish 50 tasks' },
  { id: 'crown', kind: 'costume', name: 'Crown', blurb: 'Ruler of the desktop.', count: 'helpers', need: 5, hint: 'Have 5 agents' },
  { id: 'baseball-cap', kind: 'costume', name: 'Baseball cap', blurb: 'Brim forward, ready to work.', count: 'desktopTasks', need: 3, hint: 'Let agents use your Mac 3 times' },
  { id: 'mustache', kind: 'costume', name: 'Mustache', blurb: 'Distinguished. Mostly.', count: 'approved', need: 5, hint: 'Approve 5 important steps' },
  { id: 'laptop', kind: 'costume', name: 'Laptop', blurb: 'Brought its own work.', count: 'routineRuns', need: 1, hint: 'Run a Routine' },
  { id: 'santa-hat', kind: 'costume', name: 'Santa hat', blurb: 'Making a list of tasks.', count: 'tasks', need: 6, hint: 'Finish 6 tasks' },
  { id: 'antlers', kind: 'costume', name: 'Reindeer antlers', blurb: 'Pulls the whole inbox.', count: 'tasks', need: 15, hint: 'Finish 15 tasks' },
  { id: 'candy-cane', kind: 'costume', name: 'Candy cane', blurb: 'Sweet, striped, slightly sticky.', count: 'approved', need: 25, hint: 'Approve 25 important steps' },
  { id: 'xmas-lights', kind: 'costume', name: 'Christmas lights', blurb: 'Blinks when it has an idea.', count: 'routinesMade', need: 2, hint: 'Save 2 Routines' },
  { id: 'lab-coat', kind: 'costume', name: 'Lab coat', blurb: 'For serious screen science.', count: 'screenQuestions', need: 15, hint: 'Ask about your screen 15 times' },
  { id: 'suit', kind: 'costume', name: 'Suit', blurb: 'Business casual, mostly business.', count: 'scheduledOn', need: 1, hint: 'Turn on a Scheduled routine' },
]

export const HAIRSTYLES: readonly Item<HairId>[] = [
  { id: 'middle-part', kind: 'hair', name: 'Middle part', blurb: 'Curtains, center stage.', count: 'tasks', need: 2, hint: 'Finish 2 tasks' },
  { id: 'quiff', kind: 'hair', name: 'Quiff', blurb: 'Swept up and back.', count: 'helpers', need: 2, hint: 'Have 2 agents' },
  { id: 'curly-bob', kind: 'hair', name: 'Curly bob', blurb: 'Bouncy, chin length.', count: 'tasks', need: 7, hint: 'Finish 7 tasks' },
  { id: 'space-buns', kind: 'hair', name: 'Space buns', blurb: 'Two buns, zero gravity.', count: 'screenQuestions', need: 5, hint: 'Ask about your screen 5 times' },
  { id: 'mohawk', kind: 'hair', name: 'Mohawk', blurb: 'Punk spirit.', count: 'desktopTasks', need: 10, hint: 'Let agents use your Mac 10 times' },
  { id: 'long-waves', kind: 'hair', name: 'Long waves', blurb: 'Floats on its own breeze.', count: 'tasks', need: 20, hint: 'Finish 20 tasks' },
  { id: 'middle-perm', kind: 'hair', name: 'Middle-part perm', blurb: 'Curtains, with curl.', count: 'routinesMade', need: 1, hint: 'Save your first Routine' },
  { id: 'afro', kind: 'hair', name: 'Afro', blurb: 'Big, round and proud.', count: 'routineRuns', need: 5, hint: 'Run Routines 5 times' },
  { id: 'sprout', kind: 'hair', name: 'Sprout', blurb: 'Grows when you build a habit.', count: 'habitsAccepted', need: 1, hint: 'Say yes to a habit offer' },
]

export const ITEMS: readonly Item[] = [...COSTUMES, ...HAIRSTYLES]

export function item(id: unknown): Item | undefined {
  return ITEMS.find((i) => i.id === id)
}

export function costume(id: unknown): Item<CostumeId> | undefined {
  return COSTUMES.find((c) => c.id === id)
}

export function hairstyle(id: unknown): Item<HairId> | undefined {
  return HAIRSTYLES.find((h) => h.id === id)
}

/** Every item that `progress` has earned. */
export function earned(progress: Progress): ItemId[] {
  return ITEMS.filter((i) => progress[i.count] >= i.need).map((i) => i.id)
}

/** Items `progress` earns that aren't in `unlocked` yet, in wardrobe order. */
export function newlyUnlocked(progress: Progress, unlocked: readonly ItemId[]): ItemId[] {
  const have = new Set(unlocked)
  return earned(progress).filter((id) => !have.has(id))
}

/** How far along an item is, for its card: 3 of 5. */
export function towards(it: Item, progress: Progress): { have: number; need: number } {
  return { have: Math.min(it.need, Math.max(0, progress[it.count])), need: it.need }
}

/** Progress read from storage: unknown or bad fields count as zero. */
export function parseProgress(v: unknown): Progress {
  const r = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const n = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? Math.floor(x) : 0)
  const out = { ...NO_PROGRESS }
  for (const k of Object.keys(NO_PROGRESS) as Counter[]) out[k] = n(r[k])
  return out
}

/** Progress after a finished task. Each count only ever grows. */
export function afterTask(p: Progress, t: { outcome: 'ok' | 'error' | 'cancelled'; desktop: boolean; screenQuestion: boolean; apps: number; approved: number; declined: number; routine?: boolean }): Progress {
  const ok = t.outcome === 'ok'
  return {
    ...p,
    tasks: p.tasks + (ok ? 1 : 0),
    desktopTasks: p.desktopTasks + (ok && t.desktop ? 1 : 0),
    screenQuestions: p.screenQuestions + (ok && t.screenQuestion ? 1 : 0),
    mostApps: ok ? Math.max(p.mostApps, t.apps) : p.mostApps,
    approved: p.approved + Math.max(0, t.approved),
    declined: p.declined + Math.max(0, t.declined),
    routineRuns: p.routineRuns + (ok && t.routine === true ? 1 : 0),
  }
}
