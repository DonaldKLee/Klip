import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { GhostStatus } from './ghost-state'
import type { Mood } from './usage'
import {
  TAG_LINGER_MS,
  TAG_WORDS,
  lingerUntil,
  tagBadge,
  tagStatus,
  tagVisible,
  type TagStatus,
} from './status-tag'

const STATUSES: GhostStatus[] = ['offline', 'idle', 'thinking', 'observing', 'moving', 'acting', 'asking', 'done', 'error', 'aborted']
const MOODS: Mood[] = ['energetic', 'ok', 'exhausted', 'bored', 'sleeping']
const ACTION_KINDS = ['type', 'keys', 'click', 'scroll', 'open', 'observe', null] as const

const statusArb = fc.constantFrom(...STATUSES)
const moodArb = fc.constantFrom(...MOODS)
const actionArb = fc.constantFrom(...ACTION_KINDS)
const inputArb = fc.record({
  status: statusArb,
  actionKind: actionArb,
  streaming: fc.boolean(),
  mood: moodArb,
})

describe('tagStatus', () => {
  it('is total: every state maps to a word in TAG_WORDS', () => {
    fc.assert(
      fc.property(inputArb, (i) => {
        const s = tagStatus(i)
        expect(TAG_WORDS[s]).toBeTypeOf('string')
      }),
    )
  })

  it('Needs you (asking) wins over every other signal', () => {
    fc.assert(
      fc.property(actionArb, fc.boolean(), moodArb, (actionKind, streaming, mood) => {
        expect(tagStatus({ status: 'asking', actionKind, streaming, mood })).toBe('asking')
      }),
    )
  })

  it('typing only when acting with a type/keys action', () => {
    fc.assert(
      fc.property(inputArb, (i) => {
        if (tagStatus(i) === 'typing') {
          expect(i.status).toBe('acting')
          expect(i.actionKind === 'type' || i.actionKind === 'keys').toBe(true)
        }
      }),
    )
  })

  it('chatting only when thinking with a streaming reply', () => {
    fc.assert(
      fc.property(inputArb, (i) => {
        if (tagStatus(i) === 'chatting') {
          expect(i.status).toBe('thinking')
          expect(i.streaming).toBe(true)
        }
      }),
    )
  })

  it('napping only when idle with the sleeping mood', () => {
    fc.assert(
      fc.property(inputArb, (i) => {
        if (tagStatus(i) === 'napping') {
          expect(i.status).toBe('idle')
          expect(i.mood).toBe('sleeping')
        }
      }),
    )
  })
})

describe('tagBadge', () => {
  it('live only for acting, typing or moving', () => {
    fc.assert(
      fc.property(fc.constantFrom<TagStatus>(...(Object.keys(TAG_WORDS) as TagStatus[])), (s) => {
        if (tagBadge(s) === 'live') expect(['acting', 'typing', 'moving']).toContain(s)
      }),
    )
  })

  it('maps the five live-work states and null otherwise', () => {
    expect(tagBadge('acting')).toBe('live')
    expect(tagBadge('typing')).toBe('live')
    expect(tagBadge('moving')).toBe('live')
    expect(tagBadge('asking')).toBe('ask')
    expect(tagBadge('looking')).toBe('look')
    expect(tagBadge('done')).toBe('done')
    expect(tagBadge('stopped')).toBe('stop')
    expect(tagBadge('ready')).toBeNull()
    expect(tagBadge('napping')).toBeNull()
    expect(tagBadge('thinking')).toBeNull()
  })
})

describe('tagVisible', () => {
  it('shows only when away or dragging; docked is always silent', () => {
    fc.assert(
      fc.property(fc.boolean(), fc.boolean(), (away, dragging) => {
        expect(tagVisible({ away, dragging })).toBe(away || dragging)
      }),
    )
    // Docked (not away, not dragging) never shows the tag.
    expect(tagVisible({ away: false, dragging: false })).toBe(false)
  })
})

describe('lingerUntil', () => {
  it('starts a linger only on a fresh transition into done or stopped', () => {
    fc.assert(
      fc.property(
        fc.constantFrom<TagStatus>(...(Object.keys(TAG_WORDS) as TagStatus[])),
        fc.constantFrom<TagStatus>(...(Object.keys(TAG_WORDS) as TagStatus[])),
        fc.integer({ min: 0, max: 1_000_000 }),
        (prev, next, now) => {
          const until = lingerUntil(prev, next, now)
          if (until === null) {
            expect((next === 'done' || next === 'stopped') && prev !== next).toBe(false)
          } else {
            expect(next === 'done' || next === 'stopped').toBe(true)
            expect(prev).not.toBe(next)
            expect(until).toBe(now + TAG_LINGER_MS)
          }
        },
      ),
    )
  })
})
