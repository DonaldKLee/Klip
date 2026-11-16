import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { ChatMessage } from '@shared/ipc'
import { MAX_NARRATION, READ_MS, narration, plainText, readingMs } from './narration'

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
    // Money keeps its dollar signs; math loses its marks.
    expect(plainText('The subtotal is $171.40, tax is $12.80 and the total is $184.20.')).toBe('The subtotal is $171.40, tax is $12.80 and the total is $184.20.')
    expect(plainText('It costs $5 or $6.')).toBe('It costs $5 or $6.')
    expect(plainText('Area is $\\pi r^2$, or $$x^2 + y^2$$.')).toBe('Area is \\pi r^2, or x^2 + y^2.')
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

describe('readingMs', () => {
  it('gives a short line the minimum and a full bubble about ten seconds', () => {
    expect(readingMs('Done.')).toBe(READ_MS.min)
    const full = 'Filed the receipt in Receipts and filled in the expense form with the three totals from the PDF. Nothing was submitted; the Submit button is waiting for you to check the numbers first.'
    expect(readingMs(full)).toBeGreaterThan(9000)
    expect(readingMs(full)).toBeLessThanOrEqual(READ_MS.max)
    expect(readingMs('   ')).toBe(0)
  })

  it('never goes down as the text gets longer, and stays in bounds', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 400 }), fc.string({ maxLength: 200 }), (a, more) => {
        if (!a.trim()) return
        const n = readingMs(a)
        expect(n).toBeGreaterThanOrEqual(READ_MS.min)
        expect(n).toBeLessThanOrEqual(READ_MS.max)
        expect(readingMs(`${a} ${more}`)).toBeGreaterThanOrEqual(n)
      }),
    )
  })
})
