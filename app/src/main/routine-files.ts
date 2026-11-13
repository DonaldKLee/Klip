/**
 * Routine files on disk (docs/16-routine-files.md, D55). Reads the routines folder, keeps
 * which version of each file the user approved, and hands the proactive service the recipes
 * and prompts. The file format and every check on its contents are in shared/routine-file.ts.
 *
 * A file runs only if the user approved the exact text (a hash) and turned it on in Klip. A
 * changed file, a new file, or a file written by another program is "not approved" until the
 * user approves it again. This class writes a file only when the user asks: a starter, or Save in Klip's editor.
 */

import { createHash, randomBytes } from 'node:crypto'
import { lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { RoutineFileView } from '@shared/ipc'
import { routineRunLabel } from '@shared/routine-run'
import { ID_RULE, ROUTINE_FILE_LIMITS, describeSchedule, goalLine, shortSchedule, parseRoutineFile, readInputs, recipeIdOf, routineCard, routineIdOf, routinePrompt, starterText, toRecipe, type RoutineFile } from '@shared/routine-file'
import type { Recipe } from '@shared/recipes'

/** The disk, as far as this class uses it. A fake in tests. */
export interface RoutineFs {
  /** Regular `.md` files only (never links, never folders): name, size, modified time. */
  list(dir: string): { name: string; size: number; mtimeMs: number }[]
  read(path: string): string
  /** Fails if the file already exists. */
  create(path: string, text: string): void
  /** Replaces the file whole or not at all. */
  write(path: string, text: string): void
  mkdir(dir: string): void
}

export const realRoutineFs: RoutineFs = {
  list(dir) {
    try {
      return readdirSync(dir).flatMap((name) => {
        if (!name.toLowerCase().endsWith('.md') || name.startsWith('.')) return []
        const st = lstatSync(join(dir, name))
        return st.isFile() && !st.isSymbolicLink() ? [{ name, size: st.size, mtimeMs: st.mtimeMs }] : []
      })
    } catch {
      return []
    }
  },
  read: (path) => readFileSync(path, 'utf8'),
  create: (path, text) => writeFileSync(path, text, { flag: 'wx', mode: 0o600 }),
  write: (path, text) => {
    const tmp = `${path}.${randomBytes(4).toString('hex')}.tmp`
    writeFileSync(tmp, text, { flag: 'wx', mode: 0o600 })
    renameSync(tmp, path)
  },
  mkdir: (dir) => void mkdirSync(dir, { recursive: true, mode: 0o700 }),
}

export interface RoutineStore {
  get<T>(key: string, fallback: T): T
  set(key: string, value: unknown): void
}

interface Kept {
  /** The hash of the text the user approved, or null. */
  approved: string | null
  enabled: boolean
  /** The local date it was last offered, so it shows once a day. */
  offeredOn: string | null
}

interface Item {
  id: string
  fileName: string
  mtimeMs: number
  size: number
  hash: string
  file: RoutineFile | null
  error: string | null
}

export function routineHash(source: string): string {
  return createHash('sha256').update(source.replace(/\r\n?/g, '\n').trim()).digest('hex').slice(0, 32)
}

function parseKept(v: unknown): Record<string, Kept> {
  const out: Record<string, Kept> = {}
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return out
  for (const [id, raw] of Object.entries(v as Record<string, unknown>)) {
    if (routineIdOf(`${id}.md`) === null || typeof raw !== 'object' || raw === null) continue
    const o = raw as Record<string, unknown>
    out[id] = {
      approved: typeof o.approved === 'string' && /^[a-f0-9]{32}$/.test(o.approved) ? o.approved : null,
      enabled: o.enabled === true,
      offeredOn: typeof o.offeredOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.offeredOn) ? o.offeredOn : null,
    }
  }
  return out
}

type Ok = { ok: true } | { ok: false; error: string }

export class RoutineFiles {
  private items: Item[] = []
  private kept: Record<string, Kept>
  private lastScan = 0

  constructor(
    readonly dir: string,
    private store: RoutineStore,
    private disk: RoutineFs,
    private now: () => number,
    private changed: () => void,
  ) {
    this.kept = parseKept(store.get<unknown>('routineFiles', {}))
    try {
      this.disk.mkdir(dir)
    } catch {
      // The folder can't be made; the list is just empty.
    }
    this.scan()
  }

  /** Reads the folder again and tells the app if anything changed. */
  reload(): void {
    if (this.scan()) this.changed()
  }

  /** Reads the folder. A file is re-read only if its size or time changed. True if the list is different. */
  private scan(): boolean {
    this.lastScan = this.now()
    const before = JSON.stringify(this.items.map((i) => [i.id, i.hash, i.error]))
    const found = this.disk.list(this.dir).slice(0, ROUTINE_FILE_LIMITS.files)
    const next: Item[] = []
    for (const f of found) {
      const id = routineIdOf(f.name)
      // A .md file that can't be a routine is listed with the reason, not silently ignored.
      if (id === null) {
        next.push({ id: f.name, fileName: f.name, mtimeMs: f.mtimeMs, size: f.size, hash: '', file: null, error: ID_RULE })
        continue
      }
      const old = this.items.find((i) => i.fileName === f.name)
      if (old && old.mtimeMs === f.mtimeMs && old.size === f.size) {
        next.push(old)
        continue
      }
      if (f.size > ROUTINE_FILE_LIMITS.bytes) {
        next.push({ id, fileName: f.name, mtimeMs: f.mtimeMs, size: f.size, hash: '', file: null, error: `The file is over ${ROUTINE_FILE_LIMITS.bytes / 1024} KB.` })
        continue
      }
      try {
        const source = this.disk.read(join(this.dir, f.name))
        const parsed = parseRoutineFile(id, source)
        let error = parsed.ok ? null : parsed.error
        // The recipe is built once here, so a file that can't make one is invalid now and can never throw later.
        if (parsed.ok) {
          try {
            toRecipe(parsed.file, true, 0)
          } catch (e) {
            error = e instanceof Error ? e.message : 'Klip can’t schedule this file.'
          }
        }
        next.push({ id, fileName: f.name, mtimeMs: f.mtimeMs, size: f.size, hash: routineHash(source), file: parsed.ok && error === null ? parsed.file : null, error })
      } catch {
        next.push({ id, fileName: f.name, mtimeMs: f.mtimeMs, size: f.size, hash: '', file: null, error: 'Klip couldn’t read this file.' })
      }
    }
    this.items = next.sort((a, b) => a.id.localeCompare(b.id))
    return JSON.stringify(this.items.map((i) => [i.id, i.hash, i.error])) !== before
  }

  /** Re-scan at most every 10 seconds; called from the service's tick. */
  reloadIfStale(): void {
    if (this.now() - this.lastScan >= 10_000) this.reload()
  }

  private status(i: Item): RoutineFileView['status'] {
    if (!i.file) return 'invalid'
    const k = this.kept[i.id]
    if (!k || k.approved === null) return 'new'
    if (k.approved !== i.hash) return 'changed'
    return k.enabled ? 'ready' : 'off'
  }

  private persist(): void {
    this.store.set('routineFiles', this.kept)
  }

  views(date: string): RoutineFileView[] {
    return this.items.map((i) => {
      const f = i.file
      const inputs = f ? readInputs(f) : []
      return {
        id: i.id,
        fileName: i.fileName,
        name: f?.name ?? i.id,
        goal: f ? goalLine(f) : '',
        when: f ? shortSchedule(f.schedule) : '',
        status: this.status(i),
        error: i.error,
        schedule: f ? describeSchedule(f.schedule) : '',
        desktop: f?.desktop ?? 'look',
        lines: f ? routineCard(f) : [],
        inputs: Array.isArray(inputs) ? inputs.map((x) => x.question) : [],
        offeredToday: this.kept[i.id]?.offeredOn === date,
      }
    })
  }

  /** Recipes for the files that are approved and on. Everything else is invisible to the matcher. */
  recipes(): Recipe[] {
    return this.items.flatMap((i) => {
      if (!i.file || this.status(i) !== 'ready') return []
      try {
        return [toRecipe(i.file, true, 0)]
      } catch {
        return []
      }
    })
  }

  private byRecipe(recipeId: string): Item | undefined {
    return this.items.find((i) => recipeIdOf(i.id) === recipeId)
  }

  /** At most once a day per file (a wake can happen many times a day). */
  mayOffer(recipeId: string, date: string): boolean {
    const i = this.byRecipe(recipeId)
    return !i || this.kept[i.id]?.offeredOn !== date
  }

  markOffered(recipeId: string, date: string): void {
    const i = this.byRecipe(recipeId)
    const k = i ? this.kept[i.id] : undefined
    if (!i || !k) return
    k.offeredOn = date
    this.persist()
  }

  /** Whether this file can be run now: valid, and the text is the text the user approved. */
  runnable(id: string): boolean {
    const i = this.items.find((x) => x.id === id)
    return Boolean(i?.file) && ['ready', 'off'].includes(this.status(i!))
  }

  /**
   * The text to send for a run, or null if the file isn't approved. "Run it now" works on an
   * approved file even if it's switched off; a changed or new file never runs.
   */
  prompt(id: string, answers: string, today: string): { display: string; prompt: string; glance: boolean } | null {
    const i = this.items.find((x) => x.id === id)
    if (!i?.file || !this.runnable(id)) return null
    return { display: routineRunLabel(i.file.name), prompt: routinePrompt(i.file, answers, today), glance: i.file.desktop === 'look' }
  }

  has(id: string): boolean {
    return this.items.some((x) => x.id === id && x.file !== null)
  }

  /**
   * The user approved the text they are looking at. `seen` is that text: if the file on disk is
   * different (it changed after the editor read it), nothing is approved, so a click can never
   * approve words the user didn't see. `enable` true or false also switches it on or off; null
   * keeps it as it was (the editor's Test).
   */
  approve(id: string, seen: string, enable: boolean | null): Ok {
    this.reload()
    const i = this.items.find((x) => x.id === id)
    if (!i?.file) return { ok: false, error: 'That file isn’t a valid scheduled routine.' }
    let now: string
    try {
      now = this.disk.read(join(this.dir, i.fileName))
    } catch {
      return { ok: false, error: 'Klip couldn’t read this file.' }
    }
    if (routineHash(now) !== i.hash || routineHash(seen) !== i.hash) return { ok: false, error: 'The file changed while you were looking at it. Look at it again, then approve.' }
    const on = enable ?? this.kept[id]?.enabled === true
    this.kept[id] = { approved: i.hash, enabled: on, offeredOn: this.kept[id]?.offeredOn ?? null }
    this.persist()
    this.changed()
    return { ok: true }
  }

  setEnabled(id: string, on: boolean): Ok {
    const i = this.items.find((x) => x.id === id)
    const k = this.kept[id]
    if (!i?.file) return { ok: false, error: 'That file isn’t a valid scheduled routine.' }
    if (on && (!k || k.approved !== i.hash)) return { ok: false, error: 'Review and approve this scheduled routine first.' }
    if (!k) return { ok: true }
    k.enabled = on
    this.persist()
    this.changed()
    return { ok: true }
  }

  /** A starter file the user asked for. Never overwrites. */
  create(kind: unknown): Ok & { id?: string } {
    if (kind !== 'daily' && kind !== 'weekly') return { ok: false, error: 'Unknown starter.' }
    const base = kind === 'daily' ? 'morning-check' : 'weekly-agenda'
    try {
      this.disk.mkdir(this.dir)
    } catch {
      // If the folder is gone and can't be made, the create below fails with the usual message.
    }
    for (let n = 1; n <= 50; n++) {
      const id = n === 1 ? base : `${base}-${n}`
      if (this.items.some((x) => x.id === id)) continue
      try {
        this.disk.create(join(this.dir, `${id}.md`), starterText(id, kind))
      } catch {
        continue
      }
      this.reload()
      return { ok: true, id }
    }
    return { ok: false, error: 'Klip couldn’t make a new file for Scheduled.' }
  }

  /**
   * Delete a routine: its file goes to the Trash (so it can be put back), and Klip forgets that the user ever
   * approved or switched it on. A file put back, or written again with the same name and text, therefore
   * starts as new and needs approving again. `trash` is the system's move-to-Trash, handed in so tests can fake it.
   */
  async remove(id: string, trash: (path: string) => Promise<void>): Promise<Ok> {
    const i = this.items.find((x) => x.id === id)
    if (!i) return { ok: false, error: 'That scheduled routine is already gone.' }
    try {
      await trash(join(this.dir, i.fileName))
    } catch {
      return { ok: false, error: 'Klip couldn’t move the file to the Trash. Is it open in another app?' }
    }
    delete this.kept[id]
    this.persist()
    this.reload()
    return { ok: true }
  }

  /** The text of a file, as the editor shows it. */
  read(id: string): { ok: true; text: string } | { ok: false; error: string } {
    const i = this.items.find((x) => x.id === id)
    if (!i) return { ok: false, error: 'That file is gone.' }
    try {
      return { ok: true, text: this.disk.read(join(this.dir, i.fileName)) }
    } catch {
      return { ok: false, error: 'Klip couldn’t read this file.' }
    }
  }

  /**
   * Save text from the editor. It must be a valid routine, so the folder never gets a file Klip
   * can't read from here. `id` null makes a new file named after the routine (`weekly-agenda`,
   * then `weekly-agenda-2`). The user pressed Save on this text; approval is a separate step.
   */
  save(id: string | null, text: string): { ok: true; id: string } | { ok: false; error: string } {
    let target = id
    if (target === null) {
      const probe = parseRoutineFile('draft', text)
      const base = (probe.ok ? probe.file.name : 'routine').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'routine'
      for (let n = 1; n <= 50 && target === null; n++) {
        const candidate = n === 1 ? base : `${base}-${n}`
        if (!this.items.some((x) => x.id === candidate)) target = candidate
      }
      if (target === null) return { ok: false, error: 'Klip couldn’t pick a file name. Rename a scheduled routine and try again.' }
    } else if (!this.items.some((x) => x.id === target)) {
      return { ok: false, error: 'That file is gone.' }
    }
    const parsed = parseRoutineFile(target, text)
    if (!parsed.ok) return { ok: false, error: parsed.error }
    try {
      const path = join(this.dir, `${target}.md`)
      if (id === null) {
        this.disk.mkdir(this.dir)
        this.disk.create(path, text.endsWith('\n') ? text : `${text}\n`)
      } else this.disk.write(path, text.endsWith('\n') ? text : `${text}\n`)
    } catch {
      return { ok: false, error: 'Klip couldn’t save the file.' }
    }
    this.reload()
    return { ok: true, id: target }
  }

  /**
   * A new file from text Klip built for the user (Schedule it, D68), saved like the editor's Save of a new
   * file. It always starts as new: if an earlier file with the same name left an approval behind (deleted in
   * Finder, say), that approval is forgotten first, so identical text can never come back already approved.
   */
  addUnapproved(text: string): { ok: true; id: string } | { ok: false; error: string } {
    const saved = this.save(null, text)
    if (saved.ok && this.kept[saved.id]) {
      delete this.kept[saved.id]
      this.persist()
      this.changed()
    }
    return saved
  }

  /**
   * The editor's buttons. `save` keeps a routine that was already approved approved (the user is the one
   * editing, in Klip, looking at all of it) and leaves a never-approved one as a file to review. `turn_on`
   * approves this text and switches it on. `test` approves this text, leaving it on or off as it was, so it
   * can be run once. Each approval is for the text sent from the editor, and is refused if the file on disk
   * isn't that text once it is saved. Nothing here is reachable from a file or from the agent.
   */
  apply(id: string | null, text: string, then: 'save' | 'turn_on' | 'test'): { ok: true; id: string } | { ok: false; error: string } {
    const before = id === null ? null : this.kept[id]
    const saved = this.save(id, text)
    if (!saved.ok) return saved
    if (then === 'save' && !before?.approved) return saved
    const approved = this.approve(saved.id, text, then === 'turn_on' ? true : before?.enabled === true)
    return approved.ok ? saved : approved
  }

  /** Whether an approved copy is switched on: the editor's Test keeps this as it was. */
  isEnabled(id: string): boolean {
    return this.kept[id]?.enabled === true
  }

  fileName(id: string): string | null {
    return this.items.find((x) => x.id === id)?.fileName ?? null
  }
}
