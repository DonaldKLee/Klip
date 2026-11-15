/**
 * Doodle mode marks (.kiro/specs/doodle-mode). Display only: a mark is a fixed shape anchored to a
 * rectangle on one window. The whole message is checked before anything is shown; one bad mark
 * rejects all of it.
 */

export const MARK_KINDS = ['circle', 'arrow', 'underline', 'box', 'highlight', 'badge', 'cross', 'note'] as const
export type MarkKind = (typeof MARK_KINDS)[number]

export const MAX_MARKS = 12
export const MAX_NOTE_CHARS = 600
export const MAX_LABEL_CHARS = 80
/** Pointer marks fade after this; notes stay until closed. */
export const POINTER_TTL_MS = 30_000

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface Mark {
  id: string
  kind: MarkKind
  /** Window-relative rectangle the mark is anchored to, in points. */
  rect: Rect
  /** The number on a badge, 1-99. */
  n?: number
  /** For an arrow: where it points to, window-relative. */
  to?: { x: number; y: number }
  /** A note's text, or a short label. Plain text only. */
  text?: string
  /** What the marked element is called on screen, for the chat line. */
  label?: string
}

export interface DoodleMessage {
  windowId: string
  /** The window's size when the marks were placed. */
  window: Rect
  marks: Mark[]
  /** Marks that could not be placed, each with the reason, for the chat line. */
  unplaced?: string[]
  /** A microphone or camera was in use when the marks were drawn (a call, maybe a screen share). */
  call?: boolean
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e6

function parseRect(v: unknown): Rect | null {
  if (!isObj(v) || !num(v.x) || !num(v.y) || !num(v.width) || !num(v.height) || v.width < 0 || v.height < 0) return null
  return { x: v.x, y: v.y, width: v.width, height: v.height }
}

export function parseMark(v: unknown): Mark | null {
  if (!isObj(v) || typeof v.id !== 'string' || v.id.length === 0 || v.id.length > 40) return null
  if (typeof v.kind !== 'string' || !(MARK_KINDS as readonly string[]).includes(v.kind)) return null
  const kind = v.kind as MarkKind
  const rect = parseRect(v.rect)
  if (!rect) return null
  const mark: Mark = { id: v.id, kind, rect }
  if (v.n !== undefined) {
    if (!Number.isInteger(v.n) || (v.n as number) < 1 || (v.n as number) > 99) return null
    mark.n = v.n as number
  }
  if (v.to !== undefined) {
    if (!isObj(v.to) || !num(v.to.x) || !num(v.to.y)) return null
    mark.to = { x: v.to.x, y: v.to.y }
  }
  if (v.text !== undefined) {
    if (typeof v.text !== 'string') return null
    // eslint-disable-next-line no-control-regex
    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v.text)) return null
    if ([...v.text].length > (kind === 'note' ? MAX_NOTE_CHARS : MAX_LABEL_CHARS)) return null
    mark.text = v.text
  }
  if (v.label !== undefined) {
    if (typeof v.label !== 'string' || [...v.label].length > MAX_LABEL_CHARS) return null
    mark.label = v.label
  }
  if (kind === 'note' && !mark.text) return null
  if (kind === 'badge' && mark.n === undefined) return null
  if (kind === 'arrow' && !mark.to) return null
  return mark
}

/** The whole message, or null. Never a partial list. */
export function parseDoodle(v: unknown): DoodleMessage | null {
  if (!isObj(v) || typeof v.windowId !== 'string' || v.windowId.length === 0 || v.windowId.length > 80) return null
  const window = parseRect(v.window)
  if (!window || !Array.isArray(v.marks) || v.marks.length > MAX_MARKS) return null
  const marks: Mark[] = []
  for (const raw of v.marks) {
    const m = parseMark(raw)
    if (!m) return null
    marks.push(m)
  }
  if (new Set(marks.map((m) => m.id)).size !== marks.length) return null
  let unplaced: string[] | undefined
  if (v.unplaced !== undefined) {
    if (!Array.isArray(v.unplaced) || v.unplaced.length > MAX_MARKS || !v.unplaced.every((u) => typeof u === 'string' && u.length <= 160)) return null
    unplaced = v.unplaced as string[]
  }
  if (v.call !== undefined && typeof v.call !== 'boolean') return null
  return { windowId: v.windowId, window, marks, ...(unplaced ? { unplaced } : {}), ...(v.call === true ? { call: true } : {}) }
}

const within = (r: Rect, w: Rect) => r.x >= 0 && r.y >= 0 && r.x + r.width <= w.width && r.y + r.height <= w.height

/**
 * The marks after the window moved, scrolled or resized. `dy`/`dx` are how far the content moved.
 * A resize drops everything (the layout changed); a scroll shifts marks and drops any that leave the window.
 */
export function reanchor(marks: readonly Mark[], before: Rect, after: Rect, shift: { dx: number; dy: number }): Mark[] {
  if (before.width !== after.width || before.height !== after.height) return []
  const out: Mark[] = []
  for (const m of marks) {
    const rect = { ...m.rect, x: m.rect.x + shift.dx, y: m.rect.y + shift.dy }
    if (!within(rect, after)) continue
    out.push({ ...m, rect, ...(m.to ? { to: { x: m.to.x + shift.dx, y: m.to.y + shift.dy } } : {}) })
  }
  return out
}

/** Marks still alive `ageMs` after they were placed: notes always, pointers for POINTER_TTL_MS. */
export function alive(marks: readonly Mark[], ageMs: number): Mark[] {
  return marks.filter((m) => m.kind === 'note' || ageMs < POINTER_TTL_MS)
}

/** What the user dismissed from the marks with this id: some marks, or all of them. */
export interface Dismissed {
  windowId: string
  ids: readonly string[]
  all: boolean
}

/**
 * An update from the agent minus what the user already dismissed. Re-placing marks after a scroll sends
 * the same set again; a mark the user removed, or a set they cleared, must not come back.
 */
export function withoutDismissed(msg: DoodleMessage | null, dismissed: Dismissed | null): DoodleMessage | null {
  if (!msg) return null
  if (!dismissed || dismissed.windowId !== msg.windowId) return msg.marks.length > 0 ? msg : null
  if (dismissed.all) return null
  const marks = msg.marks.filter((m) => !dismissed.ids.includes(m.id))
  return marks.length > 0 ? { ...msg, marks } : null
}

const KIND_WORDS: Record<MarkKind, string> = { circle: 'circled', arrow: 'arrow from', underline: 'underlined', box: 'boxed', highlight: 'highlighted', badge: 'step', cross: 'crossed out', note: 'note' }

/** The chat line for a set of marks: words, so it works with a screen reader and when a mark could not be placed. */
export function describeMarks(msg: DoodleMessage): string {
  const parts = msg.marks.map((m) => {
    const what = m.label ? `“${m.label}”` : 'an item'
    if (m.kind === 'badge') return `${m.n}. ${what}`
    if (m.kind === 'note') return `note near ${what}`
    return `${KIND_WORDS[m.kind]} ${what}`
  })
  const missed = msg.unplaced?.length ? ` Could not place ${msg.unplaced.length === 1 ? 'one mark' : `${msg.unplaced.length} marks`}.` : ''
  return `Klip marked on screen: ${parts.join('; ')}.${missed}`
}

/**
 * What goes on screen while a call may be sharing it. Notes carry words (maybe about a bank page), so unless the
 * user allowed them during calls their text goes to the chat and only the shapes are drawn. Not in a call: unchanged.
 */
export function forCall(msg: DoodleMessage, allowNotesInCalls: boolean): { shown: DoodleMessage | null; held: Mark[] } {
  if (msg.call !== true || allowNotesInCalls) return { shown: msg, held: [] }
  const held = msg.marks.filter((m) => m.kind === 'note')
  const marks = msg.marks.filter((m) => m.kind !== 'note')
  return { shown: marks.length > 0 ? { ...msg, marks } : null, held }
}

/** The chat line for notes held back during a call: the words, so nothing is lost. */
export function describeHeldNotes(held: readonly Mark[]): string {
  const lines = held.map((m) => `• ${m.label ? `Near “${m.label}”: ` : ''}${m.text ?? ''}`)
  return `A microphone or camera is on, so Klip kept ${held.length === 1 ? 'a note' : `${held.length} notes`} off your screen in case you are sharing it:\n${lines.join('\n')}`
}
