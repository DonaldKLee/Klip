/**
 * Reading or doomscrolling, from timing facts alone (brief: proactive wellbeing). Pure.
 *
 * Uses only when the last scroll and key press happened, the front app, and the bare domain and
 * title already in memory. No page text. The model never decides; this does.
 */

import { BROWSERS, type Sample } from './activity'
import { isArticle, isFeed } from './domains'

export type ReadingState = 'reading' | 'feed' | 'neither'

export const READING = {
  /** Same tab in front this long counts as reading. */
  readMs: 2 * 60_000,
  /** A scroll this recent marks a sample as "scrolling" while reading. */
  readScrollS: 15,
  /** At least this share of samples are scrolling, and the last scroll is this recent. */
  readScrollShare: 0.5,
  readLastScrollS: 30,
  /** Steady scrolling on a feed this long is doomscrolling. */
  feedMs: 5 * 60_000,
  feedScrollS: 10,
  feedScrollShare: 0.6,
  /** Share of the window that must be on a feed (a quick look elsewhere doesn't reset it). */
  feedShare: 0.8,
  /** A key press this recent marks a sample as "typing"; at most this share may be typing. */
  typingKeyS: 5,
  maxTypingShare: 0.1,
} as const

const BROWSER_SET: ReadonlySet<string> = new Set(BROWSERS)

export interface ReadingOptions {
  /** The user's own distracting domains, on top of the built-in feeds. */
  feeds?: readonly string[]
  /** Extra "this sample is on a distracting site" check, e.g. the user's title rules. */
  isDistracting?: (s: Sample) => boolean
}

/** Samples in the last `ms` before the newest one, if the history really covers that long. */
function span(history: readonly Sample[], ms: number): Sample[] | null {
  const last = history.at(-1)
  const first = history[0]
  if (!last || !first || first.at > last.at - ms + 4_000) return null
  const out = history.filter((s) => s.at >= last.at - ms && s.at <= last.at)
  return out.length >= 2 ? out : null
}

const scrolled = (s: Sample, within: number) => typeof s.scrollIdleS === 'number' && s.scrollIdleS <= within
const typing = (s: Sample) => s.keyIdleS < READING.typingKeyS
const inBrowser = (s: Sample) => s.app !== null && BROWSER_SET.has(s.app.bundleId)

/**
 * `feed`: steady scrolling with almost no typing for 5+ minutes on a distracting site.
 * `reading`: the same browser tab in front for 2+ minutes, scrolling every few seconds, almost
 * no typing, and not a feed. Otherwise `neither`. `history` is oldest first, as the classifier
 * keeps it; the newest sample is "now".
 */
export function readingState(history: readonly Sample[], opts: ReadingOptions = {}): ReadingState {
  const last = history.at(-1)
  if (!last || last.locked || !inBrowser(last)) return 'neither'
  const onFeed = (s: Sample) => inBrowser(s) && (isFeed(s.domain, opts.feeds) || opts.isDistracting?.(s) === true)

  const feed = span(history, READING.feedMs)
  if (feed && onFeed(last) && scrolled(last, READING.feedScrollS)) {
    const n = feed.length
    if (feed.filter(onFeed).length >= READING.feedShare * n && feed.filter((s) => scrolled(s, READING.feedScrollS)).length >= READING.feedScrollShare * n && feed.filter(typing).length <= READING.maxTypingShare * n) return 'feed'
  }

  const read = span(history, READING.readMs)
  if (!read || onFeed(last) || !scrolled(last, READING.readLastScrollS)) return 'neither'
  const sameTab = read.every((s) => s.app?.bundleId === last.app!.bundleId && s.title === last.title && (s.domain ?? null) === (last.domain ?? null) && !s.locked)
  if (!sameTab) return 'neither'
  const n = read.length
  if (read.filter((s) => scrolled(s, READING.readScrollS)).length < READING.readScrollShare * n) return 'neither'
  if (read.filter(typing).length > READING.maxTypingShare * n) return 'neither'
  return 'reading'
}

// ---- the TL;DR offer (D76) -----------------------------------------------------------

/** Pages already offered a TL;DR, newest last. Memory only, wiped with the rest. */
export const MAX_TLDR_PAGES = 50

export interface TldrInput {
  state: ReadingState
  domain: string | null
  title: string | null
  /** The accepted pact names the site's name and scroll timing (nudge.ts webFactsAllowed). */
  webFacts: boolean
  feeds?: readonly string[]
}

/** The key for "once per page": the bare domain and the title. Never shown, logged or stored. */
export function pageKey(domain: string, title: string | null): string {
  return `${domain}\n${(title ?? '').slice(0, 256)}`
}

/**
 * The page to offer a TL;DR for now, or null. Only while reading, only on an article-looking
 * page (isArticle: never a feed or a place you work), only with the pact that names the site,
 * and only once per page: `offered` holds the pages already offered.
 */
export function tldrPage(input: TldrInput, offered: readonly string[]): string | null {
  if (!input.webFacts || input.state !== 'reading' || input.domain === null) return null
  if (!isArticle(input.domain, input.title, input.feeds)) return null
  const key = pageKey(input.domain, input.title)
  return offered.includes(key) ? null : key
}

/** A page was offered: it won't be again while Klip remembers it. */
export function markTldr(offered: readonly string[], key: string): string[] {
  return offered.includes(key) ? [...offered] : [...offered, key].slice(-MAX_TLDR_PAGES)
}
