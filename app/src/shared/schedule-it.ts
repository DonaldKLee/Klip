/**
 * Schedule it (D68, docs/20-habit-memory.md section 2 and open question 2): a Routine (an action
 * file, D64) copied into Scheduled (a routine file, D55) with a `schedule` line. The Routine stays
 * where it is, so it can still be run by hand. Pure: this only builds the text. Main saves it
 * through `RoutineFiles`, where it starts as a new file the user must review and approve like any
 * other; nothing here can approve or switch anything on.
 *
 * The copy is the canonical routine-file text (`formatRoutineFile`), checked again with the same
 * parser as every routine file, so it can never be a file Klip wouldn't accept from the editor.
 * The Routine's `about` line has no place in a routine file and is left out.
 */

import { parseActionFile } from './action-file'
import { formatRoutineFile, parseRoutineFile, parseSchedule, toRecipe } from './routine-file'

export type ScheduledCopy = { ok: true; text: string } | { ok: false; error: string }

/** The scheduled copy of the action file `source` (id `id`), to run at `schedule` (`weekdays 09:00`, `on-wake`, …). */
export function scheduledCopy(id: string, source: string, schedule: string): ScheduledCopy {
  const s = parseSchedule(schedule)
  if (typeof s === 'string') return { ok: false, error: `Pick a time Klip understands: ${s}.` }
  const a = parseActionFile(id, source)
  if (!a.ok) return { ok: false, error: `Fix this routine first: ${a.error}` }
  const text = formatRoutineFile({ id, name: a.file.name, schedule: s, desktop: a.file.desktop, sections: a.file.sections })
  const back = parseRoutineFile(id, text)
  if (!back.ok) return { ok: false, error: back.error }
  try {
    toRecipe(back.file, false, 0)
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Klip can’t schedule this routine.' }
  }
  return { ok: true, text }
}
