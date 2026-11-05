import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { isModelId, parseClaudeAliases, parseCodexModels, parseKiroModels, parseModelChoice, resolveModel, whoLine, type ModelCatalog } from './models'

describe('model properties', () => {
  const junk = fc.oneof(fc.string({ maxLength: 500 }), fc.jsonValue().map((v) => JSON.stringify(v)), fc.constantFrom('{"models":[{"model_id":"a b"}]}', '{"models":[{"slug":"$(rm -rf ~)"}]}', '--model <m> e.g. \'x y\''))

  it('parsers never throw, and only return ids that are safe to pass to a CLI', () => {
    fc.assert(
      fc.property(junk, (raw) => {
        for (const m of [...parseKiroModels(raw), ...parseCodexModels(raw), ...parseClaudeAliases(raw)]) {
          expect(isModelId(m.id)).toBe(true)
          expect(m.id).not.toMatch(/[\s'"`$;&|<>\\]/)
        }
      }),
    )
  })

  it('a choice for another agent CLI never applies', () => {
    const agent = fc.constantFrom('kiro' as const, 'claude' as const, 'codex' as const)
    fc.assert(
      fc.property(agent, agent, fc.stringMatching(/^[a-z][a-z0-9.-]{0,20}$/), (picked, running, id) => {
        const r = resolveModel({ agent: picked, id }, running, null)
        if (picked !== running) expect(r.id).toBeNull()
        else expect(r.id).toBe(id)
      }),
    )
  })

  it('never sends Kiro a model the account no longer lists', () => {
    const catalog: ModelCatalog = { agent: 'kiro', models: [{ id: 'auto', name: 'auto', description: '' }], defaultId: 'auto', source: 'cli', fetchedAt: 0, error: null }
    expect(resolveModel({ agent: 'kiro', id: 'gone-model' }, 'kiro', catalog)).toMatchObject({ id: null })
    expect(resolveModel({ agent: 'kiro', id: 'auto' }, 'kiro', catalog).id).toBe('auto')
  })

  it('rejects anything from the renderer that is not a clean choice', () => {
    fc.assert(
      fc.property(fc.jsonValue(), (v) => {
        const c = parseModelChoice(v)
        if (c) expect(isModelId(c.id)).toBe(true)
      }),
    )
    expect(parseModelChoice({ agent: 'codex', id: 'gpt; rm -rf' })).toBeNull()
  })
})

describe('who line', () => {
  it('names the helper, its agent and its model', () => {
    expect(whoLine('Wisp', 'Claude Code', 'Sonnet')).toBe('Wisp · Claude Code · Sonnet')
    expect(whoLine('Wisp', 'Kiro CLI', null)).toBe('Wisp · Kiro CLI')
    expect(whoLine('Wisp', null, null)).toBe('Wisp')
    expect(whoLine('Wisp', ' ', '')).toBe('Wisp')
  })
})
