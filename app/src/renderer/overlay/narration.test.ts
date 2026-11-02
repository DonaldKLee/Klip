import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { ChatMessage } from '@shared/ipc'
import { MAX_NARRATION, narration, plainText } from './narration'

const msg = (role: ChatMessage['role'], text: string, i = 0): ChatMessage => ({ id: `m${i}`, role, text, at: i })

describe('narration', () => {
  it('is the latest agent message since the user last spoke, and nothing from earlier tasks', () => {
    expect(narration([msg('user', 'Do it'), msg('ghost', 'Opening Mail first.'), msg('system', 'Using your Mac'), msg('ghost', 'Found the receipt.')])).toBe('Found the receipt.')
    expect(narration([msg('ghost', 'Old task reply'), msg('user', 'New task')])).toBeNull()
    expect(narration([])).toBeNull()
  })

  it('turns Markdown into plain words', () => {
    expect(plainText('I’ll **open** [Mail](https://x.test) and check `Inbox`.')).toBe('I’ll open Mail and check Inbox.')
    expect(plainText('## Plan\n- Open Safari\n- Fill the form')).toBe('Plan Open Safari Fill the form')
  })

  it('never gets longer than the limit, and marks a cut', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 2000 }), (t) => {
        const n = narration([msg('user', 'x'), msg('ghost', t, 1)])
        if (n === null) return
        expect(n.length).toBeLessThanOrEqual(MAX_NARRATION)
        if (plainText(t).length > MAX_NARRATION) expect(n.endsWith('…')).toBe(true)
      }),
    )
  })
})
