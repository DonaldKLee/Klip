/**
 * Files and images a user attaches to a message. The renderer reads each file to base64
 * and sends it with the prompt; the main process writes it into the task's working folder
 * and tells the agent where to find it. Any of the three agent CLIs can then read the
 * file (or, for an image, look at it) with its own tools — no per-CLI image API.
 *
 * This module is pure (no Node or DOM): it only validates and names attachments, so the
 * same rules run in the renderer, the main process, and tests.
 */

export interface Attachment {
  /** The name the user's file had, for the chat and for naming the saved copy. */
  name: string
  /** MIME type the OS reported, or '' if unknown. Only used to tell images apart. */
  mime: string
  /** File contents as base64 (no data: prefix). */
  data: string
}

/** One attachment after it is saved, as the agent is told about it. */
export interface SavedAttachment {
  name: string
  /** Absolute path in the task's working folder. */
  path: string
  isImage: boolean
}

/** Per message and per file. An agent CLI prompt and a base64 blob both have limits. */
export const MAX_ATTACHMENTS = 6
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024
/** base64 is about 4/3 the byte size; cap the encoded string a little above that. */
export const MAX_ATTACHMENT_B64 = Math.ceil((MAX_ATTACHMENT_BYTES * 4) / 3) + 1024

const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'heic', 'heif', 'svg', 'tiff'])
const BASE64_RE = /^[A-Za-z0-9+/]*={0,2}$/

export function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
}

export function isImageName(name: string, mime = ''): boolean {
  return mime.startsWith('image/') || IMAGE_EXT.has(extensionOf(name))
}

/**
 * A safe, unique base filename: strips any path, keeps letters, numbers, dot, dash and
 * underscore, caps the length, and prefixes an index so two files named the same don't
 * collide. Never escapes the folder (no "/", no "..").
 */
export function safeFileName(raw: string, index: number): string {
  const base = raw.replace(/^.*[\\/]/, '').replace(/\u0000/g, '')
  // Dots collapse to one so a name never holds "..", then leading dots go (no hidden files).
  let cleaned = base.replace(/[^A-Za-z0-9._-]/g, '_').replace(/\.{2,}/g, '.').replace(/^\.+/, '').replace(/_{2,}/g, '_')
  if (cleaned.length > 80) {
    // Keep a short extension. The cut can land on a dot, so trim dots off the stem before joining.
    const ext = extensionOf(cleaned).slice(0, 10)
    const stem = cleaned.slice(0, 70).replace(/\.+$/, '')
    cleaned = ext ? `${stem}.${ext}` : stem
  }
  if (!cleaned || cleaned === '.' || cleaned === '..') cleaned = 'file'
  return `${index + 1}-${cleaned}`
}

export type AttachmentError = 'too_many' | 'empty' | 'too_big' | 'bad_data' | 'bad_name'

/** Check one attachment from untrusted input (the renderer or an older build). */
export function validateAttachment(a: unknown): { ok: true; value: Attachment } | { ok: false; error: AttachmentError } {
  if (!a || typeof a !== 'object') return { ok: false, error: 'bad_data' }
  const o = a as Record<string, unknown>
  if (typeof o.name !== 'string' || o.name.length === 0 || o.name.length > 1024) return { ok: false, error: 'bad_name' }
  if (typeof o.data !== 'string') return { ok: false, error: 'bad_data' }
  if (o.data.length === 0) return { ok: false, error: 'empty' }
  if (o.data.length > MAX_ATTACHMENT_B64) return { ok: false, error: 'too_big' }
  if (!BASE64_RE.test(o.data)) return { ok: false, error: 'bad_data' }
  const mime = typeof o.mime === 'string' && o.mime.length <= 256 ? o.mime : ''
  return { ok: true, value: { name: o.name, mime, data: o.data } }
}

/** Validate a list of attachments, dropping bad ones, up to the per-message limit. */
export function parseAttachments(v: unknown): Attachment[] {
  if (!Array.isArray(v)) return []
  const out: Attachment[] = []
  for (const a of v) {
    if (out.length >= MAX_ATTACHMENTS) break
    const r = validateAttachment(a)
    if (r.ok) out.push(r.value)
  }
  return out
}

/** The note added to the agent's prompt so it knows the files are there and how to use them. */
export function attachmentPrompt(saved: readonly SavedAttachment[]): string {
  if (saved.length === 0) return ''
  const lines = saved.map((s) => `- ${s.path}${s.isImage ? ' (an image)' : ''}`)
  const anyImage = saved.some((s) => s.isImage)
  const how = anyImage ? 'Read the files, and look at any images, before you answer or act.' : 'Read the files before you answer or act.'
  return `The user attached ${saved.length === 1 ? 'a file' : `${saved.length} files`} for this message, saved on this Mac:\n${lines.join('\n')}\n${how}\n\n`
}

/** A short line for the chat bubble, e.g. "📎 resume.pdf, chart.png". */
export function attachmentSummary(names: readonly string[]): string {
  return names.length ? `📎 ${names.join(', ')}` : ''
}
