/**
 * Notes: the one kind of file an agent can hand the user (`save_note`, D43). Pure helpers for
 * the file name and the path, so "the path can never leave the task's folder" is a property we
 * can test. The write itself is in main/notes.ts.
 */

export const MAX_NOTE_BYTES = 64 * 1024
export const MAX_NOTES_PER_TASK = 5
export const MAX_NOTE_TITLE_CHARS = 120
export const MAX_NOTE_NAME_CHARS = 60

export type NoteFormat = 'md' | 'txt'

export function isNoteFormat(v: unknown): v is NoteFormat {
  return v === 'md' || v === 'txt'
}

/** UTF-8 size of a note's text, the number the limit and the card use. */
export function noteBytes(text: string): number {
  return new TextEncoder().encode(text).length
}

/**
 * A safe file name from a title: letters, digits, space, dot, dash and underscore; no leading
 * dot; at most MAX_NOTE_NAME_CHARS before the extension; the extension is the chosen format,
 * whatever the title said. Always a plain leaf name.
 */
export function sanitizeNoteName(title: string, format: NoteFormat): string {
  const cleaned = title
    .normalize('NFKD')
    .replace(/[^A-Za-z0-9 ._-]+/g, ' ')
    .replace(/\.(md|txt|markdown)$/i, '')
    .replace(/\.{2,}/g, '.')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[.\s_-]+/, '')
    .replace(/[.\s]+$/, '')
  const stem = [...(cleaned || 'Note')].slice(0, MAX_NOTE_NAME_CHARS).join('').replace(/[.\s]+$/, '') || 'Note'
  return `${stem}.${format}`
}

/** The name, or the name with -2, -3 … before the extension, so it isn't in `existing`. */
export function uniqueNoteName(name: string, existing: ReadonlySet<string>): string {
  if (!existing.has(name)) return name
  const dot = name.lastIndexOf('.')
  const stem = dot > 0 ? name.slice(0, dot) : name
  const ext = dot > 0 ? name.slice(dot) : ''
  for (let n = 2; n < 10_000; n++) {
    const next = `${stem}-${n}${ext}`
    if (!existing.has(next)) return next
  }
  return `${stem}-${Date.now()}${ext}`
}

/** Whether `name` is one plain file name: no separator, no NUL, not "." or "..". */
export function isLeafName(name: string): boolean {
  return name.length > 0 && name !== '.' && name !== '..' && !name.includes('/') && !name.includes('\\') && !name.includes('\0')
}

/**
 * `dir/name` when `name` is a plain leaf and the result stays under `dir`; otherwise null.
 * `dir` is the task's notes folder (absolute, no trailing slash). Lexical only: main/notes.ts
 * also refuses symlinks when it writes.
 */
export function noteLeaf(dir: string, name: string): string | null {
  if (!isLeafName(name) || dir.includes('\0') || !dir.startsWith('/')) return null
  const base = dir.replace(/\/+$/, '')
  const full = `${base}/${name}`
  return full.startsWith(`${base}/`) && !full.slice(base.length + 1).includes('/') ? full : null
}

/** Only these names are ever opened or revealed from the chat: a note this module could have made. */
export function isNoteFileName(name: string): boolean {
  return isLeafName(name) && /^[A-Za-z0-9][A-Za-z0-9 ._-]*\.(md|txt)$/.test(name) && !name.includes('..')
}

/** A folder id (helper id or task id) that cannot be anything but one path segment. */
export function isSafeId(id: string): boolean {
  return /^[A-Za-z0-9_-]{1,64}$/.test(id)
}

/** "2.1 KB" for the card and the file row. */
export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`
}
