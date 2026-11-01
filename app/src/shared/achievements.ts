/**
 * The wardrobe economy. Tokens the ghosts use are the currency: every token an agent CLI
 * reports for a ghost's turn is added to the bank, and costumes and hairstyles cost
 * tokens. Buying is pure and checked here, so a price can't be paid twice or overdrawn.
 * Items unlocked under the old milestone rules stay owned.
 */

export type CostumeId = 'witch-hat' | 'bolts' | 'cape' | 'pumpkin' | 'bow-tie' | 'scarf' | 'shades' | 'headphones' | 'top-hat' | 'horns' | 'halo' | 'crown'
export type HairId = 'middle-part' | 'quiff' | 'curly-bob' | 'space-buns' | 'mohawk' | 'long-waves'
export type ItemId = CostumeId | HairId

export interface Item<Id extends ItemId = ItemId> {
  id: Id
  kind: 'costume' | 'hair'
  name: string
  /** Price in tokens. */
  price: number
  /** One line for the wardrobe card. */
  blurb: string
}

export const COSTUMES: readonly Item<CostumeId>[] = [
  { id: 'bow-tie', kind: 'costume', name: 'Bow tie', price: 5_000, blurb: 'Dressed for the meeting it wasn’t invited to.' },
  { id: 'scarf', kind: 'costume', name: 'Scarf', price: 10_000, blurb: 'Ghosts run cold.' },
  { id: 'shades', kind: 'costume', name: 'Shades', price: 15_000, blurb: 'Too cool to be seen.' },
  { id: 'headphones', kind: 'costume', name: 'Headphones', price: 20_000, blurb: 'Lo-fi beats to haunt to.' },
  { id: 'witch-hat', kind: 'costume', name: 'Witch hat', price: 25_000, blurb: 'Classic.' },
  { id: 'bolts', kind: 'costume', name: 'Neck bolts', price: 30_000, blurb: 'Stitched together from three apps.' },
  { id: 'pumpkin', kind: 'costume', name: 'Pumpkin pail', price: 40_000, blurb: 'Holds exactly zero candy.' },
  { id: 'cape', kind: 'costume', name: 'Vampire cape', price: 60_000, blurb: 'Dramatic exits only.' },
  { id: 'top-hat', kind: 'costume', name: 'Top hat', price: 80_000, blurb: 'A gentleghost.' },
  { id: 'horns', kind: 'costume', name: 'Little horns', price: 100_000, blurb: 'Mostly harmless.' },
  { id: 'halo', kind: 'costume', name: 'Halo', price: 150_000, blurb: 'Never once skipped an approval.' },
  { id: 'crown', kind: 'costume', name: 'Crown', price: 250_000, blurb: 'Ruler of the desktop.' },
]

export const HAIRSTYLES: readonly Item<HairId>[] = [
  { id: 'middle-part', kind: 'hair', name: 'Middle part', price: 8_000, blurb: 'Curtains, center stage.' },
  { id: 'quiff', kind: 'hair', name: 'Quiff', price: 10_000, blurb: 'Swept up and back.' },
  { id: 'curly-bob', kind: 'hair', name: 'Curly bob', price: 12_000, blurb: 'Bouncy, chin length.' },
  { id: 'space-buns', kind: 'hair', name: 'Space buns', price: 15_000, blurb: 'Two buns, zero gravity.' },
  { id: 'mohawk', kind: 'hair', name: 'Mohawk', price: 20_000, blurb: 'Punk spirit.' },
  { id: 'long-waves', kind: 'hair', name: 'Long waves', price: 25_000, blurb: 'Floats on its own breeze.' },
]

export const ITEMS: readonly Item[] = [...COSTUMES, ...HAIRSTYLES]

export function item(id: unknown): Item | undefined {
  return ITEMS.find((i) => i.id === id)
}

export function costume(id: unknown): Item<CostumeId> | undefined {
  return COSTUMES.find((c) => c.id === id)
}

export function hairstyle(id: unknown): Item<HairId> | undefined {
  return HAIRSTYLES.find((h) => h.id === id)
}

/** Tokens earned by ghost turns and spent in the wardrobe. */
export interface TokenBank {
  earned: number
  spent: number
}

export const EMPTY_BANK: TokenBank = { earned: 0, spent: 0 }

/** Most tokens one turn can add, so a garbled usage report can't fill the bank. */
export const MAX_TURN_TOKENS = 5_000_000

export function balance(bank: TokenBank): number {
  return Math.max(0, bank.earned - bank.spent)
}

/** The bank after a turn that used `tokens`. Anything that isn't a sane count adds nothing. */
export function addUsage(bank: TokenBank, tokens: unknown): TokenBank {
  if (typeof tokens !== 'number' || !Number.isFinite(tokens) || tokens <= 0) return bank
  return { ...bank, earned: bank.earned + Math.min(MAX_TURN_TOKENS, Math.floor(tokens)) }
}

/** A bank read from storage. */
export function parseBank(v: unknown): TokenBank {
  const r = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const n = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? Math.floor(x) : 0)
  return { earned: n(r.earned), spent: n(r.spent) }
}

export type Purchase = { ok: true; bank: TokenBank; owned: ItemId[] } | { ok: false; error: string }

export function buy(bank: TokenBank, owned: readonly ItemId[], id: unknown): Purchase {
  const it = item(id)
  if (!it) return { ok: false, error: 'That item isn’t in the wardrobe.' }
  if (owned.includes(it.id)) return { ok: false, error: `You already own the ${it.name.toLocaleLowerCase()}.` }
  const short = it.price - balance(bank)
  if (short > 0) return { ok: false, error: `You need ${formatTokens(short)} more tokens.` }
  return { ok: true, bank: { ...bank, spent: bank.spent + it.price }, owned: [...owned, it.id] }
}

/** 950, 12.5k, 1.2M. */
export function formatTokens(n: number): string {
  if (n < 1000) return String(Math.max(0, Math.round(n)))
  if (n < 1_000_000) return `${trim(n / 1000)}k`
  return `${trim(n / 1_000_000)}M`
}

function trim(x: number): string {
  return (x >= 100 ? Math.floor(x) : Math.floor(x * 10) / 10).toString()
}
