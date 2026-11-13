/**
 * The "Last run Mon 9:04 from the quick bar, in Gmail." line on Routine and Scheduled rows
 * (D68, docs/20-habit-memory.md section 3.3). Asked for lazily, all rows at once, and asked again
 * when a task ends. The answers are kept for the session so going back to a list draws them at
 * once: a row only grows a line the first time it is seen with a run logged. Null (habit memory
 * off, or no run logged) shows nothing.
 */

import { useEffect, useState } from 'react'

/** By id as main knows it: an action id, or `file-<id>` for a Scheduled file. Memory only. */
const known = new Map<string, string | null>()

export function useLastRuns(ids: readonly string[], refresh: unknown): ReadonlyMap<string, string | null> {
  const [lines, setLines] = useState<ReadonlyMap<string, string | null>>(() => new Map(ids.map((id) => [id, known.get(id) ?? null])))
  const key = ids.join('\n')
  useEffect(() => {
    let live = true
    const list = key ? key.split('\n') : []
    void Promise.all(list.map((id) => window.kirogo.routineLastRun(id).catch(() => null))).then((got) => {
      if (!live) return
      const next = new Map<string, string | null>()
      list.forEach((id, i) => {
        next.set(id, got[i] ?? null)
        known.set(id, got[i] ?? null)
      })
      setLines(next)
    })
    return () => {
      live = false
    }
  }, [key, refresh])
  return lines
}

/** Changes whenever an agent starts or ends a task: the moment a new run may have been logged. */
export function runsKey(sessions: ReadonlyArray<{ id: string; taskRunning: boolean }>): string {
  return sessions
    .filter((s) => s.taskRunning)
    .map((s) => s.id)
    .join(',')
}
