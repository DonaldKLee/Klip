import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { parseBlocks, parseInline, plainText, safeHref, type Block, type Inline } from './markdown'

function links(blocks: Block[]): string[] {
  const out: string[] = []
  const inl = (xs: Inline[]) => {
    for (const x of xs) {
      if (x.type === 'link') out.push(x.href)
      if ('children' in x) inl(x.children)
    }
  }
  const walk = (bs: Block[]) => {
    for (const b of bs) {
      if (b.type === 'p' || b.type === 'h') inl(b.children)
      if (b.type === 'list') b.items.forEach((it) => walk(it.blocks))
      if (b.type === 'quote') walk(b.blocks)
      if (b.type === 'table') [b.head, ...b.rows].forEach((r) => r.forEach(inl))
    }
  }
  walk(blocks)
  return out
}

describe('line breaks before labels', () => {
  const brs = (src: string) => (parseBlocks(src)[0] as { children: Array<{ type: string; gap?: true }> }).children.filter((n) => n.type === 'br')
  it('adds a gap before a bold run or a Label: line, not before plain text', () => {
    expect(brs('Intro\n**Method:** x')).toEqual([{ type: 'br', gap: true }])
    expect(brs('Intro\nQ5: what?')).toEqual([{ type: 'br', gap: true }])
    expect(brs('one\ntwo')).toEqual([{ type: 'br' }])
  })
})

const markdownish = fc.stringMatching(/^[a-z *_~`#>|\-\n[\]():/.0-9]{0,200}$/)

describe('markdown properties', () => {
  it('never throws, whatever the model sends', () => {
    fc.assert(fc.property(fc.oneof(fc.string({ maxLength: 400 }), markdownish), (s) => void parseBlocks(s)))
  })

  it('only ever links to http, https or mailto', () => {
    fc.assert(
      fc.property(fc.oneof(fc.string({ maxLength: 300 }), markdownish, fc.constantFrom('[x](javascript:alert(1))', '[x](data:text/html,hi)', '[x](file:///etc/passwd)')), (s) => {
        for (const href of links(parseBlocks(s))) expect(href).toMatch(/^(https?:\/\/|mailto:)/i)
      }),
    )
  })

  it('keeps the words of plain text', () => {
    fc.assert(
      // Text starting like "3. " or "1) " is a numbered list in Markdown, so it is left out.
      fc.property(fc.stringMatching(/^[A-Za-z0-9 ,.?!']{1,120}$/).filter((s) => !/^\s*\d+[.)]\s/.test(s)), (s) => {
        expect(plainText(parseBlocks(s)).replace(/\s+/g, ' ').trim()).toBe(s.replace(/\s+/g, ' ').trim())
      }),
    )
  })

  it('survives deep nesting without overflowing the stack', () => {
    expect(() => parseBlocks('>'.repeat(5000) + ' hi')).not.toThrow()
    expect(() => parseInline('**'.repeat(3000) + 'x')).not.toThrow()
    expect(() => parseBlocks(Array.from({ length: 200 }, (_, i) => `${' '.repeat(i * 2)}- item`).join('\n'))).not.toThrow()
  })
})

describe('markdown examples', () => {
  it('parses emphasis, strikethrough and code', () => {
    expect(parseInline('**bold** *it* ~~gone~~ `x*y`')).toEqual([
      { type: 'strong', children: [{ type: 'text', text: 'bold' }] },
      { type: 'text', text: ' ' },
      { type: 'em', children: [{ type: 'text', text: 'it' }] },
      { type: 'text', text: ' ' },
      { type: 'del', children: [{ type: 'text', text: 'gone' }] },
      { type: 'text', text: ' ' },
      { type: 'code', text: 'x*y' },
    ])
  })

  it('leaves snake_case and lone asterisks alone', () => {
    expect(plainText(parseBlocks('use my_var_name and 2 * 3'))).toBe('use my_var_name and 2 * 3')
  })

  it('parses a fenced block, even while it is still streaming', () => {
    expect(parseBlocks('```ts\nconst a = 1\n```')).toEqual([{ type: 'code', lang: 'ts', text: 'const a = 1' }])
    expect(parseBlocks('```py\nprint(1)')).toEqual([{ type: 'code', lang: 'py', text: 'print(1)' }])
  })

  it('parses nested lists and task items', () => {
    const [list] = parseBlocks('- one\n  - inner\n- [x] done')
    expect(list).toMatchObject({ type: 'list', ordered: false })
    if (list?.type !== 'list') throw new Error('not a list')
    expect(list.items).toHaveLength(2)
    expect(list.items[0]!.blocks[1]).toMatchObject({ type: 'list' })
    expect(list.items[1]!.checked).toBe(true)
  })

  it('parses tables with alignment', () => {
    const [t] = parseBlocks('| Item | Total |\n|:--|--:|\n| Taxi | $42 |')
    expect(t).toMatchObject({ type: 'table', align: ['left', 'right'] })
  })

  it('rejects unsafe link targets but keeps their text', () => {
    expect(safeHref('javascript:alert(1)')).toBeNull()
    expect(plainText(parseBlocks('[click](javascript:alert(1))'))).toBe('click')
  })
})

describe('math', () => {
  it('reads inline \\( ... \\) and $ ... $ as math', () => {
    expect(parseInline('so \\(\\gamma = 1.25\\) holds')).toEqual([
      { type: 'text', text: 'so ' },
      { type: 'math', tex: '\\gamma = 1.25' },
      { type: 'text', text: ' holds' },
    ])
    expect(parseInline('energy $E=mc^2$ here')).toEqual([
      { type: 'text', text: 'energy ' },
      { type: 'math', tex: 'E=mc^2' },
      { type: 'text', text: ' here' },
    ])
  })

  it('leaves prices and lone dollar signs alone', () => {
    expect(plainText(parseBlocks('It costs $5 today'))).toBe('It costs $5 today')
    expect(plainText(parseBlocks('from $3 to $4 each'))).toBe('from $3 to $4 each')
    // A table cell with a price stays a price, not math.
    const [t] = parseBlocks('| Item | Total |\n|:--|--:|\n| Taxi | $42 |')
    expect(t).toMatchObject({ type: 'table' })
    expect(plainText(parseBlocks('| Item | Total |\n|:--|--:|\n| Taxi | $42 |'))).toContain('$42')
  })

  it('reads display math as a block: $$...$$ and \\[...\\], one line or many', () => {
    expect(parseBlocks('$$ E = \\gamma m c^2 $$')).toEqual([{ type: 'math', tex: 'E = \\gamma m c^2' }])
    expect(parseBlocks('\\[\n\\gamma=\\frac{1}{\\sqrt{1-v^2}}\n\\]')).toEqual([{ type: 'math', tex: '\\gamma=\\frac{1}{\\sqrt{1-v^2}}' }])
    // Grimsby's reply shape: a \[ ... \] block with a one-line formula.
    expect(parseBlocks('\\[ \\gamma=\\frac{1}{0.8}=1.25 \\]')).toEqual([{ type: 'math', tex: '\\gamma=\\frac{1}{0.8}=1.25' }])
  })

  it('never throws on half-typed math while a reply streams in', () => {
    expect(() => parseInline('half $E=mc')).not.toThrow()
    expect(() => parseInline('open \\(x')).not.toThrow()
    expect(() => parseBlocks('$$\nx = y')).not.toThrow()
    // An unclosed inline $ stays plain text.
    expect(parseInline('half $E=mc')).toEqual([{ type: 'text', text: 'half $E=mc' }])
  })
})
