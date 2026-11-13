import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { BACKEND_IDS } from './ipc'
import {
  argsLength,
  argsPreview,
  decideMcpCall,
  fromLaunchName,
  isSendLikeTool,
  launchName,
  launchServers,
  mergeEnv,
  parseClaudeConfig,
  parseClaudeToolName,
  parseCodexConfig,
  parseKiroConfig,
  parseServerInput,
  parseStoredServers,
  parseToolList,
  suggestName,
  toView,
  type McpServerConfig,
} from './mcp-connections'
import type { ApprovalMode } from './policy'

const MODES: ApprovalMode[] = ['ask_every', 'ask_risky', 'run_free']

const server = (over: Partial<McpServerConfig> = {}): McpServerConfig => ({
  id: 's1',
  name: 'notes',
  command: '/usr/bin/notes-mcp',
  args: [],
  env: {},
  enabled: true,
  rule: 'ask',
  toolRules: {},
  tools: [
    { name: 'lookup_word', readOnly: true, description: '' },
    { name: 'send_email', readOnly: true, description: '' },
    { name: 'delete_note', readOnly: false, description: '' },
  ],
  source: 'manual',
  ...over,
})

const toolName = fc.stringMatching(/^[A-Za-z0-9_.:-]{1,40}$/)
const ruleArb = fc.constantFrom('ask' as const, 'read' as const, 'off' as const)
const toolRuleArb = fc.constantFrom('ask' as const, 'allow' as const, 'off' as const)
const configArb = fc.record({
  id: fc.constant('x'),
  name: fc.constantFrom('a', 'notes', 'git-hub'),
  command: fc.constant('/bin/x'),
  args: fc.array(fc.string({ maxLength: 8 }), { maxLength: 3 }),
  env: fc.dictionary(fc.stringMatching(/^[A-Z][A-Z0-9_]{0,8}$/), fc.string({ minLength: 1, maxLength: 20 })),
  enabled: fc.boolean(),
  rule: ruleArb,
  toolRules: fc.dictionary(toolName, toolRuleArb, { maxKeys: 4 }),
  tools: fc.option(fc.array(fc.record({ name: toolName, readOnly: fc.boolean(), description: fc.constant('') }), { maxLength: 5 }), { nil: null }),
  source: fc.constant('manual' as const),
})

describe('which servers an agent CLI is given', () => {
  it('a disabled server is never passed to any CLI', () => {
    fc.assert(
      fc.property(fc.array(configArb, { maxLength: 6 }), fc.constantFrom(...BACKEND_IDS), (servers, agent) => {
        const named = servers.map((s, i) => ({ ...s, name: `s${i}` }))
        const launched = launchServers(named, agent).map((l) => fromLaunchName(l.name))
        for (const s of named) if (!s.enabled) expect(launched).not.toContain(s.name)
        expect(launched.length).toBe(agent === 'codex' ? 0 : named.filter((s) => s.enabled).length)
      }),
    )
  })

  it('names every server apart from ghost-hands and from the CLI’s own servers', () => {
    expect(launchName('github')).toBe('klip-github')
    expect(fromLaunchName('klip-github')).toBe('github')
    expect(fromLaunchName('ghost-hands')).toBeNull()
    expect(fromLaunchName('github')).toBeNull()
    expect(parseClaudeToolName('mcp__klip-github__create_issue')).toEqual({ server: 'github', tool: 'create_issue' })
    expect(parseClaudeToolName('mcp__ghost-hands__click_point')).toBeNull()
    expect(parseClaudeToolName('mcp__github__create_issue')).toBeNull()
    expect(parseClaudeToolName('Read')).toBeNull()
  })
})

describe('the decision for one call', () => {
  it('an unknown tool is never allowed without asking', () => {
    fc.assert(
      fc.property(configArb, toolName, fc.constantFrom(...MODES), fc.nat(20), (s, tool, mode, sends) => {
        fc.pre(!(s.tools ?? []).some((t) => t.name === tool))
        expect(decideMcpCall({ server: s, tool, mode, sendsThisTask: sends, maxSends: 10 }).decision).not.toBe('allow')
      }),
    )
  })

  it('send-like tools never skip asking outside Full access, and stop at the limit', () => {
    fc.assert(
      fc.property(configArb, fc.constantFrom('send_email', 'postMessage', 'reply-to-thread', 'publish', 'create_message', 'slack_send'), fc.constantFrom(...MODES), fc.nat(20), (s, tool, mode, sends) => {
        const withTool = { ...s, tools: [...(s.tools ?? []), { name: tool, readOnly: true, description: '' }] }
        const v = decideMcpCall({ server: withTool, tool, mode, sendsThisTask: sends, maxSends: 10 })
        expect(v.send).toBe(true)
        if (mode !== 'run_free') expect(v.decision).not.toBe('allow')
        if (sends >= 10) expect(v.decision).toBe('deny')
      }),
    )
  })

  it('a server that is off or missing is always denied', () => {
    fc.assert(
      fc.property(configArb, toolName, fc.constantFrom(...MODES), (s, tool, mode) => {
        expect(decideMcpCall({ server: { ...s, enabled: false }, tool, mode, sendsThisTask: 0, maxSends: 10 }).decision).toBe('deny')
        expect(decideMcpCall({ server: undefined, tool, mode, sendsThisTask: 0, maxSends: 10 }).decision).toBe('deny')
      }),
    )
  })

  it('follows the tool’s rule, then the server’s', () => {
    const at = (s: McpServerConfig, tool: string, mode: ApprovalMode = 'ask_risky') => decideMcpCall({ server: s, tool, mode, sendsThisTask: 0, maxSends: 10 }).decision
    expect(at(server(), 'lookup_word')).toBe('ask')
    expect(at(server({ rule: 'read' }), 'lookup_word')).toBe('allow')
    expect(at(server({ rule: 'read' }), 'delete_note')).toBe('ask')
    // Read-only by the server's word, but it sends: still asks.
    expect(at(server({ rule: 'read' }), 'send_email')).toBe('ask')
    expect(at(server({ rule: 'read' }), 'send_email', 'run_free')).toBe('allow')
    expect(at(server({ rule: 'off' }), 'lookup_word')).toBe('deny')
    expect(at(server({ rule: 'off', toolRules: { lookup_word: 'ask' } }), 'lookup_word')).toBe('ask')
    expect(at(server({ toolRules: { delete_note: 'allow' } }), 'delete_note')).toBe('allow')
    expect(at(server({ toolRules: { delete_note: 'off' } }), 'delete_note')).toBe('deny')
    // An allow for a tool the server no longer lists asks.
    expect(at(server({ toolRules: { gone: 'allow' } }), 'gone')).toBe('ask')
    expect(at(server({ tools: null, rule: 'read' }), 'lookup_word')).toBe('ask')
    expect(at(server(), 'bad name!')).toBe('deny')
  })
})

describe('send-like tool names', () => {
  it('matches whole words only', () => {
    for (const t of ['send_email', 'sendEmail', 'post_message', 'postMessage', 'create_message', 'reply', 'publish-page', 'SMSSend', 'notify_user', 'share_doc']) expect(isSendLikeTool(t)).toBe(true)
    for (const t of ['postgres_query', 'list_messages', 'lookup_word', 'get_posts', 'emailer_status']) expect(isSendLikeTool(t)).toBe(false)
  })
})

describe('the server form', () => {
  it('accepts a plain server and rejects bad fields whole', () => {
    expect(parseServerInput({ name: 'git-hub', command: 'npx', args: ['-y', 'x'], env: { TOKEN: 'abc', KEEP: null } })).toEqual({ ok: true, value: { name: 'git-hub', command: 'npx', args: ['-y', 'x'], env: { TOKEN: 'abc', KEEP: null } } })
    for (const bad of [
      { name: 'Git Hub', command: 'x', args: [] },
      { name: 'a__b', command: 'x', args: [] },
      { name: 'ok', command: '', args: [] },
      { name: 'ok', command: 'x\nrm', args: [] },
      { name: 'ok', command: 'x', args: ['a\nb'] },
      { name: 'ok', command: 'x', args: 'nope' },
      { name: 'ok', command: 'x', args: [], env: { '1BAD': 'v' } },
      { name: 'ok', command: 'x', args: [], env: { KIROGO_BRIDGE_TOKEN_FILE: '/tmp/t' } },
      { name: 'ok', command: 'x', args: [], env: { A: 5 } },
      null,
      [],
    ]) {
      expect(parseServerInput(bad).ok).toBe(false)
    }
  })

  it('keeps a stored value only when asked, and never invents one', () => {
    expect(mergeEnv({ A: '1', B: '2' }, { A: null, C: '3' })).toEqual({ ok: true, value: { A: '1', C: '3' } })
    expect(mergeEnv({}, { A: null }).ok).toBe(false)
  })

  it('never shows env values to the renderer', () => {
    fc.assert(
      fc.property(configArb, fc.array(fc.stringMatching(/^[a-z0-9]{6,12}$/), { minLength: 1, maxLength: 4 }), (s, secrets) => {
        const env = Object.fromEntries(secrets.map((v, i) => [`K${i}`, `SECRET-${v}`]))
        const view = JSON.stringify(toView({ ...s, env }))
        for (const v of Object.values(env)) expect(view).not.toContain(v)
        expect(toView({ ...s, env }).envKeys).toEqual(Object.keys(env).sort())
      }),
    )
  })

  it('reads stored servers back, dropping anything malformed and turning unknowns off', () => {
    const good = { id: 'a1', name: 'notes', command: 'x', args: [], env: { T: 'v' }, enabled: true, rule: 'read', toolRules: { t: 'allow', 'bad name': 'allow', u: 'maybe' }, tools: [{ name: 't', annotations: { readOnlyHint: true } }], source: 'kiro' }
    const out = parseStoredServers([good, { ...good, id: 'a2' }, { ...good, id: 'a3', name: 'other', enabled: 'yes', rule: 'all' }, { id: 'bad' }, 5])
    expect(out.map((s) => s.name)).toEqual(['notes', 'other'])
    expect(out[0]!.toolRules).toEqual({ t: 'allow' })
    expect(out[0]!.tools).toEqual([{ name: 't', readOnly: true, description: '' }])
    expect(out[1]!.enabled).toBe(false)
    expect(out[1]!.rule).toBe('ask')
    expect(parseStoredServers('nope')).toEqual([])
  })
})

describe('tool lists', () => {
  it('keeps valid, unique names and the read-only hint only', () => {
    const list = parseToolList({ tools: [{ name: 'a', description: '  x\n y ', annotations: { readOnlyHint: true } }, { name: 'a' }, { name: 'b c' }, { name: 'b', annotations: { readOnlyHint: 'yes' } }, 7] })
    expect(list).toEqual([
      { name: 'a', readOnly: true, description: 'x y' },
      { name: 'b', readOnly: false, description: '' },
    ])
    expect(parseToolList({})).toBeNull()
  })
})

describe('arguments', () => {
  it('logs only a length and previews without Kiro’s purpose field', () => {
    expect(argsLength({ to: 'a@b.c' })).toBe(JSON.stringify({ to: 'a@b.c' }).length)
    expect(argsPreview({ to: 'a@b.c', __tool_use_purpose: 'because' })).toBe('{\n  "to": "a@b.c"\n}')
    expect(argsPreview({ big: 'x'.repeat(5000) }).length).toBeLessThan(2100)
  })
})

describe('importing', () => {
  it('reads Claude Code’s ~/.claude.json, top level and per project', () => {
    const text = JSON.stringify({
      mcpServers: { GitHub: { type: 'stdio', command: 'npx', args: ['-y', 'gh'], env: { GITHUB_TOKEN: 'secret' } }, remote: { type: 'http', url: 'https://x' } },
      projects: { '/p': { mcpServers: { 'my files': { command: 'files-mcp' } } } },
    })
    const out = parseClaudeConfig(text, '~/.claude.json')
    expect(out.map((c) => [c.name, c.skip === null])).toEqual([
      ['github', true],
      ['remote', false],
      ['my-files', true],
    ])
    expect(out[0]!.env).toEqual({ GITHUB_TOKEN: 'secret' })
    expect(parseClaudeConfig('not json', 'f')).toEqual([])
  })

  it('reads Kiro CLI’s mcp.json', () => {
    const out = parseKiroConfig(JSON.stringify({ mcpServers: { fetch: { command: 'uvx', args: ['mcp-server-fetch'], env: {}, disabled: false } } }), 'f')
    expect(out).toEqual([{ name: 'fetch', command: 'uvx', args: ['mcp-server-fetch'], env: {}, from: 'kiro', file: 'f', skip: null }])
  })

  it('reads Codex’s config.toml mcp_servers tables and nothing else', () => {
    const toml = `
model = "o3"
[mcp_servers.docs]
command = "npx" # a comment
args = [
  "-y",
  "docs-mcp", # trailing
]
env = { "API_KEY" = "k#1", OTHER = 'lit' }
startup_timeout_sec = 20

[mcp_servers."Big Server"]
command = 'big'
[mcp_servers."Big Server".env]
TOKEN = "t\\u0041"

[mcp_servers.broken]
command = """multi"""

[profiles.x]
command = "not-a-server"
`
    const out = parseCodexConfig(toml, '~/.codex/config.toml')
    expect(out.map((c) => c.name)).toEqual(['docs', 'big-server', 'broken'])
    expect(out[0]).toMatchObject({ command: 'npx', args: ['-y', 'docs-mcp'], env: { API_KEY: 'k#1', OTHER: 'lit' }, skip: null })
    expect(out[1]).toMatchObject({ command: 'big', env: { TOKEN: 'tA' }, skip: null })
    expect(out[2]!.skip).not.toBeNull()
  })

  it('never throws on any input', () => {
    fc.assert(
      fc.property(fc.string(), (s) => {
        parseCodexConfig(s, 'f')
        parseClaudeConfig(s, 'f')
        parseKiroConfig(s, 'f')
      }),
    )
  })

  it('suggests valid names', () => {
    expect(suggestName('My Server!')).toBe('my-server')
    expect(suggestName('***')).toBeNull()
    fc.assert(fc.property(fc.string(), (s) => {
      const n = suggestName(s)
      if (n !== null) expect(parseServerInput({ name: n, command: 'x', args: [] }).ok).toBe(true)
    }))
  })
})
