/**
 * The disk, as far as habit memory uses it (docs/20-habit-memory.md section 3, D68). One small
 * interface so the log and habits.md run on a fake disk in tests, and the modes are set in one
 * place: the folder is 0700, every file is 0600, and a rewrite goes through a temp file and a
 * rename so a crash never leaves half a file.
 */

import { appendFileSync, chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'

export interface HabitDisk {
  exists(path: string): boolean
  /** Creates the folder (and parents) with mode 0700. */
  mkdir(dir: string): void
  /** Throws if the file is missing. */
  read(path: string): string
  /** Appends, creating the file with mode 0600. */
  append(path: string, text: string): void
  /** Replaces the file in one step: a 0600 temp file in the same folder, then a rename. */
  writeAtomic(path: string, text: string): void
  remove(path: string): void
  /** Removes the habits folder and everything in it. */
  removeDir(dir: string): void
}

export const realHabitDisk: HabitDisk = {
  exists: (p) => existsSync(p),
  mkdir: (dir) => {
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    chmodSync(dir, 0o700)
  },
  read: (p) => readFileSync(p, 'utf8'),
  append: (p, text) => {
    appendFileSync(p, text, { encoding: 'utf8', mode: 0o600 })
    chmodSync(p, 0o600)
  },
  writeAtomic: (p, text) => {
    const tmp = `${p}.${randomBytes(6).toString('hex')}.tmp`
    try {
      writeFileSync(tmp, text, { encoding: 'utf8', mode: 0o600, flag: 'wx' })
      renameSync(tmp, p)
    } finally {
      rmSync(tmp, { force: true })
    }
  },
  remove: (p) => rmSync(p, { force: true }),
  removeDir: (dir) => rmSync(dir, { recursive: true, force: true }),
}
