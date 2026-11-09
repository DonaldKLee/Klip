import { describe, expect, it } from 'vitest'
import { allowedPages, isTrustedUrl, pageOf } from './trust'

const dir = '/Applications/Klip.app/Contents/Resources/app.asar/out/renderer'

describe('which pages may call the API', () => {
  const pages = allowedPages(dir)
  it('accepts the three bundled pages, ignoring a query or hash', () => {
    for (const p of ['panel', 'overlay', 'quickbar']) {
      expect(isTrustedUrl(`file://${dir}/${p}.html`, pages)).toBe(true)
      expect(isTrustedUrl(`file://${dir}/${p}.html#contact`, pages)).toBe(true)
      expect(isTrustedUrl(`file://${dir}/${p}.html?x=1`, pages)).toBe(true)
    }
  })

  it('refuses any other file, even next to them', () => {
    expect(isTrustedUrl(`file://${dir}/other.html`, pages)).toBe(false)
    expect(isTrustedUrl('file:///tmp/evil.html', pages)).toBe(false)
    expect(isTrustedUrl(`file://${dir}/../panel.html`, pages)).toBe(false)
  })

  it('refuses web pages, empty and missing senders', () => {
    expect(isTrustedUrl('https://example.com/panel.html', pages)).toBe(false)
    expect(isTrustedUrl('', pages)).toBe(false)
    expect(isTrustedUrl(undefined, pages)).toBe(false)
  })

  it('in development the dev server serves exactly the same three pages', () => {
    const dev = allowedPages(dir, 'http://localhost:5173/')
    expect(isTrustedUrl('http://localhost:5173/panel.html#moods', dev)).toBe(true)
    expect(isTrustedUrl('http://localhost:5173/evil.html', dev)).toBe(false)
    expect(isTrustedUrl('http://localhost:5173/panel.html', pages)).toBe(false)
  })

  it('cuts the hash before the query when both are present', () => {
    expect(pageOf('a.html?x=1#y')).toBe('a.html')
    expect(pageOf('a.html#y?x')).toBe('a.html')
    expect(pageOf('a.html')).toBe('a.html')
  })
})
