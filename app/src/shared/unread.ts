/**
 * Unread messages, for the "catch up" offer (D83). Pure.
 *
 * Only a number ever comes in: the count a web app puts in its tab's title ("Inbox (23)",
 * "(5) Instagram"), or the badge on a messaging app's Dock icon. Never who it is from, never what
 * it says. Counts live in memory for the offer and are never stored or logged.
 */

import { domainMatches, normaliseHost } from './domains'

export interface UnreadSource {
  /** The name shown in the offer ("Gmail"). */
  label: string
  /** For a web app: the sites it lives on. */
  domains?: readonly string[]
  /** For a desktop app: its name on the Dock, as macOS shows it. */
  dock?: readonly string[]
  /** For a desktop app: its bundle id, so "Open it" goes to the right app. */
  bundleId?: string
}

/** The defaults: the inboxes people most often fall behind on. */
export const UNREAD_SOURCES: readonly UnreadSource[] = [
  { label: 'Gmail', domains: ['mail.google.com'] },
  { label: 'Instagram', domains: ['instagram.com'] },
  { label: 'Messenger', domains: ['messenger.com', 'facebook.com'], dock: ['Messenger'], bundleId: 'com.facebook.archon' },
  { label: 'LinkedIn', domains: ['linkedin.com'] },
  { label: 'Slack', domains: ['app.slack.com'], dock: ['Slack'], bundleId: 'com.tinyspeck.slackmacgap' },
  { label: 'Messages', dock: ['Messages'], bundleId: 'com.apple.MobileSMS' },
  { label: 'Mail', dock: ['Mail'], bundleId: 'com.apple.mail' },
  { label: 'Discord', domains: ['discord.com'], dock: ['Discord'], bundleId: 'com.hnc.Discord' },
  { label: 'WhatsApp', domains: ['web.whatsapp.com'], dock: ['WhatsApp'], bundleId: 'net.whatsapp.WhatsApp' },
  { label: 'Teams', domains: ['teams.microsoft.com'], dock: ['Microsoft Teams'], bundleId: 'com.microsoft.teams2' },
]

/** The Dock names the sensor may read a badge for. Nothing else on the Dock is looked at. */
export const UNREAD_DOCK_NAMES: readonly string[] = UNREAD_SOURCES.flatMap((s) => s.dock ?? [])

/** The most a count can be: badges past this read "99+" or similar anyway. */
export const MAX_UNREAD = 9999

/**
 * The count in a web app's title: a leading "(23)", or "Inbox (23)" in Gmail. A count with a "+"
 * ("99+") reads as that number. Anything else, or a number in the middle of a subject line, is null.
 */
export function titleCount(title: string | null | undefined): number | null {
  if (typeof title !== 'string') return null
  const t = title.slice(0, 256)
  const m = /^\s*\((\d{1,4})\+?\)\s/.exec(t) ?? /^\s*(?:inbox|messages|messaging|chats?)\s*\((\d{1,4})\+?\)/i.exec(t)
  if (!m) return null
  const n = Number(m[1])
  return n > 0 && n <= MAX_UNREAD ? n : null
}

/** A Dock badge's text to a count: "12" or "99+" count; a dot, "!" or a word do not. */
export function badgeCount(badge: unknown): number | null {
  if (typeof badge !== 'string') return null
  const m = /^\s*(\d{1,4})\+?\s*$/.exec(badge)
  if (!m) return null
  const n = Number(m[1])
  return n > 0 && n <= MAX_UNREAD ? n : null
}

/** Which source a front browser tab belongs to, by its bare domain. */
export function webSourceOf(domain: string | null | undefined): UnreadSource | null {
  const host = normaliseHost(domain)
  if (host === null) return null
  return UNREAD_SOURCES.find((s) => s.domains?.some((d) => domainMatches(host, d))) ?? null
}

export interface UnreadReading {
  /** The front browser tab: its bare domain and title. Both read here and dropped. */
  domain: string | null
  title: string | null
  /** Dock badges by Dock name, as the sensor read them. Only names in UNREAD_DOCK_NAMES count. */
  dock: Readonly<Record<string, unknown>> | null
}

/** Every source with unread messages right now, with its count. Pure. */
export function unreadNow(r: UnreadReading): Array<{ source: UnreadSource; count: number }> {
  const out = new Map<string, { source: UnreadSource; count: number }>()
  const web = webSourceOf(r.domain)
  const fromTitle = web ? titleCount(r.title) : null
  if (web && fromTitle !== null) out.set(web.label, { source: web, count: fromTitle })
  for (const [name, badge] of Object.entries(r.dock ?? {})) {
    const source = UNREAD_SOURCES.find((s) => s.dock?.includes(name))
    const n = badgeCount(badge)
    if (!source || n === null) continue
    const had = out.get(source.label)
    if (!had || n > had.count) out.set(source.label, { source, count: n })
  }
  return [...out.values()]
}

/** How many unread make it worth offering help. */
export const UNREAD_AT_LEAST = 10
/** While a source stays over the threshold, it is noticed again once a minute; the tip's cooldown stops repeats once shown. */
export const UNREAD_EVERY_MS = 60_000

export interface UnreadState {
  /** When each source was last noticed. Memory only. */
  noticed: Readonly<Record<string, number>>
}

export const UNREAD_START: UnreadState = { noticed: {} }

/** The source to offer help with now, if any: the one with the most unread at or over the threshold. Pure. */
export function stepUnread(state: UnreadState, now: number, found: ReadonlyArray<{ source: UnreadSource; count: number }>, atLeast = UNREAD_AT_LEAST): { state: UnreadState; offer: { source: UnreadSource; count: number } | null } {
  const due = found.filter((f) => f.count >= atLeast && now - (state.noticed[f.source.label] ?? -Infinity) >= UNREAD_EVERY_MS).sort((a, b) => b.count - a.count)
  const offer = due[0] ?? null
  if (!offer) return { state, offer: null }
  return { state: { noticed: { ...state.noticed, [offer.source.label]: now } }, offer }
}

/** "23 unread", "99+ unread": what the bubble says. */
export function unreadWords(count: number): string {
  return count >= 99 ? '99+ unread messages' : `${count} unread message${count === 1 ? '' : 's'}`
}
