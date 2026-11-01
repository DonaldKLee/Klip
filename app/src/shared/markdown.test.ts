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
