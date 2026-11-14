import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { Sample } from './activity'
import { MAX_TLDR_PAGES, READING, markTldr, pageKey, readingState, tldrPage, type ReadingState } from './reading'
import { APP_DOMAINS, FEED_DOMAINS, NEWS_DOMAINS, PUBLISHING_DOMAINS } from './domains'

const CHROME = { bundleId: 'com.google.Chrome', name: 'Chrome' }
const SAFARI = { bundleId: 'com.apple.Safari', name: 'Safari' }
const CODE = { bundleId: 'com.microsoft.VSCode', name: 'Code' }
const base: Sample = { at: 0, app: CHROME, title: 'Why we rewrote it', fullScreen: false, keyIdleS: 120, idleS: 2, locked: false, mic: null, camera: null, eventNow: null, agentsWorking: 0, scrollIdleS: 3, domain: 'blog.example.com' }

/** `minutes` of samples 2 s apart. */
const run = (minutes: number, f: (i: number) => Partial<Sample> = () => ({})): Sample[] => Array.from({ length: Math.round((minutes * 60) / 2) + 1 }, (_, i) => ({ ...base, at: 1_000_000 + i * 2000, ...f(i) }))

describe('readingState examples', () => {
  it('reading: one tab, scrolling now and then, no typing, 2+ minutes', () => {
    expect(readingState(run(2.5, (i) => ({ scrollIdleS: i % 4 }))) ).toBe('reading')
    expect(readingState(run(1.5))).toBe('neither') // not long enough yet
  })

  it('feed: steady scrolling on a feed for 5+ minutes', () => {
    const feed = run(6, () => ({ domain: 'www.reddit.com', title: 'reddit' }))
    expect(readingState(feed)).toBe('feed')
    expect(readingState(feed.slice(-100))).toBe('neither') // only 3 minutes: not yet a feed, and a feed is never "reading"
    expect(readingState(run(6, () => ({ domain: 'news.example.com', title: 'Home' })), { feeds: ['example.com'] })).toBe('feed')
    expect(readingState(run(6, () => ({ domain: null, title: 'Shorts - YouTube' })), { isDistracting: (s) => s.title?.includes('YouTube') === true })).toBe('feed')
  })

  it('a tab switch, a non-browser, typing or a lock stops it', () => {
    expect(readingState(run(3, (i) => ({ title: i === 50 ? 'Other tab' : base.title })))).toBe('neither')
    expect(readingState(run(3, () => ({ app: CODE })))).toBe('neither')
    expect(readingState(run(3, (i) => ({ keyIdleS: i % 3 })))).toBe('neither')
    expect(readingState(run(3, (i) => ({ locked: i === 89 })))).toBe('neither')
    expect(readingState(run(3, () => ({ scrollIdleS: null })))).toBe('neither')
    expect(readingState([])).toBe('neither')
  })
})

const sampleArb = fc.record({
  app: fc.constantFrom(CHROME, SAFARI, CODE, null),
  title: fc.constantFrom('Why we rewrote it', 'Home', null),
  domain: fc.constantFrom('blog.example.com', 'x.com', 'www.reddit.com', null),
  keyIdleS: fc.double({ min: 0, max: 400, noNaN: true }),
  idleS: fc.double({ min: 0, max: 400, noNaN: true }),
  scrollIdleS: fc.option(fc.double({ min: 0, max: 400, noNaN: true }), { nil: null }),
  locked: fc.boolean(),
})
const historyArb = fc.array(sampleArb, { minLength: 1, maxLength: 200 }).map((xs) => xs.map((x, i): Sample => ({ ...base, ...x, at: 1_000_000 + i * 2000 })))

describe('readingState properties', () => {
  it('never reading or feed without any recent scroll', () => {
    fc.assert(
      fc.property(historyArb, (h) => {
        const still = h.map((s) => ({ ...s, scrollIdleS: s.scrollIdleS == null ? null : Math.max(s.scrollIdleS, READING.readLastScrollS + 1) }))
        expect(readingState(still)).toBe('neither')
      }),
    )
  })

  it('never reading or feed with steady typing', () => {
    fc.assert(
      fc.property(historyArb, (h) => {
        expect(readingState(h.map((s) => ({ ...s, keyIdleS: 1 })))).toBe('neither')
      }),
    )
  })

  it('never anything but neither when the front app is not a browser', () => {
    fc.assert(
      fc.property(historyArb, (h) => {
        expect(readingState([...h.slice(0, -1), { ...h.at(-1)!, app: CODE }])).toBe('neither')
      }),
    )
  })

  it('reading always means one browser tab for the whole 2 minutes', () => {
    fc.assert(
      fc.property(historyArb, (h) => {
        if (readingState(h) !== 'reading') return
        const last = h.at(-1)!
        const recent = h.filter((s) => s.at >= last.at - READING.readMs)
        expect(new Set(recent.map((s) => `${s.app?.bundleId}|${s.title}|${s.domain}`)).size).toBe(1)
        expect(last.at - h[0]!.at).toBeGreaterThanOrEqual(READING.readMs - 4000)
      }),
    )
  })
})

describe('the TL;DR offer (D76)', () => {
  const stateArb = fc.constantFrom<ReadingState>('reading', 'feed', 'neither')
  const domainArb = fc.oneof(fc.constantFrom(...PUBLISHING_DOMAINS, ...NEWS_DOMAINS, ...FEED_DOMAINS, ...APP_DOMAINS), fc.constantFrom('blog.example.com', 'example.com', 'www.x.com', 'docs.github.com'), fc.constant(null))
  const titleArb = fc.oneof(fc.constantFrom('How we scaled Postgres – Medium', 'Home', '8 min read', 'Inbox'), fc.string({ maxLength: 40 }), fc.constant(null))
  const inputArb = fc.record({ state: stateArb, domain: domainArb, title: titleArb, webFacts: fc.boolean() })

  it('never without the pact, never unless reading, never on a feed or a place you work', () => {
    fc.assert(
      fc.property(inputArb, (input) => {
        const page = tldrPage(input, [])
        if (!input.webFacts || input.state !== 'reading' || input.domain === null) expect(page).toBeNull()
        const host = input.domain ?? ''
        const on = (list: readonly string[]) => list.some((d) => host === d || host.endsWith(`.${d}`))
        if (on(FEED_DOMAINS) || on(APP_DOMAINS)) expect(page).toBeNull()
        if (page !== null) expect(page).toBe(pageKey(input.domain!, input.title))
      }),
    )
  })

  it('a user’s own feed is never offered a TL;DR', () => {
    expect(tldrPage({ state: 'reading', domain: 'news.example.com', title: 'How it works under the hood', webFacts: true }, [])).not.toBeNull()
    expect(tldrPage({ state: 'reading', domain: 'news.example.com', title: 'How it works under the hood', webFacts: true, feeds: ['example.com'] }, [])).toBeNull()
  })

  it('once per page: a page offered is never offered again while remembered', () => {
    fc.assert(
      fc.property(fc.array(fc.record({ domain: fc.constantFrom('medium.com', 'nytimes.com', 'dev.to'), title: fc.constantFrom('A', 'B', 'C', null) }), { maxLength: 80 }), (visits) => {
        let offered: string[] = []
        const counts = new Map<string, number>()
        for (const v of visits) {
          const page = tldrPage({ state: 'reading', webFacts: true, ...v }, offered)
          if (page) {
            counts.set(page, (counts.get(page) ?? 0) + 1)
            offered = markTldr(offered, page)
          }
        }
        // 3 domains × 4 titles: fewer pages than the memory holds, so each comes at most once.
        for (const n of counts.values()) expect(n).toBe(1)
        expect(offered.length).toBeLessThanOrEqual(MAX_TLDR_PAGES)
        expect(new Set(offered).size).toBe(offered.length)
      }),
    )
  })
})
