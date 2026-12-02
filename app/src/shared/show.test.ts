import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { acknowledgement, routeRequest } from './hey-klip'
import { showPrompt, teachPrompt } from './show'

describe('Show me routing', () => {
  it.each([
    'where do I click to share this?',
    'how do I get to the settings page',
    'circle the submit button',
    'highlight the important numbers',
    'show me where the export option is',
    'walk me through creating a new project',
    'which button starts the export',
  ])('"%s" is answered by drawing', (t) => {
    expect(routeRequest(t, false).kind).toBe('show')
    expect(routeRequest(t, true).kind).toBe('show')
  })
  it.each(['open my email and reply to Sam', 'click the submit button for me', 'go to settings and then click save', 'what is the capital of France'])('"%s" is not', (t) => {
    expect(routeRequest(t, true).kind).not.toBe('show')
  })
  it('a spoken request never makes Remote control or anything else: the result is only a mode', () => {
    fc.assert(fc.property(fc.string(), fc.boolean(), (t, remote) => {
      const m = routeRequest(t, remote)
      expect(Object.keys(m).every((k) => k === 'kind' || k === 'needsRemote' || k === 'seconds')).toBe(true)
    }))
  })
  it('says a few words and never asks for Remote control', () => {
    expect(acknowledgement({ kind: 'show' })).toBe('Let me show you.')
  })
})

describe('showPrompt', () => {
  it('keeps the request first and forbids acting', () => {
    fc.assert(fc.property(fc.string(), (t) => {
      const p = showPrompt(t)
      expect(p.startsWith(t)).toBe(true)
      expect(p).toContain('mark_screen')
      expect(p).toContain('Do not click, type or scroll')
    }))
  })
})

describe('teachPrompt', () => {
  it('builds on showPrompt but stops before the answer', () => {
    fc.assert(
      fc.property(fc.string(), (t) => {
        const p = teachPrompt(t)
        expect(p.startsWith(showPrompt(t))).toBe(true)
        expect(p).toContain('Stop before the final answer')
        expect(p).toContain('Your turn')
        expect(p).toContain('Never write the answer')
      }),
    )
  })
})
