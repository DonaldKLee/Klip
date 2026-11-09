import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { claudeArgs } from './backends/claude'
import { codexArgs } from './backends/codex'
import { lead, type TurnContext } from './backends/types'
import { findSkills } from './skills'

const homes: string[] = []
afterEach(() => {
  for (const h of homes.splice(0)) rmSync(h, { recursive: true, force: true })
})

function home(): string {
  const h = mkdtempSync(join(tmpdir(), 'klip-skills-'))
  homes.push(h)
  return h
}

function skill(dir: string, name: string, description = `About ${name}.`): void {
  mkdirSync(join(dir, name), { recursive: true })
  writeFileSync(join(dir, name, 'SKILL.md'), `---\nname: ${name}\ndescription: ${description}\n---\nBody.\n`)
}

describe('findSkills', () => {
  it('finds each CLI’s own skills, including ones synced from the Claude app', () => {
    const h = home()
    skill(join(h, '.claude/skills'), 'impeccable')
    skill(join(h, '.claude/skills/synced/account-1'), 'morning')
    skill(join(h, '.claude/plugins/synced/account-1/plugin-1/skills'), 'code-review')
    skill(join(h, '.agents/skills'), 'figma')
    skill(join(h, '.kiro/skills'), 'impeccable')
    expect(findSkills('claude', h).map((s) => s.name)).toEqual(['code-review', 'impeccable', 'morning'])
    expect(findSkills('codex', h).map((s) => s.name)).toEqual(['figma'])
    expect(findSkills('kiro', h).map((s) => s.name)).toEqual(['impeccable'])
  })

  it('follows symlinked skill folders, skips broken ones, and keeps the first of a name', () => {
    const h = home()
    const elsewhere = join(h, 'elsewhere')
    skill(elsewhere, 'linked')
    mkdirSync(join(h, '.agents/skills'), { recursive: true })
    symlinkSync(join(elsewhere, 'linked'), join(h, '.agents/skills/linked'))
    mkdirSync(join(h, '.agents/skills/empty'))
    skill(join(h, '.codex/skills'), 'linked', 'A second copy.')
    const found = findSkills('codex', h)
    expect(found).toEqual([{ name: 'linked', description: 'About linked.' }])
  })

  it('finds nothing when there are no folders', () => {
    expect(findSkills('claude', home())).toEqual([])
  })
})

const ctx = (over: Partial<TurnContext> = {}): TurnContext => ({ cwd: '/tmp', mcp: { name: 'ghost-hands', command: 'uv', args: [], env: {} }, ghostName: 'Wisp', pace: null, model: null, ...over })

describe('skills never widen what a CLI may do', () => {
  it('Claude Code: the Skill tool is the only addition, and there is still no shell or file writing', () => {
    const on = claudeArgs(ctx({ skills: true }), '/tmp/mcp.json', 'ghost-hands', null)
    const off = claudeArgs(ctx(), '/tmp/mcp.json', 'ghost-hands', null)
    expect(on).toContain('--tools=Read,Glob,Grep,Skill')
    expect(on).toContain('--allowedTools=mcp__ghost-hands,Skill')
    expect(off).toContain('--tools=Read,Glob,Grep')
    expect(off).toContain('--disable-slash-commands')
    for (const args of [on, off]) {
      expect(args).toContain('--strict-mcp-config')
      expect(args.join(' ')).not.toMatch(/Bash|Edit|Write|NotebookEdit|WebFetch/)
    }
  })

  it('Codex: a skill can never install MCP servers, and off skips the user’s skill folders', () => {
    const on = codexArgs(ctx({ skills: true }), null, 'hi').join('\n')
    const off = codexArgs(ctx(), null, 'hi').join('\n')
    for (const args of [on, off]) {
      expect(args).toContain('features.skill_mcp_dependency_install=false')
      expect(args).toContain('sandbox_mode="read-only"')
      expect(args).toContain('--ignore-user-config')
    }
    expect(off).toContain('features.skip_host_skill_discovery=true')
    expect(on).not.toContain('skip_host_skill_discovery')
  })

  it('a skill call goes first, so the CLI reads it as a command', () => {
    expect(lead({ command: '/impeccable' }, 'brief and message')).toBe('/impeccable brief and message')
    expect(lead({}, 'brief and message')).toBe('brief and message')
    const args = codexArgs(ctx({ skills: true, command: '$impeccable' }), 'thread-1', 'polish it')
    expect(args.at(-1)).toBe('$impeccable polish it')
  })
})
