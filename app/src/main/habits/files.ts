/**
 * `habits.md` on disk (docs/20-habit-memory.md section 3.2, D68). Klip writes "What Klip noticed"
 * and "Routines you run" from the log; **Rules** is the user's and is carried over byte for byte
 * on every write. A line the user deletes from What Klip noticed becomes a tombstone: its id is
 * kept in the store (never in the file) and that pattern is never written or offered again until
 * the user presses Forget the forgotten.
 *
 * The user can edit the file in Klip's editor (`save`) or in any editor. An outside edit is
 * noticed by its hash the next time Klip reads the file, and its deletions count the same way. A
 * file that doesn't parse is the user's to fix: Klip never writes over it, offers stop until it
 * is fixed (a rule Klip can't read might be a "never"), and the error names its line.
 *
 * The file is data. Nothing here puts it in a prompt or hands it to the policy engine.
 */

import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { localStamp, summarize, type HabitRecord } from '@shared/habits'
import { NO_RULES, addNeverRule, parseHabits, regenerateHabits, tombstonesFromEdit, type DocNames, type HabitRules } from '@shared/habits-file'
import type { HabitDisk } from './disk'

export const HABITS_FILE = 'habits.md'
/** Store keys. Ids and a hash only, never the file's text. */
export const TOMBSTONES_KEY = 'habitTombstones'
export const FILE_META_KEY = 'habitsFile'
const MAX_TOMBSTONES = 2000
const ID_RE = /^h-[0-9a-f]{4}$/

export interface HabitStore {
  get<T>(key: string, fallback: T): T
  set(key: string, value: unknown): void
}

export interface HabitFilesDeps {
  disk: HabitDisk
  dir: string
  store: HabitStore
  now(): number
  /** Routine and app names for the sentences. */
  names(): DocNames
  /** Habit memory is on (Pause stops the log, not the user's own edits). */
  mayWrite(): boolean
  log?(code: string): void
}

/** What Klip last wrote: the hash of the text and the ids in What Klip noticed. */
interface Meta {
  hash: string
  ids: string[]
}

export type FileResult = { ok: true; text: string } | { ok: false; error: string; line: number | null }
type Ok = { ok: true } | { ok: false; error: string; line: number | null }

/** The line number an error names (`… (line 12)`), or null. */
export function errorLine(error: string): number | null {
  const m = /\(line (\d+)\)\s*$/.exec(error)
  return m ? Number(m[1]) : null
}

const fail = (error: string): { ok: false; error: string; line: number | null } => ({ ok: false, error, line: errorLine(error) })
const hashOf = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex')

function parseMeta(v: unknown): Meta | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  if (typeof o.hash !== 'string' || !/^[a-f0-9]{64}$/.test(o.hash) || !Array.isArray(o.ids)) return null
  return { hash: o.hash, ids: o.ids.filter((x): x is string => typeof x === 'string' && ID_RE.test(x)).slice(0, MAX_TOMBSTONES) }
}

export class HabitFiles {
  readonly path: string
  private problem: string | null = null

  constructor(private deps: HabitFilesDeps) {
    this.path = join(deps.dir, HABITS_FILE)
  }

  tombstones(): Set<string> {
    const v = this.deps.store.get<unknown>(TOMBSTONES_KEY, [])
    return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && ID_RE.test(x)) : [])
  }

  private addTombstones(ids: Iterable<string>): void {
    const all = this.tombstones()
    for (const id of ids) if (ID_RE.test(id)) all.add(id)
    this.deps.store.set(TOMBSTONES_KEY, [...all].slice(-MAX_TOMBSTONES))
  }

  private meta(): Meta | null {
    return parseMeta(this.deps.store.get<unknown>(FILE_META_KEY, null))
  }

  /** The last reason the file couldn't be read or written, with its line. */
  error(): string | null {
    return this.problem
  }

  /** The text on disk, or null when there is none (or it can't be read). */
  text(): string | null {
    try {
      return this.deps.disk.exists(this.path) ? this.deps.disk.read(this.path) : null
    } catch {
      this.deps.log?.('habits_file_unreadable')
      return null
    }
  }

  /** The `updated:` stamp in the file's header, for "last updated". */
  updated(): string | null {
    const t = this.text()
    if (t === null) return null
    const p = parseHabits(t)
    return p.ok ? p.doc.updated : null
  }

  /**
   * What the Rules say. Not ok when the file doesn't parse: then no offer is made, because a
   * rule Klip can't read might be one that says "never".
   */
  rules(): { ok: true; rules: HabitRules } | { ok: false; error: string } {
    const t = this.text()
    if (t === null) return { ok: true, rules: NO_RULES }
    const p = parseHabits(t)
    if (!p.ok) {
      this.problem = p.error
      return p
    }
    return { ok: true, rules: p.rules }
  }

  /**
   * An edit made outside Klip since it last wrote the file: the ids that went from What Klip
   * noticed become tombstones. A file that doesn't parse forgets nothing.
   */
  private notice(text: string): boolean {
    const m = this.meta()
    if (m && m.hash === hashOf(text)) return true
    const e = tombstonesFromEdit(m?.ids ?? [], text)
    if (!e.ok) {
      this.problem = e.error
      return false
    }
    if (e.tombstones.length) this.addTombstones(e.tombstones)
    return true
  }

  private write(text: string): Ok {
    try {
      this.deps.disk.mkdir(this.deps.dir)
      this.deps.disk.writeAtomic(this.path, text)
    } catch {
      this.deps.log?.('habits_file_write_failed')
      return fail('Klip couldn’t save habits.md.')
    }
    const p = parseHabits(text)
    this.deps.store.set(FILE_META_KEY, { hash: hashOf(text), ids: p.ok ? p.doc.noticed.map((l) => l.id) : [] })
    this.problem = null
    return { ok: true }
  }

  /** Writes Klip's sections from the log under the file's own Rules. Refuses to write over a file that doesn't parse. */
  regenerate(log: readonly HabitRecord[]): FileResult {
    if (!this.deps.mayWrite()) return fail('Habit memory is off.')
    const prev = this.text()
    if (prev !== null && !this.notice(prev)) return fail(this.problem ?? 'habits.md doesn’t read right.')
    return this.from(prev, log)
  }

  private from(prev: string | null, log: readonly HabitRecord[]): FileResult {
    const now = localStamp(this.deps.now())
    const r = regenerateHabits(prev, summarize(log, now), this.deps.names(), now, this.tombstones())
    if (!r.ok) {
      this.problem = r.error
      return fail(r.error)
    }
    const w = this.write(r.text)
    return w.ok ? { ok: true, text: r.text } : w
  }

  /**
   * Save from Klip's editor. The lines the user deleted from What Klip noticed become tombstones;
   * their Rules are kept exactly; Klip's two sections are written again from the log. A file that
   * doesn't parse is refused with its line, and nothing is forgotten or written.
   */
  save(text: string, log: readonly HabitRecord[]): FileResult {
    if (!this.deps.mayWrite()) return fail('Turn habit memory on first.')
    const prev = this.text()
    if (prev !== null) this.notice(prev)
    const e = tombstonesFromEdit(this.meta()?.ids ?? [], text)
    if (!e.ok) return fail(e.error)
    if (e.tombstones.length) this.addTombstones(e.tombstones)
    return this.from(text, log)
  }

  /** "Forget the forgotten": every tombstone goes, so those patterns can be noticed again. */
  forgetTheForgotten(log: readonly HabitRecord[]): FileResult {
    this.deps.store.set(TOMBSTONES_KEY, [])
    if (!this.deps.mayWrite()) return { ok: true, text: this.text() ?? '' }
    return this.regenerate(log)
  }

  /** Never here: a "never suggest on" line at the end of Rules. Every byte already there stays. */
  addNever(name: string, log: readonly HabitRecord[]): FileResult {
    if (!this.deps.mayWrite()) return fail('Habit memory is off.')
    let prev = this.text()
    if (prev === null) {
      const made = this.from(null, log)
      if (!made.ok) return made
      prev = made.text
    } else if (!this.notice(prev)) return fail(this.problem ?? 'habits.md doesn’t read right.')
    const added = addNeverRule(prev, name)
    if (!added.ok) return fail(added.error)
    return this.from(added.text, log)
  }

  /** Forget everything: the file, the tombstones and what Klip last wrote. */
  wipe(): void {
    try {
      this.deps.disk.remove(this.path)
    } catch {
      this.deps.log?.('habits_file_wipe_failed')
    }
    this.deps.store.set(TOMBSTONES_KEY, [])
    this.deps.store.set(FILE_META_KEY, null)
    this.problem = null
  }
}
