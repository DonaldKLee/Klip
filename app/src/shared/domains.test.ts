import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { FEED_DOMAINS, MAX_DOMAIN, NEWS_DOMAINS, PUBLISHING_DOMAINS, articleTitle, domainMatches, isArticle, isFeed, normaliseHost } from './domains'

const HOST = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/
const label = fc.stringMatching(/^[a-zA-Z0-9]([a-zA-Z0-9-]{0,10}[a-zA-Z0-9])?$/)
const hostArb = fc.tuple(fc.array(label, { minLength: 1, maxLength: 3 }), fc.constantFrom('com', 'org', 'io', 'co.uk', 'dev', 'local', 'localhost', '1', 'internal')).map(([ls, tld]) => `${ls.join('.')}.${tld}`)
const anyDomain = fc.oneof(hostArb, fc.constantFrom(...FEED_DOMAINS, ...PUBLISHING_DOMAINS, ...NEWS_DOMAINS).chain((d) => fc.constantFrom(d, `www.${d}`, `m.${d}`)))

describe('normaliseHost', () => {
  it('keeps only the host of an http(s) address', () => {
    expect(normaliseHost('https://user:pw@News.Example.com:8443/a/b?c=d#e')).toBe('news.example.com')
    expect(normaliseHost('www.YouTube.com.')).toBe('www.youtube.com')
    for (const bad of ['file:///a.pdf', 'about:blank', 'chrome://settings', 'http://127.0.0.1', 'http://[::1]/', 'https://localhost:3000', 'printer.local', 'intranet', 'x.com/path', 'bücher.de', '', null, 3]) expect(normaliseHost(bad)).toBeNull()
  })

  it('is null or a bare lowercase host, and idempotent, for any input', () => {
    fc.assert(
      fc.property(fc.oneof(fc.string({ maxLength: 300 }), fc.webUrl(), hostArb), (raw) => {
        const out = normaliseHost(raw)
        if (out !== null) {
          expect(out).toMatch(HOST)
          expect(out.length).toBeLessThanOrEqual(MAX_DOMAIN)
          expect(out).not.toMatch(/(^|\.)(localhost|local|internal)$/)
          expect(out).not.toMatch(/^\d+(\.\d+){3}$/)
        }
        expect(normaliseHost(out)).toBe(out)
      }),
    )
  })

  it('an address and its host give the same answer', () => {
    fc.assert(
      fc.property(hostArb, fc.constantFrom('http', 'https'), fc.string({ maxLength: 30 }), (host, scheme, rest) => {
        expect(normaliseHost(`${scheme}://${host}/${rest}`)).toBe(normaliseHost(host))
      }),
    )
  })
})

describe('feeds and articles', () => {
  it('subdomains match, look-alikes do not', () => {
    expect(domainMatches('old.reddit.com', 'reddit.com')).toBe(true)
    expect(domainMatches('notreddit.com', 'reddit.com')).toBe(false)
    expect(isFeed('www.instagram.com')).toBe(true)
    expect(isFeed('news.ycombinator.com')).toBe(false)
    expect(isFeed('news.ycombinator.com', ['ycombinator.com'])).toBe(true)
  })

  it('finds articles from the domain and title alone', () => {
    expect(isArticle('someone.substack.com', 'Notes')).toBe(true)
    expect(isArticle('www.nytimes.com', null)).toBe(true)
    expect(isArticle('blog.cloudflare.com', 'Outage')).toBe(true)
    expect(isArticle('example.com', 'How we cut our build time in half')).toBe(true)
    expect(isArticle('example.com', 'Shipping fast | Acme Blog')).toBe(true)
    expect(isArticle('example.com', 'Rust traits explained · 7 min read')).toBe(true)
    expect(isArticle('example.com', 'Pricing')).toBe(false)
    expect(isArticle('github.com', 'How to fix #123 · Issue')).toBe(false)
    expect(isArticle('mail.google.com', 'Why are we doing this? - Inbox')).toBe(false)
    expect(isArticle(null, 'How we cut our build time in half')).toBe(false)
    expect(articleTitle('How')).toBe(false)
  })

  it('a feed is never an article, built-in or the user’s', () => {
    fc.assert(
      fc.property(anyDomain, fc.option(fc.string({ maxLength: 120 }), { nil: null }), fc.array(hostArb, { maxLength: 3 }), (domain, title, feeds) => {
        if (isFeed(domain, feeds)) expect(isArticle(domain, title, feeds)).toBe(false)
        for (const f of FEED_DOMAINS) expect(isArticle(`www.${f}`, title, feeds)).toBe(false)
      }),
    )
  })

  it('news is an article until the user calls it a feed', () => {
    for (const d of NEWS_DOMAINS) {
      expect(isArticle(d, null)).toBe(true)
      expect(isArticle(`www.${d}`, null, [d])).toBe(false)
    }
  })
})
