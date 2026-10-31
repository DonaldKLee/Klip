/** Ghost identities: a Halloween name and a look, unique among the ghosts on screen. */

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

/**
 * A new identity that no current ghost uses. `rand` returns [0, 1).
 * Returns null when MAX_GHOSTS are already on screen.
 */
export function pickIdentity(taken: readonly { name: string; look: LookId }[], rand: () => number): { name: string; look: LookId } | null {
  if (taken.length >= MAX_GHOSTS) return null
  const usedLooks = new Set(taken.map((t) => t.look))
  const look = LOOKS.find((l) => !usedLooks.has(l.id))!.id
  const usedNames = new Set(taken.map((t) => t.name))
  const free = HALLOWEEN_NAMES.filter((n) => !usedNames.has(n))
  const name = free[Math.min(free.length - 1, Math.floor(rand() * free.length))]!
  return { name, look }
}
