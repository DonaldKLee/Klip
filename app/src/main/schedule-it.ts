/**
 * Schedule it (D68): copy a Routine (action file) into Scheduled (routine files) at a time the
 * user picked. Reached only from the user's click in the panel, over IPC that main checks
 * (ipc-schema.ts, then the types again here); nothing on the bridge reaches it. The copy is a
 * new routine file that needs the user's review and approval like any other: this never
 * approves it or switches it on (security: only the user approves).
 */

import { scheduledCopy } from '@shared/schedule-it'

export interface ScheduleItDeps {
  actions: { read(id: string): { ok: true; text: string } | { ok: false; error: string } }
  routines: { addUnapproved(text: string): { ok: true; id: string } | { ok: false; error: string } }
}

/** Longest schedule line the picker can make (`weekly wed 09:00` is 16). */
const MAX_SCHEDULE = 32

export function scheduleAction(d: ScheduleItDeps, id: unknown, schedule: unknown): { ok: true; id: string } | { ok: false; error: string } {
  if (typeof id !== 'string' || typeof schedule !== 'string' || schedule.length > MAX_SCHEDULE) return { ok: false, error: 'Unknown routine.' }
  const read = d.actions.read(id)
  if (!read.ok) return read
  const copy = scheduledCopy(id, read.text, schedule)
  if (!copy.ok) return copy
  return d.routines.addUnapproved(copy.text)
}
