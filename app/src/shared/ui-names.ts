/**
 * The words people read for Klip's two kinds of saved task (D68, docs/20-habit-memory.md
 * section 2). Only the words change; code names stay:
 *
 *   Routine     an action file (docs/17-actions.md, D64; `actions/`, `ActionFiles`, IPC `*ActionFile`):
 *               a saved task you run with Run now
 *   Scheduled   a routine file (docs/16-routine-files.md, D55; `routines/`, `RoutineFiles`):
 *               one that Klip offers by itself at a time you set, or when you're back
 *
 * "Action" is not a UI word for either. It stays only where it already meant something else:
 * a click or keystroke an agent asks to make, in approval and policy text.
 *
 * Every screen that names these takes the words from here, so ui-words.test.ts has one place
 * to check against. Pure.
 */
export const UI_NAMES = {
  routine: 'Routine',
  routines: 'Routines',
  /** In a sentence. */
  aRoutine: 'a routine',
  scheduled: 'Scheduled',
  /** One of them, in a sentence. */
  aScheduled: 'a scheduled routine',
  scheduledMany: 'scheduled routines',
  newRoutine: 'New routine',
  newScheduled: 'New scheduled routine',
  editRoutine: 'Edit routine',
  editScheduled: 'Edit scheduled routine',
  runNow: 'Run now',
  /** On a Routine row: copies it into Scheduled with a time. */
  scheduleIt: 'Schedule it',
  /** The tag on a Routine in the "/" menu. */
  runRoutine: 'Run routine',
  /** The line a run screen opens with: "Routine · Mabel · Incognito…". */
  runLabel: { action: 'Routine', routine: 'Scheduled', glance: 'About my screen' },
} as const

/** The word the UI uses for a run of each kind (`RunKind` in shared/routine-run.ts). */
export function runKindLabel(kind: 'action' | 'routine' | 'glance'): string {
  return UI_NAMES.runLabel[kind]
}
