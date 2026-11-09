import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { codexFriendlyError } from './events'
import { expectedFor, fixtureLines, fixtureNames, replayCodex } from './replay'

describe('Codex stream replay', () => {
  for (const name of fixtureNames('codex')) {
    it(`replays ${name}`, () => {
      const steps = replayCodex(fixtureLines(name))
      expect(steps).toEqual(expectedFor(name))
      expect(steps.filter((s) => s.type === 'end')).toHaveLength(1)
    })
  }

  it('ignores lines it does not know, wherever they fall', () => {
    const junk = fc.oneof(fc.string(), fc.constantFrom('{"type":"zzz"}', '[]', 'null', '7', '{"type":"item.completed"}', '{"type":"item.completed","item":null}'))
    fc.assert(
      fc.property(fc.array(junk, { maxLength: 8 }), fc.nat(), (extra, at) => {
        const lines = fixtureLines('codex-tool.jsonl')
        const i = at % (lines.length + 1)
        expect(replayCodex([...lines.slice(0, i), ...extra, ...lines.slice(i)])).toEqual(replayCodex(lines))
      }),
    )
  })

  it('shows the plain message from a JSON error, or the raw text', () => {
    expect(codexFriendlyError('{"error":{"message":"Out of credits"}}')).toBe('Out of credits')
    expect(codexFriendlyError('{"message":"Nope"}')).toBe('Nope')
    expect(codexFriendlyError('plain failure')).toBe('plain failure')
    expect(codexFriendlyError('')).toBe('Codex stopped unexpectedly.')
  })
})
