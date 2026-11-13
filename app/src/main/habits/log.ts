/**
 * The habit log on disk (docs/20-habit-memory.md section 3.1, D68): `<userData>/habits/log.jsonl`,
 * one fact per line. Lines are written only through `formatRecord`, which checks every field
 * again, so nothing but the fields of spec 3.1 can reach the file. The log is pruned to 90 days
 * and 5,000 lines when it loads and once a day after (HM-11), and a read never throws: a bad line
 * is counted and skipped.
 *
 * Nothing is written while habit memory is off or the menu-bar Pause is on (`mayWrite`), and the
 * folder is only made by the first write, so with habit memory off no `habits/` folder exists
 * (HM-2). The records are also kept in memory for the offer checks; they are facts and ids only.
 */

import { join } from 'node:path'
import { formatRecord, localStamp, parseLog, prune, type HabitRecord } from '@shared/habits'
import type { HabitDisk } from './disk'

export const LOG_FILE = 'log.jsonl'

export interface HabitLogDeps {
  disk: HabitDisk
  /** `<userData>/habits`. */
  dir: string
  now(): number
  /** The user-visible site watch list: a `site:` place must be on it. */
  labels(): readonly string[]
  /** Habit memory is on, its pact accepted, and Pause is off. Checked before every write. */
  mayWrite(): boolean
  /** Error codes only, never a record. */
  log?(code: string): void
}

export class HabitLog {
  readonly path: string
  private records: HabitRecord[] = []
  private badLines = 0
  private prunedOn: string | null = null

  constructor(private deps: HabitLogDeps) {
    this.path = join(deps.dir, LOG_FILE)
    this.load()
  }

  /** Reads the file again. Bad lines are counted, never thrown. Pruned if that drops anything. */
  load(): void {
    this.records = []
    this.badLines = 0
    if (!this.deps.disk.exists(this.path)) return
    let text: string
    try {
      text = this.deps.disk.read(this.path)
    } catch {
      this.deps.log?.('habit_log_unreadable')
      return
    }
    const parsed = parseLog(text, { labels: this.deps.labels() })
    this.records = parsed.records
    this.badLines = parsed.bad
    this.prune()
  }

  all(): readonly HabitRecord[] {
    return this.records
  }

  /** Lines that could not be read the last time the file was loaded. */
  bad(): number {
    return this.badLines
  }

  /**
   * Adds one record. False when it is not allowed now or not valid; the record is checked again
   * by `formatRecord`, with the watch list, before anything touches the disk.
   */
  append(r: HabitRecord): boolean {
    if (!this.deps.mayWrite()) return false
    const line = formatRecord(r, { labels: this.deps.labels() })
    if (line === null) {
      this.deps.log?.('habit_record_invalid')
      return false
    }
    try {
      this.deps.disk.mkdir(this.deps.dir)
      this.deps.disk.append(this.path, `${line}\n`)
    } catch {
      this.deps.log?.('habit_log_write_failed')
      return false
    }
    this.records.push(JSON.parse(line) as HabitRecord)
    this.pruneIfDue()
    return true
  }

  /** Once per local day: retention. */
  pruneIfDue(): void {
    const today = localStamp(this.deps.now()).slice(0, 10)
    if (this.prunedOn === today) return
    this.prune()
  }

  /**
   * Drops records past 90 days and beyond 5,000 lines, and rewrites the file in one step when
   * anything went (or bad lines were found). Skipped while writing isn't allowed: it runs again later.
   */
  prune(): void {
    if (!this.deps.mayWrite()) return
    const now = localStamp(this.deps.now())
    this.prunedOn = now.slice(0, 10)
    const kept = prune(this.records, now)
    if (kept.length === this.records.length && this.badLines === 0) return
    const text = kept.map((r) => formatRecord(r, { labels: this.deps.labels() })).filter((l): l is string => l !== null)
    try {
      if (text.length === 0) this.deps.disk.remove(this.path)
      else this.deps.disk.writeAtomic(this.path, `${text.join('\n')}\n`)
      this.records = kept
      this.badLines = 0
    } catch {
      this.deps.log?.('habit_log_prune_failed')
    }
  }

  /** Forget everything: the file and the records in memory. Allowed at any time. */
  wipe(): void {
    this.records = []
    this.badLines = 0
    this.prunedOn = null
    try {
      this.deps.disk.remove(this.path)
    } catch {
      this.deps.log?.('habit_log_wipe_failed')
    }
  }
}
