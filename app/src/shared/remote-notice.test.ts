import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { REMOTE_FINE_PRINT, REMOTE_NOTICE_ROWS, REMOTE_NOTICE_TITLE, needsRemoteNotice, remoteStopLine } from './remote-notice'

describe('remote notice', () => {
  it('shows only when turning on and not dismissed (property)', () => {
    fc.assert(
      fc.property(fc.boolean(), fc.boolean(), (seen, on) => {
        expect(needsRemoteNotice(seen, on)).toBe(on && !seen)
      }),
    )
  })

  it('never shows when turning Remote control off', () => {
    expect(needsRemoteNotice(false, false)).toBe(false)
  })

  it('has three points, one a warning, and each is short', () => {
    expect(REMOTE_NOTICE_ROWS).toHaveLength(3)
    expect(REMOTE_NOTICE_ROWS.filter((r) => r.warn)).toHaveLength(1)
    for (const r of REMOTE_NOTICE_ROWS) expect(r.body.length).toBeLessThan(260)
  })

  it('is in Klip’s own words, not another product’s', () => {
    const all = `${REMOTE_NOTICE_TITLE} ${REMOTE_FINE_PRINT}`.toLowerCase()
    for (const phrase of ['before you start', 'unique risks', 'responsible for what it does', 'malicious actors', 'dating', 'hide instructions']) {
      expect(all).not.toContain(phrase)
    }
  })

  it('uses the product words (no ghost or helper)', () => {
    expect(`${REMOTE_NOTICE_TITLE} ${REMOTE_FINE_PRINT}`).not.toMatch(/\b(ghost|helper)s?\b/i)
  })

  it('says how to stop, with the shortcut when there is one', () => {
    expect(remoteStopLine(null)).toContain('Esc')
    expect(remoteStopLine(null)).toContain('Stop')
    expect(remoteStopLine('⌥⌘.')).toContain('⌥⌘.')
  })
})
