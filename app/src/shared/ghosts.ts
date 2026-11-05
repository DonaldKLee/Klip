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

/**
 * Check a name the user typed. Trims and collapses spaces; rejects empty, too long,
 * control characters, and any name another color already has (case-insensitive).
 */
export function validateName(raw: string, look: LookId, remembered: RememberedLooks): { ok: true; name: string } | { ok: false; error: string } {
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(raw)) return { ok: false, error: 'Names can’t contain line breaks or control characters.' }
  const name = raw.trim().replace(/\s+/g, ' ')
  if (!name) return { ok: false, error: 'Give your agent a name.' }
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
export function visibleOnDesktop(g: { hidden: boolean; hasDesktop: boolean; asking: boolean; possessing: boolean; nudging?: boolean }, allHidden: boolean): boolean {
  if (g.asking || g.nudging || (g.hasDesktop && g.possessing)) return true
  return !g.hidden && !allHidden
}

/** visibleOnDesktop for a session. `nudgeHelperId` is the helper showing a proactive nudge, if any. */
export function onDesktop(s: { id: string; hidden: boolean; hasDesktop: boolean; approval: unknown; ghost: GhostState }, allHidden: boolean, nudgeHelperId: string | null | undefined): boolean {
  return visibleOnDesktop({ hidden: s.hidden, hasDesktop: s.hasDesktop, asking: Boolean(s.approval), possessing: isPossessing(s.ghost), nudging: nudgeHelperId === s.id }, allHidden)
}

/** The ghost's box on the desktop: small enough to sit in a corner without covering much. */
export const DESKTOP_GHOST_SIZE = 56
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
