import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { ChatMessage } from './ipc'
import { ACTION_RUN_PREFIX, GLANCE_RUN_PREFIX, ROUTINE_RUN_PREFIX, routineRunLabel, routineRunOf, runOf } from './routine-run'

const msg = (id: string, role: ChatMessage['role'], text: string): ChatMessage => ({ id, role, text, at: 1 })

describe('routine run chats', () => {
  it('finds the routine a chat belongs to, and the answer after it', () => {
    const run = routineRunOf([msg('a', 'user', routineRunLabel('Morning check')), msg('b', 'ghost', 'Here you go.')])
    expect(run).toEqual({ id: 'a', title: 'Morning check', messages: [msg('b', 'ghost', 'Here you go.')] })
  })

  it('a name round-trips whatever it contains', () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[A-Za-z0-9][A-Za-z0-9 ().,:'-]{0,40}$/), (name) => {
        expect(routineRunOf([msg('a', 'user', routineRunLabel(name))])?.title).toBe(name.trim())
      }),
    )
  })

  it('is null for a tip’s answer, an empty chat, or a chat that does not start with the routine line', () => {
    expect(routineRunOf(undefined)).toBeNull()
    expect(routineRunOf([])).toBeNull()
    expect(routineRunOf([msg('a', 'user', 'About my screen: what is this?')])).toBeNull()
    expect(routineRunOf([msg('a', 'ghost', `${ROUTINE_RUN_PREFIX}Fake`)])).toBeNull()
    expect(routineRunOf([msg('a', 'ghost', 'x'), msg('b', 'user', `${ROUTINE_RUN_PREFIX}Late`)])).toBeNull()
  })

  it('a bare prefix still gives a title', () => {
    expect(routineRunOf([msg('a', 'user', ROUTINE_RUN_PREFIX)])?.title).toBe('Routine')
  })
})

describe('runOf (agent-finished-glance-is-fresh)', () => {
  it('recognizes a tapped glance as its own fresh run', () => {
    const run = runOf([msg('a', 'user', `${GLANCE_RUN_PREFIX}Suggest 3 next steps`), msg('b', 'ghost', 'Try this next.')])
    expect(run).toEqual({ id: 'a', title: 'Suggest 3 next steps', kind: 'glance', messages: [msg('b', 'ghost', 'Try this next.')] })
  })

  it('tells a routine, an action and a glance apart, and is null for anything else', () => {
    expect(runOf([msg('a', 'user', routineRunLabel('M'))])?.kind).toBe('routine')
    expect(runOf([msg('a', 'user', `${ACTION_RUN_PREFIX}Pay`)])?.kind).toBe('action')
    expect(runOf([msg('a', 'user', `${GLANCE_RUN_PREFIX}What is this?`)])?.kind).toBe('glance')
    expect(runOf([msg('a', 'user', 'just a question')])).toBeNull()
    expect(runOf([])).toBeNull()
  })
})
