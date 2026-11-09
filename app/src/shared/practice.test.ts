import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { PRACTICE_ITEMS, buildExpenseForm, buildReceiptPdf, dollars, practicePrompt, totalCents, type PracticeItem } from './practice'

const dec = new TextDecoder()

const items = fc.array(
  fc.record({ label: fc.stringMatching(/^[A-Za-z][A-Za-z ]{0,20}$/), cents: fc.integer({ min: 1, max: 99_999 }) }),
  { minLength: 1, maxLength: 6 },
)

describe('the practice receipt', () => {
  it('has three invented items and a total that adds up', () => {
    expect(PRACTICE_ITEMS).toHaveLength(3)
    expect(dollars(totalCents(PRACTICE_ITEMS))).toBe('$50.00')
    expect(dollars(5)).toBe('$0.05')
    expect(dollars(1240)).toBe('$12.40')
  })

  it('is a well-formed PDF: every object where the table says it is, ending where startxref points', () => {
    fc.assert(
      fc.property(items, (list: PracticeItem[]) => {
        const text = dec.decode(buildReceiptPdf(list))
        expect(text.startsWith('%PDF-1.4\n')).toBe(true)
        expect(text.endsWith('%%EOF\n')).toBe(true)
        const start = Number(/startxref\n(\d+)\n/.exec(text)![1])
        expect(text.slice(start, start + 4)).toBe('xref')
        const entries = [...text.slice(start).matchAll(/(\d{10}) 00000 n /g)].map((m) => Number(m[1]))
        expect(entries).toHaveLength(5)
        entries.forEach((off, i) => expect(text.slice(off, off + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`))
        // The stream length it declares is the stream it has.
        const m = /<< \/Length (\d+) >>\nstream\n([\s\S]*?)\nendstream/.exec(text)!
        expect(new TextEncoder().encode(m[2]!).length).toBe(Number(m[1]))
      }),
    )
  })

  it('shows every item and the total as readable text', () => {
    const text = dec.decode(buildReceiptPdf())
    for (const i of PRACTICE_ITEMS) {
      expect(text).toContain(i.label)
      expect(text).toContain(dollars(i.cents))
    }
    expect(text).toContain(`Total    ${dollars(totalCents(PRACTICE_ITEMS))}`)
  })

  it('never lets a label break out of its text string', () => {
    const text = dec.decode(buildReceiptPdf([{ label: 'Evil (x) \\ y', cents: 100 }]))
    expect(text).toContain('(Evil \\(x\\) \\\\ y    $1.00) Tj')
  })
})

describe('the practice expense form', () => {
  const html = buildExpenseForm()

  it('sends nothing anywhere', () => {
    expect(html).not.toMatch(/https?:\/\//)
    expect(html).not.toMatch(/fetch\(|XMLHttpRequest|sendBeacon|WebSocket|<img|<link|src=/i)
    expect(html).toContain("default-src 'none'")
    expect(html).toContain("form-action 'none'")
    expect(html).toContain('Nothing was sent')
  })

  it('has a labeled field for each item, a total and a Submit button', () => {
    for (const [i, it] of PRACTICE_ITEMS.entries()) {
      expect(html).toContain(`<label for="item${i + 1}">${it.label}</label>`)
      expect(html).toContain(`id="item${i + 1}"`)
    }
    expect(html).toContain('<label for="total">Total</label>')
    expect(html).toContain('<button type="submit">Submit</button>')
  })

  it('escapes whatever a label contains', () => {
    const evil = buildExpenseForm([{ label: '<script>alert(1)</script>', cents: 1 }])
    expect(evil).not.toContain('<script>alert')
    expect(evil).toContain('&#60;script&#62;')
  })
})

describe('the practice prompt', () => {
  it('names the folder and stops before Submit', () => {
    const p = practicePrompt('/tmp/klip-practice')
    expect(p).toContain('/tmp/klip-practice')
    expect(p).toMatch(/stop before Submit/)
    expect(p).toMatch(/made-up/)
  })
})
