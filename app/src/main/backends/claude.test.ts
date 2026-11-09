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

  it('counts uncached input and output, not cache reads', () => {
    expect(claudeFreshTokens({ input_tokens: 10, cache_creation_input_tokens: 5, cache_read_input_tokens: 1000, output_tokens: 7 })).toBe(22)
    expect(claudeFreshTokens(null)).toBe(0)
    expect(claudeFreshTokens({ input_tokens: -4, output_tokens: Number.NaN })).toBe(0)
  })
})
