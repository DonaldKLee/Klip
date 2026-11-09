import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { kiroPermissionReply } from './events'
import { expectedFor, fixtureLines, fixtureNames, replayKiro } from './replay'

describe('Kiro CLI (ACP) replay', () => {
  for (const name of fixtureNames('kiro')) {
    it(`replays ${name}`, () => {
      expect(replayKiro(fixtureLines(name))).toEqual(expectedFor(name))
    })
  }

  it('ignores lines it does not know, wherever they fall', () => {
    const junk = fc.oneof(fc.string(), fc.constantFrom('{"method":"zzz"}', '[]', 'null', '1', '{"method":"session/update"}', '{"method":"session/update","params":null}'))
    fc.assert(
      fc.property(fc.array(junk, { maxLength: 8 }), fc.nat(), (extra, at) => {
        const lines = fixtureLines('kiro-tool.jsonl')
        const i = at % (lines.length + 1)
        expect(replayKiro([...lines.slice(0, i), ...extra, ...lines.slice(i)])).toEqual(replayKiro(lines))
      }),
    )
  })

  it('only ever allows ghost-hands tools and read-only kinds', () => {
    const opts = [{ optionId: 'y', kind: 'allow_once' }, { optionId: 'n', kind: 'reject_once' }]
    const chosen = (title: string, kind: string) => (kiroPermissionReply({ toolCall: { title, kind }, options: opts }).result as { outcome: { optionId?: string } }).outcome.optionId
    expect(chosen('ghost-hands click_element', 'other')).toBe('y')
    expect(chosen('Read file', 'read')).toBe('y')
    expect(chosen('Search', 'search')).toBe('y')
    for (const kind of ['execute', 'edit', 'delete', 'move', 'other']) expect(chosen('Anything else', kind)).toBe('n')
  })

  it('never allows anything for a request with no usable options', () => {
    fc.assert(
      fc.property(fc.string(), fc.string(), (title, kind) => {
        const r = kiroPermissionReply({ toolCall: { title, kind }, options: [] }).result as { outcome: { outcome: string } }
        expect(r.outcome.outcome).toBe('cancelled')
      }),
    )
  })
})
