/**
 * Writing a note (D43): the only file an agent can have Klip write. The policy engine decides
 * first; this module then writes into that task's own folder and nowhere else:
 * `<workspace>/<helper id>/notes/<task id>/`. The name is derived from the title, the path is
 * checked to be one segment under the folder, symlinks are refused, and the file is created
 * exclusively (mode 0600), so nothing is ever overwritten.
 */

import { closeSync, constants, existsSync, lstatSync, mkdirSync, openSync, readdirSync, realpathSync, unlinkSync, writeSync } from 'node:fs'
import { join, sep } from 'node:path'
import { MAX_NOTE_BYTES, isNoteFileName, isSafeId, noteBytes, noteLeaf, sanitizeNoteName, uniqueNoteName, type NoteFormat } from '@shared/notes'

export type WriteResult = { ok: true; name: string; bytes: number } | { ok: false; error: string }

/** The task's notes folder (not created), or null when an id isn't a plain id. */
export function notesDir(workDir: string, helperId: string, taskId: string): string | null {
  return isSafeId(helperId) && isSafeId(taskId) ? join(workDir, helperId, 'notes', taskId) : null
}

/** Make the folder (0700) and return its real path, or null if any part of it is a symlink or sits outside the workspace. */
function ensureDir(workDir: string, dir: string): string | null {
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const root = realpathSync(workDir)
  // Every folder from the workspace down must be a real directory, not a link.
  let at = workDir
  for (const part of dir.slice(workDir.length).split(sep).filter(Boolean)) {
    at = join(at, part)
    const st = lstatSync(at)
    if (st.isSymbolicLink() || !st.isDirectory()) return null
  }
  const real = realpathSync(dir)
  return real === root || real.startsWith(root + sep) ? real : null
}

export function writeNote(workDir: string, helperId: string, taskId: string, title: string, format: NoteFormat, text: string): WriteResult {
  const dir = notesDir(workDir, helperId, taskId)
  if (!dir) return { ok: false, error: 'Couldn’t save: this task has no folder.' }
  const bytes = noteBytes(text)
  if (bytes === 0 || bytes > MAX_NOTE_BYTES) return { ok: false, error: `Couldn’t save: a note is 1 byte to ${MAX_NOTE_BYTES / 1024} KB.` }
  let fd: number | null = null
  let path: string | null = null
  try {
    const real = ensureDir(workDir, dir)
    if (!real) return { ok: false, error: 'Couldn’t save: the notes folder isn’t where it should be.' }
    const name = uniqueNoteName(sanitizeNoteName(title, format), new Set(readdirSync(real)))
    path = noteLeaf(real, name)
    if (!path) return { ok: false, error: 'Couldn’t save: that isn’t a file name Klip can use.' }
    // O_EXCL: fail rather than overwrite. O_NOFOLLOW: never write through a link.
    fd = openSync(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600)
    writeSync(fd, text, null, 'utf8')
    closeSync(fd)
    fd = null
    return { ok: true, name, bytes }
  } catch (err) {
    if (fd !== null) {
      try {
        closeSync(fd)
      } catch {
        // already closed
      }
    }
    if (path && fd !== null) {
      try {
        unlinkSync(path)
      } catch {
        // nothing to clean up
      }
    }
    return { ok: false, error: `Couldn’t save: ${err instanceof Error ? err.message : 'the file couldn’t be written.'}` }
  }
}

/**
 * The real path of a note this module wrote, rebuilt from ids and a file name (never from a
 * path a renderer sent), or null. Used by Open and Reveal in Finder.
 */
export function notePath(workDir: string, helperId: string, taskId: string, name: string): string | null {
  const dir = notesDir(workDir, helperId, taskId)
  if (!dir || !isNoteFileName(name)) return null
  const leaf = noteLeaf(dir, name)
  if (!leaf || !existsSync(leaf)) return null
  try {
    if (lstatSync(leaf).isSymbolicLink()) return null
    const root = realpathSync(workDir)
    const real = realpathSync(leaf)
    return real.startsWith(root + sep) ? real : null
  } catch {
    return null
  }
}
