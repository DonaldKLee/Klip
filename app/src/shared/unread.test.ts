import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { UNREAD_AT_LEAST, UNREAD_DOCK_NAMES, UNREAD_EVERY_MS, UNREAD_START, badgeCount, stepUnread, titleCount, unreadNow, unreadWords, webSourceOf } from './unread'

describe('unread counts (D83)', () => {
  it('reads the count a web app puts in its title', () => {
    expect(titleCount('Inbox (23) - katie@gmail.com - Gmail')).toBe(23)
    expect(titleCount('(5) Instagram')).toBe(5)
    expect(titleCount('(12) Messenger')).toBe(12)
    expect(titleCount('(4) Feed | LinkedIn')).toBe(4)
    expect(titleCount('(99+) Messaging | LinkedIn')).toBe(99)
  })
  it('never takes a number out of a subject line or a page title', () => {
    for (const t of ['Re: Invoice (23) overdue - Gmail', 'Top 10 tips', 'Instagram', '(0) Instagram', '', 'Order #(5)']) expect(titleCount(t), t).toBeNull()
    expect(titleCount(null)).toBeNull()
  })
  it('reads a Dock badge only when it is a number', () => {
    expect(badgeCount('12')).toBe(12)
    expect(badgeCount('99+')).toBe(99)
    for (const b of ['•', '!', 'New', '', '0', 7, null]) expect(badgeCount(b), String(b)).toBeNull()
  })
  it('knows the default sites and apps, and nothing else', () => {
    expect(webSourceOf('mail.google.com')?.label).toBe('Gmail')
    expect(webSourceOf('www.instagram.com')?.label).toBe('Instagram')
    expect(webSourceOf('www.linkedin.com')?.label).toBe('LinkedIn')
    expect(webSourceOf('docs.google.com')).toBeNull()
    expect(UNREAD_DOCK_NAMES).toEqual(expect.arrayContaining(['Slack', 'Messages']))
  })
  it('a title count counts only on its own site, and a Dock badge only for a known app', () => {
    expect(unreadNow({ domain: 'mail.google.com', title: 'Inbox (23) - Gmail', dock: null })).toEqual([{ source: expect.objectContaining({ label: 'Gmail' }), count: 23 }])
    // The same title on another site is not read.
    expect(unreadNow({ domain: 'example.com', title: '(23) Something', dock: null })).toEqual([])
    const both = unreadNow({ domain: null, title: null, dock: { Slack: '14', Messages: '3', Finder: '9', Notes: '•' } })
    expect(both.map((f) => [f.source.label, f.count])).toEqual([
      ['Slack', 14],
      ['Messages', 3],
    ])
  })
  it('offers the app with the most unread over the threshold, and notices each again at most once a minute', () => {
    const found = unreadNow({ domain: null, title: null, dock: { Slack: '14', Messages: '30' } })
    let st = stepUnread(UNREAD_START, 1000, found)
    expect(st.offer?.source.label).toBe('Messages')
    st = stepUnread(st.state, 2000, found)
    expect(st.offer?.source.label).toBe('Slack')
    expect(stepUnread(st.state, 3000, found).offer).toBeNull()
    expect(stepUnread(st.state, 1000 + UNREAD_EVERY_MS, found).offer?.source.label).toBe('Messages')
    expect(stepUnread(UNREAD_START, 0, unreadNow({ domain: null, title: null, dock: { Slack: String(UNREAD_AT_LEAST - 1) } })).offer).toBeNull()
  })
  it('property: only a known source, and only a number, ever comes out', () => {
    fc.assert(
      fc.property(fc.option(fc.domain()), fc.option(fc.string({ maxLength: 80 })), fc.dictionary(fc.oneof(fc.constantFrom(...UNREAD_DOCK_NAMES), fc.string({ maxLength: 12 })), fc.oneof(fc.string({ maxLength: 6 }), fc.integer())), (domain, title, dock) => {
        for (const f of unreadNow({ domain, title, dock })) {
          expect(Number.isInteger(f.count) && f.count > 0).toBe(true)
          expect(Object.keys(f).sort()).toEqual(['count', 'source'])
        }
      }),
    )
  })
  it('says the count plainly', () => {
    expect(unreadWords(1)).toBe('1 unread message')
    expect(unreadWords(23)).toBe('23 unread messages')
    expect(unreadWords(140)).toBe('99+ unread messages')
  })
})
