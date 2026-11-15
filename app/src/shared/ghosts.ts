/**
 * Ghost identities. A look (color) owns its identity: the first time a color appears it
 * gets a Halloween name, and from then on that color always comes back with the same
 * name, costume, hairstyle and personality, even after the ghost is closed.
 */

import { isPossessing, type GhostState } from './ghost-state'
import type { ModelChoice } from './models'
import type { CostumeId, HairId } from './achievements'
import type { HelperAsk } from './policy'
import type { TemplateId } from './templates'
import type { Personality } from './traits'

export const MAX_GHOSTS = 5

export type LookId = 'mist' | 'frost' | 'ember' | 'moss' | 'dusk' | 'rose'

/** In the order new ghosts get them; colors sampled from the sticker sheet. */
export const LOOKS: readonly { id: LookId; name: string; hue: string }[] = [
  { id: 'mist', name: 'Mist', hue: '#e4dcfb' },
  { id: 'frost', name: 'Frost', hue: '#7ed5fc' },
  { id: 'ember', name: 'Ember', hue: '#fdc36d' },
  { id: 'moss', name: 'Moss', hue: '#aff6a3' },
  { id: 'dusk', name: 'Dusk', hue: '#c8a8fb' },
  { id: 'rose', name: 'Rose', hue: '#f9a8c9' },
]

export const HALLOWEEN_NAMES: readonly string[] = [
  'Pumpkin', 'Wisp', 'Bramble', 'Mortimer', 'Hollow', 'Gourd', 'Raven', 'Cobweb', 'Bones', 'Midnight',
  'Hex', 'Fang', 'Willow', 'Grimsby', 'Marrow', 'Nettle', 'Moth', 'Thistle', 'Murk', 'Tombsley',
  'Sable', 'Cinder', 'Batsy', 'Crypt', 'Gloam', 'Mallow', 'Rattle', 'Shroud', 'Vesper', 'Wraith',
]

export function isLook(v: unknown): v is LookId {
  return typeof v === 'string' && LOOKS.some((l) => l.id === v)
}

export interface Identity {
  name: string
  costume: CostumeId | null
  hair?: HairId | null
  personality?: Personality
  model?: ModelChoice | null
  /** The helper template it started from, its role, and how it asks. */
  template?: TemplateId | null
  role?: string
  ask?: HelperAsk | null
  lookOnly?: boolean
}

type Kept = 'hair' | 'personality' | 'model' | 'template' | 'role' | 'ask' | 'lookOnly'

/** What each color is called and wears, kept across closing and reopening ghosts. */
export type RememberedLooks = Partial<Record<LookId, Identity>>

/**
 * The identity for a new ghost: the first color no current ghost uses, with the name and
 * costume that color had before. A color seen for the first time gets a name that no
 * other color has ever had. `rand` returns [0, 1). Returns null at MAX_GHOSTS.
 */
export function pickIdentity(
  taken: readonly { name: string; look: LookId }[],
  remembered: RememberedLooks,
  rand: () => number,
): ({ name: string; look: LookId; costume: CostumeId | null } & Pick<Identity, Kept>) | null {
  if (taken.length >= MAX_GHOSTS) return null
  const usedLooks = new Set(taken.map((t) => t.look))
  const look = LOOKS.find((l) => !usedLooks.has(l.id))!.id
  const known = remembered[look]
  if (known) return { look, name: known.name, costume: known.costume, hair: known.hair ?? null, personality: known.personality, model: known.model ?? null, template: known.template ?? null, role: known.role ?? '', ask: known.ask ?? null, lookOnly: known.lookOnly === true }
  const usedNames = new Set([...taken.map((t) => t.name), ...Object.values(remembered).map((r) => r!.name)])
  const free = HALLOWEEN_NAMES.filter((n) => !usedNames.has(n))
  const name = free[Math.min(free.length - 1, Math.floor(rand() * free.length))]!
  return { name, look, costume: null }
}

/** The remembered identities, updated with what the given ghosts are called and wear now. */
export function rememberLooks(remembered: RememberedLooks, ghosts: readonly ({ look: LookId; name: string; costume: CostumeId | null } & Pick<Identity, Kept>)[]): RememberedLooks {
  const next: RememberedLooks = { ...remembered }
  for (const g of ghosts) next[g.look] = { name: g.name, costume: g.costume, hair: g.hair ?? null, personality: g.personality, model: g.model ?? null, template: g.template ?? null, role: g.role ?? '', ask: g.ask ?? null, lookOnly: g.lookOnly === true }
  return next
}

/**
 * The remembered identities after a ghost moves from color `from` to color `to` (which no
 * open ghost uses). The ghost takes its identity with it; whatever a closed ghost left
 * under `to` moves to `from`, so no remembered name or outfit is lost and names stay unique.
 */
export function changeLook(remembered: RememberedLooks, from: LookId, to: LookId): RememberedLooks {
  const next: RememberedLooks = { ...remembered }
  const leaving = remembered[from]
  const waiting = remembered[to]
  if (leaving) next[to] = leaving
  else delete next[to]
  if (waiting) next[from] = waiting
  else delete next[from]
  return next
}

export const MAX_NAME_LENGTH = 24

/** The first agent is always called this. It can't be renamed or closed, and "Hey Klip" goes to it (D78). */
export const KLIP_NAME = 'Klip'

/**
 * The saved records with exactly one primary agent (Klip), and it first. Nothing marked: the first
 * record becomes Klip (an older install's oldest agent). Several marked: the first of them keeps it.
 * Other agents named Klip get a free Halloween name, so the name stays Klip's alone.
 */
export function withPrimary<T extends { name: string; look: LookId; primary?: boolean }>(records: readonly T[]): T[] {
  if (records.length === 0) return []
  const at = Math.max(0, records.findIndex((r) => r.primary === true))
  const taken = new Set(records.map((r) => r.name.toLocaleLowerCase()))
  const free = HALLOWEEN_NAMES.filter((n) => !taken.has(n.toLocaleLowerCase()))
  const out = records.map((r, i) => {
    if (i === at) return { ...r, name: KLIP_NAME, primary: true }
    const { primary: _drop, ...rest } = r
    return (rest.name.toLocaleLowerCase() === KLIP_NAME.toLocaleLowerCase() ? { ...rest, name: free.shift() ?? `Ghost ${i + 1}` } : rest) as T
  })
  const [first] = out.splice(at, 1)
  return [first!, ...out]
}

/**
 * Check a name the user typed. Trims and collapses spaces; rejects empty, too long,
 * control characters, and any name another color already has (case-insensitive).
 */
export function validateName(raw: string, look: LookId, remembered: RememberedLooks, primary = false): { ok: true; name: string } | { ok: false; error: string } {
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(raw)) return { ok: false, error: 'Names can’t contain line breaks or control characters.' }
  const name = raw.trim().replace(/\s+/g, ' ')
  if (!name) return { ok: false, error: 'Give your agent a name.' }
  if (primary) return { ok: false, error: `${KLIP_NAME} keeps its name.` }
  if (name.toLocaleLowerCase() === KLIP_NAME.toLocaleLowerCase()) return { ok: false, error: `${KLIP_NAME} is the first agent’s name.` }
  if ([...name].length > MAX_NAME_LENGTH) return { ok: false, error: `Keep it to ${MAX_NAME_LENGTH} characters or fewer.` }
  const clash = (Object.entries(remembered) as [LookId, Identity][]).find(([l, id]) => l !== look && id.name.toLocaleLowerCase() === name.toLocaleLowerCase())
  if (clash) return { ok: false, error: `${clash[1].name} is already another agent’s name.` }
  return { ok: true, name }
}

/**
 * Whether a ghost shows on the desktop. Hiding is the user's choice, except that a ghost
 * using the mouse and keyboard, asking for approval, or offering the nudge the user turned
 * proactive mode on for, is always visible (tenet 1).
 */
export function visibleOnDesktop(g: { hidden: boolean; hasDesktop: boolean; asking: boolean; possessing: boolean; nudging?: boolean; working?: boolean }, allHidden: boolean): boolean {
  // Holding the mouse and keyboard keeps it out for the whole task, not only during each
  // click or keystroke, so a hidden agent never works the screen unseen between actions.
  if (g.asking || g.nudging || (g.hasDesktop && (g.possessing || g.working))) return true
  return !g.hidden && !allHidden
}

/** visibleOnDesktop for a session. `nudgeHelperId` is the helper showing a proactive nudge, if any. */
export function onDesktop(s: { id: string; hidden: boolean; hasDesktop: boolean; taskRunning?: boolean; approval: unknown; ghost: GhostState }, allHidden: boolean, nudgeHelperId: string | null | undefined): boolean {
  return visibleOnDesktop({ hidden: s.hidden, hasDesktop: s.hasDesktop, asking: Boolean(s.approval), possessing: isPossessing(s.ghost), nudging: nudgeHelperId === s.id, working: s.taskRunning === true }, allHidden)
}

/** The ghost's box on the desktop: small enough to sit in a corner without covering much. */
export const DESKTOP_GHOST_SIZE = 84
const DOCK_EDGE = 20
const DOCK_GAP = 12

/** Ghosts rest in a bottom corner of one display, away from where text usually is. */
export type DockSide = 'left' | 'right'

export interface Dock {
  side: DockSide
  /** The display it is on; null or a display that is gone means the primary one. */
  displayId: number | null
}

export function isDock(v: unknown): v is Dock {
  const d = v as Dock | null
  return Boolean(d) && (d!.side === 'left' || d!.side === 'right') && (d!.displayId === null || typeof d!.displayId === 'number')
}

/** The nth desktop ghost's resting spot in a work area: along the bottom, inward from the corner. */
export function dockHome(area: { x: number; y: number; width: number; height: number }, side: DockSide, slot: number): { x: number; y: number } {
  const inset = DOCK_EDGE + slot * (DESKTOP_GHOST_SIZE + DOCK_GAP)
  return {
    x: side === 'left' ? area.x + inset : area.x + area.width - DESKTOP_GHOST_SIZE - inset,
    y: area.y + area.height - DESKTOP_GHOST_SIZE - DOCK_EDGE,
  }
}

/** Which corner a ghost dropped with its left edge at `x` belongs to. */
export function dockSideAt(area: { x: number; width: number }, x: number): DockSide {
  return x + DESKTOP_GHOST_SIZE / 2 < area.x + area.width / 2 ? 'left' : 'right'
}

/** The list with `item` moved to index `to`, for reordering ghosts. Unknown items change nothing. */
export function moveItem<T>(items: readonly T[], item: T, to: number): T[] {
  if (!items.includes(item)) return [...items]
  const rest = items.filter((x) => x !== item)
  rest.splice(Math.max(0, Math.min(to, rest.length)), 0, item)
  return rest
}

/*
 * Peek mode: instead of standing in a bottom corner, resting agents tuck into a screen edge
 * with only their head showing, turned so they look into the screen. Hovering slides one out
 * a little; anything real (work, a question, a tip) brings it fully out.
 */

export const PEEK_EDGES = ['bottom', 'left', 'right', 'top'] as const
export type PeekEdge = (typeof PEEK_EDGES)[number]

export function isPeekEdge(v: unknown): v is PeekEdge {
  return typeof v === 'string' && (PEEK_EDGES as readonly string[]).includes(v)
}

export interface Peek {
  edge: PeekEdge
  /** The display it is on; null or a display that is gone means the primary one. */
  displayId: number | null
}

export function isPeek(v: unknown): v is Peek {
  const p = v as Peek | null
  return Boolean(p) && typeof p === 'object' && isPeekEdge(p!.edge) && (p!.displayId === null || typeof p!.displayId === 'number')
}

/** A tucked agent is drawn this much larger, so the part that shows still reads as Klip. */
export const PEEK_SCALE = 1.25
/** How much of a resting agent shows past the edge, and how much once the pointer is on it (points, at PEEK_SCALE). */
export const PEEK_SHOWN = 62
export const PEEK_HOVER_SHOWN = 86

/** How far to slide an agent past its edge so `shown` points of it stay on screen. */
export function peekTuck(shown: number): number {
  return Math.max(0, (DESKTOP_GHOST_SIZE * (1 + PEEK_SCALE)) / 2 - shown)
}

/**
 * The area a peeking agent tucks into: the whole display, so it sits right against the
 * glass, not against the menu bar's or a hidden Dock's reserved strip. A visible Dock
 * (an inset of more than a few points) is respected, so the agent peeks above it, not under it.
 */
export function peekArea(bounds: Area, workArea: Area, edge: PeekEdge): Area {
  const SLIVER = 12
  const a = { ...bounds }
  if (edge === 'bottom' && bounds.y + bounds.height - (workArea.y + workArea.height) > SLIVER) a.height = workArea.y + workArea.height - a.y
  if (edge === 'left' && workArea.x - bounds.x > SLIVER) {
    a.width -= workArea.x - bounds.x
    a.x = workArea.x
  }
  if (edge === 'right' && bounds.x + bounds.width - (workArea.x + workArea.width) > SLIVER) a.width = workArea.x + workArea.width - a.x
  return a
}
/** Clear of the corner (and the window resize grips), then the gap between neighbours. */
const PEEK_INSET = 120
const PEEK_GAP = 12

/** Degrees the agent turns so its head points into the screen. */
export const PEEK_ROTATION: Record<PeekEdge, number> = { bottom: 0, right: -90, top: 180, left: 90 }

type Area = { x: number; y: number; width: number; height: number }

/**
 * The nth agent's spot against an edge of a work area: its box flush with the edge, so the
 * overlay can slide it past. Along the bottom and top they line up from the right; along the
 * sides, upward from lower down. Always inside the area.
 */
export function peekHome(area: Area, edge: PeekEdge, slot: number): { x: number; y: number } {
  const S = DESKTOP_GHOST_SIZE
  const step = slot * (S + PEEK_GAP)
  const within = (v: number, lo: number, len: number) => Math.min(Math.max(v, lo), Math.max(lo, lo + len - S))
  const alongX = within(area.x + area.width - S - PEEK_INSET - step, area.x, area.width)
  const alongY = within(area.y + area.height - S - PEEK_INSET - step, area.y, area.height)
  switch (edge) {
    case 'bottom':
      return { x: alongX, y: area.y + area.height - S }
    case 'top':
      return { x: alongX, y: area.y }
    case 'left':
      return { x: area.x, y: alongY }
    case 'right':
      return { x: area.x + area.width - S, y: alongY }
  }
}

/** The edge nearest to where an agent was dropped (its center). A tie goes to the bottom. */
export function peekEdgeAt(area: Area, x: number, y: number): PeekEdge {
  const cx = x + DESKTOP_GHOST_SIZE / 2
  const cy = y + DESKTOP_GHOST_SIZE / 2
  const gaps: [PeekEdge, number][] = [
    ['bottom', area.y + area.height - cy],
    ['left', cx - area.x],
    ['right', area.x + area.width - cx],
    ['top', cy - area.y],
  ]
  return gaps.reduce((best, g) => (g[1] < best[1] ? g : best))[0]
}

/**
 * Guide me was folded into Remote control (D62): an agent with Remote control off already looks and
 * points. A saved agent that had Guide me on keeps being unable to act, so it comes back with Remote control off.
 */
export function withoutGuide<T extends object>(record: T): T {
  const { guide, ...rest } = record as T & { guide?: unknown }
  return guide === true ? ({ ...rest, lookOnly: true } as T) : (rest as T)
}
