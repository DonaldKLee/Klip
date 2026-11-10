/** Pure helpers for a ghost's chats. Every ghost has at least one chat. */

export const MAX_TITLE_CHARS = 48
/** How many chats the panel lists per ghost; older ones stay on disk. */
export const LISTED_CHATS = 50

/** A chat's title from its first message: one line, Markdown marks dropped, cut at a word. */
export function chatTitle(text: string): string {
  const flat = text
    .replace(/```[\s\S]*?(```|$)/g, ' ')
    .replace(/[*_~`#>|[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  const chars = [...flat]
  if (chars.length <= MAX_TITLE_CHARS) return flat
  const cut = chars.slice(0, MAX_TITLE_CHARS - 1).join('')
  const space = cut.lastIndexOf(' ')
  return (space > MAX_TITLE_CHARS / 2 ? cut.slice(0, space) : cut).trimEnd() + '…'
}

/**
 * The chat to show after `deleted` is removed from `chats` (newest first), or null when
 * none is left and a fresh one must be made. Deleting another chat keeps the current one.
 */
export function chatAfterDelete(chats: readonly { id: string }[], deleted: string, current: string): string | null {
  const rest = chats.filter((c) => c.id !== deleted)
  if (deleted !== current && rest.some((c) => c.id === current)) return current
  return rest[0]?.id ?? null
}

/**
 * The confirm on a helper's close button: what closing loses. `chats` are its chats; an empty
 * one (no title yet) holds nothing, so it isn't counted. Nothing to lose reads "Close?".
 */
export function closeConfirmText(chats: readonly { title: string }[]): string {
  const n = chats.filter((c) => c.title.trim() !== '').length
  return n === 0 ? 'Close?' : `Close and delete ${n} chat${n === 1 ? '' : 's'}?`
}

const UNITS: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ['year', 365 * 86_400_000],
  ['month', 30 * 86_400_000],
  ['week', 7 * 86_400_000],
  ['day', 86_400_000],
  ['hour', 3_600_000],
  ['minute', 60_000],
]

/** "5 min. ago", "yesterday", "just now". */
export function relativeTime(at: number, now: number, locale?: string): string {
  const diff = now - at
  if (diff < 45_000) return 'just now'
  const fmt = new Intl.RelativeTimeFormat(locale, { numeric: 'auto', style: 'short' })
  for (const [unit, ms] of UNITS) if (diff >= ms) return fmt.format(-Math.floor(diff / ms), unit)
  return fmt.format(-Math.max(1, Math.round(diff / 60_000)), 'minute')
}
