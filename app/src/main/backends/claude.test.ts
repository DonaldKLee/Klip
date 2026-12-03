import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { claudeFreshTokens } from './events'
import { expectedFor, fixtureLines, fixtureNames, replayClaude } from './replay'

describe('Claude Code stream replay', () => {
  for (const name of fixtureNames('claude')) {
    it(`replays ${name}`, () => {
      const steps = replayClaude(fixtureLines(name))
      expect(steps).toEqual(expectedFor(name))
      expect(steps.filter((s) => s.type === 'end')).toHaveLength(1)
    })
  }

  it('ignores lines it does not know, wherever they fall', () => {
    const junk = fc.oneof(fc.string(), fc.constantFrom('{"type":"zzz"}', '[]', 'null', '42', '"text"', '{"type":"assistant"}', '{"type":"assistant","message":{"content":"x"}}'))
    fc.assert(
      fc.property(fc.array(junk, { maxLength: 8 }), fc.nat(), (extra, at) => {
        const lines = fixtureLines('claude-tool.jsonl')
        const mixed = [...lines.slice(0, at % (lines.length + 1)), ...extra, ...lines.slice(at % (lines.length + 1))]
        const real = replayClaude(lines)
        const got = replayClaude(mixed)
        // The same real steps in the same order; junk may add a session step at most (a bare object with no fields adds none).
        expect(got.filter((s) => s.type !== 'session')).toEqual(real.filter((s) => s.type !== 'session'))
      }),
    )
  })

  it('streams each text block into its own bubble by real index, and the final message adds no duplicate (B1)', () => {
    const blocks = fc.array(fc.array(fc.string({ minLength: 1, maxLength: 12 }), { minLength: 1, maxLength: 6 }), { minLength: 1, maxLength: 3 })
    fc.assert(
      fc.property(blocks, (chunksPerBlock) => {
        const id = 'msg_p'
        const lines = chunksPerBlock.flatMap((chunks, index) =>
          chunks.map((text) => JSON.stringify({ type: 'stream_event', api_message_id: id, parent_tool_use_id: null, event: { type: 'content_block_delta', index, delta: { type: 'text_delta', text } } })),
        )
        const content = chunksPerBlock.map((chunks) => ({ type: 'text', text: chunks.join('') }))
        lines.push(JSON.stringify({ type: 'assistant', message: { id, content } }))
        const texts = replayClaude(lines).filter((s): s is Extract<typeof s, { type: 'text' }> => s.type === 'text')
        chunksPerBlock.forEach((chunks, index) => {
          const mine = texts.filter((s) => s.id === `${id}-${index}`)
          // Every delta appends, in order, to this block's own bubble (keyed by the real block index)...
          expect(mine.filter((s) => s.append).map((s) => s.text).join('')).toBe(chunks.join(''))
          // ...and because the text streamed, the final whole message adds NO second (append:false) bubble.
          // That duplicate was B1: a text block after a tool call got a different id and showed twice.
          expect(mine.some((s) => !s.append)).toBe(false)
        })
        // No text step carries an id the deltas never used (the old bug minted `${message.id}-${arrayIndex}`).
        const streamedIds = new Set(chunksPerBlock.map((_, index) => `${id}-${index}`))
        expect(texts.every((s) => streamedIds.has(s.id))).toBe(true)
      }),
    )
  })

  it('counts uncached input and output, not cache reads', () => {
    expect(claudeFreshTokens({ input_tokens: 10, cache_creation_input_tokens: 5, cache_read_input_tokens: 1000, output_tokens: 7 })).toBe(22)
    expect(claudeFreshTokens(null)).toBe(0)
    expect(claudeFreshTokens({ input_tokens: -4, output_tokens: Number.NaN })).toBe(0)
  })
})
