/**
 * Action files on disk (docs/17-actions.md, D64). Reads the actions folder (next to routines/),
 * keeps which version of each file the user approved, and builds the text for a run. The format
 * and every check on its contents are in shared/action-file.ts; the disk is behind the same
 * interface routine files use, so tests run on a fake.
 *
 * A file runs only if the user approved the exact text (a hash). A new file, a changed file, or a
 * file written by another program, an agent included, is "not approved" until the user approves
 * it again in Klip. Nothing here is reachable from the bridge: only the user's clicks, over IPC,
 * create, save, approve or delete an action.
 */

import { join } from 'node:path'
import { ACTION_FILE_LIMITS, actionCard, actionInputs, actionLine, actionPrompt, cleanAnswers, fileRecipients, parseActionFile, type ActionFile } from '@shared/action-file'
import { ID_RULE, docIdOf } from '@shared/doc-file'
import type { ActionFileView } from '@shared/ipc'
import { actionRunLabel } from '@shared/routine-run'
import { routineHash, type RoutineFs, type RoutineStore } from './routine-files'

/** The store key for approvals. Hashes only, never the text. */
const KEY = 'actionFiles'

interface Kept {
  /** The hash of the text the user approved, or null. */
  approved: string | null
}

interface Item {
  id: string
  fileName: string
  mtimeMs: number
  size: number
  hash: string
  file: ActionFile | null
  error: string | null
}

type Ok = { ok: true } | { ok: false; error: string }
export type ActionRun = { ok: true; display: string; prompt: string; glance: boolean } | { ok: false; error: string }

function parseKept(v: unknown): Record<string, Kept> {
  const out: Record<string, Kept> = {}
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return out
  for (const [id, raw] of Object.entries(v as Record<string, unknown>)) {
    if (docIdOf(`${id}.md`) === null || typeof raw !== 'object' || raw === null) continue
    const o = raw as Record<string, unknown>
    out[id] = { approved: typeof o.approved === 'string' && /^[a-f0-9]{32}$/.test(o.approved) ? o.approved : null }
  }
  return out
}

export class ActionFiles {
  private items: Item[] = []
  private kept: Record<string, Kept>

  constructor(
    readonly dir: string,
    private store: RoutineStore,
    private disk: RoutineFs,
    private changed: () => void,
  ) {
    this.kept = parseKept(store.get<unknown>(KEY, {}))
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
    const before = JSON.stringify(this.items.map((i) => [i.id, i.hash, i.error]))
    const next: Item[] = []
    for (const f of this.disk.list(this.dir).slice(0, ACTION_FILE_LIMITS.files)) {
      const id = docIdOf(f.name)
      // A .md file that can't be an action is listed with the reason, not silently ignored.
      if (id === null) {
        next.push({ id: f.name, fileName: f.name, mtimeMs: f.mtimeMs, size: f.size, hash: '', file: null, error: ID_RULE })
        continue
      }
      const old = this.items.find((i) => i.fileName === f.name)
      if (old && old.mtimeMs === f.mtimeMs && old.size === f.size) {
        next.push(old)
        continue
      }
      if (f.size > ACTION_FILE_LIMITS.bytes) {
        next.push({ id, fileName: f.name, mtimeMs: f.mtimeMs, size: f.size, hash: '', file: null, error: `The file is over ${ACTION_FILE_LIMITS.bytes / 1024} KB.` })
        continue
      }
      try {
        const source = this.disk.read(join(this.dir, f.name))
        const parsed = parseActionFile(id, source)
        next.push({ id, fileName: f.name, mtimeMs: f.mtimeMs, size: f.size, hash: routineHash(source), file: parsed.ok ? parsed.file : null, error: parsed.ok ? null : parsed.error })
      } catch {
        next.push({ id, fileName: f.name, mtimeMs: f.mtimeMs, size: f.size, hash: '', file: null, error: 'Klip couldn’t read this file.' })
      }
    }
    this.items = next.sort((a, b) => a.id.localeCompare(b.id))
    return JSON.stringify(this.items.map((i) => [i.id, i.hash, i.error])) !== before
  }

  private find(id: string): Item | undefined {
    return this.items.find((x) => x.id === id)
  }

  private status(i: Item): ActionFileView['status'] {
    if (!i.file) return 'invalid'
    const k = this.kept[i.id]
    if (!k || k.approved === null) return 'new'
    return k.approved === i.hash ? 'ready' : 'changed'
  }

  private persist(): void {
    this.store.set(KEY, this.kept)
  }

  views(): ActionFileView[] {
    return this.items.map((i) => {
      const f = i.file
      return {
        id: i.id,
        fileName: i.fileName,
        name: f?.name ?? i.id,
        line: f ? actionLine(f) : '',
        status: this.status(i),
        error: i.error,
        desktop: f?.desktop ?? 'look',
        lines: f ? actionCard(f) : [],
        inputs: f ? actionInputs(f) : [],
        recipients: f ? fileRecipients(f) : [],
      }
    })
  }

  /** Valid, and the text on disk is the text the user approved. Looks at the folder again first. */
  runnable(id: string): boolean {
    this.reload()
    return this.approvedNow(id)
  }

  private approvedNow(id: string): boolean {
    const i = this.find(id)
    return Boolean(i?.file) && this.status(i!) === 'ready'
  }

  /**
   * The text to send for a run. Re-reads the folder first, so a file changed a moment ago is
   * caught here and not run. `answers` comes from the renderer and is checked against the
   * file's own inputs.
   */
  run(id: string, answers: unknown, today: string): ActionRun {
    this.reload()
    const i = this.find(id)
    if (!i) return { ok: false, error: 'That routine is gone.' }
    if (!i.file) return { ok: false, error: i.error ?? 'Klip can’t use this file.' }
    if (!this.approvedNow(id)) return { ok: false, error: 'Review and approve this routine first.' }
    const clean = cleanAnswers(actionInputs(i.file), answers)
    if (typeof clean === 'string') return { ok: false, error: clean }
    return { ok: true, display: actionRunLabel(i.file.name), prompt: actionPrompt(i.file, clean, today), glance: i.file.desktop === 'look' }
  }

  /**
   * The user approved the text they are looking at. `seen` is that text: if the file on disk is
   * different (it changed after the editor read it), nothing is approved, so a click can never
   * approve words the user didn't see.
   */
  approve(id: string, seen: string): Ok {
    this.reload()
    const i = this.find(id)
    if (!i?.file) return { ok: false, error: 'That file isn’t a valid routine.' }
    let now: string
    try {
      now = this.disk.read(join(this.dir, i.fileName))
    } catch {
      return { ok: false, error: 'Klip couldn’t read this file.' }
    }
    if (routineHash(now) !== i.hash || routineHash(seen) !== i.hash) return { ok: false, error: 'The file changed while you were looking at it. Look at it again, then approve.' }
    this.kept[id] = { approved: i.hash }
    this.persist()
    this.changed()
    return { ok: true }
  }

  /**
   * Delete an action: its file goes to the Trash (so it can be put back), and Klip forgets the
   * approval. A file put back, or written again with the same name and text, starts as new.
   */
  async remove(id: string, trash: (path: string) => Promise<void>): Promise<Ok> {
    const i = this.find(id)
    if (!i) return { ok: false, error: 'That routine is already gone.' }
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
    const i = this.find(id)
    if (!i) return { ok: false, error: 'That file is gone.' }
    try {
      return { ok: true, text: this.disk.read(join(this.dir, i.fileName)) }
    } catch {
      return { ok: false, error: 'Klip couldn’t read this file.' }
    }
  }

  /**
   * Save text from Klip's editor and approve it: the user wrote or read all of it there and
   * pressed Save. It must be a valid action, so the folder never gets a file Klip can't use.
   * `id` null makes a new file named after the action (`cold-outreach`, then `cold-outreach-2`).
   */
  save(id: string | null, text: string): { ok: true; id: string } | { ok: false; error: string } {
    let target = id
    if (target === null) {
      const probe = parseActionFile('draft', text)
      const base = (probe.ok ? probe.file.name : 'action').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'action'
      for (let n = 1; n <= 50 && target === null; n++) {
        const candidate = n === 1 ? base : `${base}-${n}`
        if (!this.items.some((x) => x.id === candidate)) target = candidate
      }
      if (target === null) return { ok: false, error: 'Klip couldn’t pick a file name. Rename a routine and try again.' }
    } else if (!this.items.some((x) => x.id === target)) {
      return { ok: false, error: 'That file is gone.' }
    }
    const parsed = parseActionFile(target, text)
    if (!parsed.ok) return { ok: false, error: parsed.error }
    const body = text.endsWith('\n') ? text : `${text}\n`
    try {
      const path = join(this.dir, `${target}.md`)
      if (id === null) {
        this.disk.mkdir(this.dir)
        this.disk.create(path, body)
      } else this.disk.write(path, body)
    } catch {
      return { ok: false, error: 'Klip couldn’t save the file.' }
    }
    this.reload()
    const i = this.find(target)
    if (!i?.file || i.hash !== routineHash(body)) return { ok: false, error: 'The file changed as it was saved. Look at it again.' }
    this.kept[target] = { approved: i.hash }
    this.persist()
    this.changed()
    return { ok: true, id: target }
  }

  fileName(id: string): string | null {
    return this.find(id)?.fileName ?? null
  }
}
