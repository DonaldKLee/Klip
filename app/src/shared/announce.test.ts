import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { announcement, ANNOUNCE_CHARS } from './announce'
import type { ChatMessage } from './ipc'

const msg = (id: string, role: ChatMessage['role'], text: string, streaming = false): ChatMessage => ({ id, role, text, at: 0, ...(streaming ? { streaming } : {}) })

describe('announcement', () => {
  it('says nothing while a reply streams', () => {
    expect(announcement([msg('a', 'ghost', 'He', true)], [msg('a', 'ghost', 'Hello', true)], 'Wisp')).toBeNull()
  })
  it('announces a reply once it finishes, without Markdown', () => {
    expect(announcement([msg('a', 'ghost', 'Hi', true)], [msg('a', 'ghost', 'Hi **there**')], 'Wisp')).toBe('Wisp replied: Hi there')
  })
  it('cuts a long reply at 200 characters', () => {
    const s = announcement([msg('a', 'ghost', '', true)], [msg('a', 'ghost', 'x'.repeat(500))], 'W')!
    expect(s.length).toBe('W replied: '.length + ANNOUNCE_CHARS)
  })
  it('announces a new system notice', () => {
    expect(announcement([], [msg('s', 'system', 'Stopped.')], 'W')).toBe('Stopped.')
  })
  it('does not repeat a notice already there', () => {
    const list = [msg('s', 'system', 'Stopped.')]
    expect(announcement(list, list, 'W')).toBeNull()
  })
  it('announces the newest when several qualify', () => {
    expect(announcement([], [msg('s1', 'system', 'One'), msg('s2', 'system', 'Two')], 'W')).toBe('Two')
  })
  it('a list that only grows by user messages yields null', () => {
    fc.assert(fc.property(fc.array(fc.string(), { maxLength: 10 }), (texts) => {
      const next = texts.map((t, i) => msg(`u${i}`, 'user', t))
      expect(announcement([], next, 'W')).toBeNull()
    }))
  })
})
