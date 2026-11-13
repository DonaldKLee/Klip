/**
 * A disk in memory for habit-memory tests. It keeps each file's mode and every text ever written
 * (temp files included), so a privacy test can scan all of it, not only what is left at the end.
 */

import type { HabitDisk } from './disk'

export class FakeHabitDisk implements HabitDisk {
  files = new Map<string, { text: string; mode: number }>()
  dirs = new Map<string, number>()
  /** Every text written, in order, with where it went. */
  written: Array<{ path: string; text: string }> = []
  atomicWrites = 0
  /** Make the next write throw (a full disk). */
  failNext = false

  private check(): void {
    if (this.failNext) {
      this.failNext = false
      throw new Error('disk full')
    }
  }

  private parentExists(path: string): boolean {
    return this.dirs.has(path.slice(0, path.lastIndexOf('/')))
  }

  exists(path: string): boolean {
    return this.files.has(path) || this.dirs.has(path)
  }

  mkdir(dir: string): void {
    this.dirs.set(dir, 0o700)
  }

  read(path: string): string {
    const f = this.files.get(path)
    if (!f) throw new Error('ENOENT')
    return f.text
  }

  append(path: string, text: string): void {
    this.check()
    if (!this.parentExists(path)) throw new Error('ENOENT')
    const f = this.files.get(path)
    this.files.set(path, { text: (f?.text ?? '') + text, mode: f?.mode ?? 0o600 })
    this.written.push({ path, text })
  }

  writeAtomic(path: string, text: string): void {
    this.check()
    if (!this.parentExists(path)) throw new Error('ENOENT')
    this.written.push({ path: `${path}.tmp`, text })
    this.files.set(path, { text, mode: 0o600 })
    this.atomicWrites++
  }

  remove(path: string): void {
    this.files.delete(path)
  }

  removeDir(dir: string): void {
    for (const p of [...this.files.keys()]) if (p === dir || p.startsWith(`${dir}/`)) this.files.delete(p)
    for (const d of [...this.dirs.keys()]) if (d === dir || d.startsWith(`${dir}/`)) this.dirs.delete(d)
  }

  /** Everything under `dir`, now. */
  under(dir: string): string[] {
    return [...this.files.keys(), ...this.dirs.keys()].filter((p) => p === dir || p.startsWith(`${dir}/`))
  }
}
