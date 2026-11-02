import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseClaudeAliases, parseCodexModels, parseKiroModels } from '@shared/models'

// Recorded from the installed CLIs: kiro-cli 2.37, codex 0.161, Claude Code 2.1.
const fixture = (name: string) => readFileSync(join(__dirname, '__fixtures__', name), 'utf8')

describe('model parsers with recorded CLI output', () => {
  it('reads the Kiro CLI account list', () => {
    const models = parseKiroModels(fixture('kiro-list-models.json'))
    expect(models.length).toBeGreaterThan(3)
    expect(models[0]).toMatchObject({ id: 'auto' })
    expect(models.every((m) => m.description.length > 0)).toBe(true)
  })

  it('reads the Codex catalog, keeping only listed models in priority order', () => {
    const raw = fixture('codex-debug-models.json')
    const models = parseCodexModels(raw)
    const listed = JSON.parse(raw).models.filter((m: { visibility: string }) => m.visibility === 'list')
    expect(models.map((m) => m.id).sort()).toEqual(listed.map((m: { slug: string }) => m.slug).sort())
    expect(models.some((m) => m.id === 'gpt-reserve')).toBe(false)
  })

  it('reads the aliases Claude Code’s help names', () => {
    const ids = parseClaudeAliases(fixture('claude-help.txt')).map((m) => m.id)
    expect(ids).toEqual(expect.arrayContaining(['opus', 'sonnet']))
    expect(ids).not.toContain('e')
  })
})
