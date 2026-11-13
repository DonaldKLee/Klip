import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { McpServers, listServerTools, type Sealer } from './mcp-servers'

const dirs: string[] = []
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})
function tmp(): string {
  const d = mkdtempSync(join(tmpdir(), 'klip-mcp-'))
  dirs.push(d)
  return d
}

/** A reversible stand-in for the Keychain, so a test can see nothing is stored in the clear. */
const sealer: Sealer = { seal: (p) => `sealed:${Buffer.from(p).toString('base64')}`, open: (s) => (s.startsWith('sealed:') ? Buffer.from(s.slice(7), 'base64').toString() : null) }

function memoryStore() {
  const data = new Map<string, string>()
  return { data, get: <T,>(k: string, f: T): T => (data.has(k) ? (JSON.parse(data.get(k)!) as T) : f), set: (k: string, v: unknown) => void data.set(k, JSON.stringify(v)) }
}

describe('the user’s MCP servers', () => {
  it('adds a server off, seals its env, and never shows the values', () => {
    const store = memoryStore()
    const m = new McpServers(store, sealer, () => {}, tmp())
    expect(m.add({ name: 'mail', command: 'mail-mcp', args: [], env: { TOKEN: 'abc-very-secret' } })).toEqual({ ok: true })
    expect(m.all()[0]).toMatchObject({ enabled: false, rule: 'ask', env: { TOKEN: 'abc-very-secret' } })
    expect(JSON.stringify(m.view())).not.toContain('abc-very-secret')
    expect(m.view().servers[0]!.envKeys).toEqual(['TOKEN'])
    expect(store.data.get('mcpConnections')).not.toContain('abc-very-secret')
    // Read back from the store.
    expect(new McpServers(store, sealer, () => {}, tmp()).all()[0]!.env).toEqual({ TOKEN: 'abc-very-secret' })
  })

  it('does not save when secrets can’t be sealed, and turns off a server whose secrets can’t be opened', () => {
    const store = memoryStore()
    const broken: Sealer = { seal: () => null, open: () => null }
    expect(new McpServers(store, broken, () => {}, tmp()).add({ name: 'a', command: 'x', args: [], env: { K: 'v' } }).ok).toBe(false)
    const m = new McpServers(store, sealer, () => {}, tmp())
    m.add({ name: 'a', command: 'x', args: [], env: { K: 'v' } })
    m.setEnabled(m.all()[0]!.id, true)
    const reopened = new McpServers(store, broken, () => {}, tmp())
    expect(reopened.all()[0]).toMatchObject({ enabled: false, env: {} })
  })

  it('keeps a saved value when the form sends null, and turns a changed server off', () => {
    const m = new McpServers(memoryStore(), sealer, () => {}, tmp())
    m.add({ name: 'a', command: 'x', args: [], env: { K: 'v' } })
    const id = m.all()[0]!.id
    m.setEnabled(id, true)
    expect(m.update(id, { name: 'a', command: 'x', args: [], env: { K: null } })).toEqual({ ok: true })
    expect(m.all()[0]).toMatchObject({ enabled: true, env: { K: 'v' } })
    m.update(id, { name: 'a', command: 'y', args: [], env: { K: null } })
    expect(m.all()[0]).toMatchObject({ enabled: false, command: 'y', env: { K: 'v' } })
  })

  it('imports from the CLIs’ files without changing them, each one starting off', () => {
    const home = tmp()
    mkdirSync(join(home, '.codex'))
    mkdirSync(join(home, '.kiro', 'settings'), { recursive: true })
    const files = {
      [join(home, '.claude.json')]: JSON.stringify({ mcpServers: { gh: { command: 'gh-mcp', env: { GH: 'tok' } } } }),
      [join(home, '.codex', 'config.toml')]: '[mcp_servers.docs]\ncommand = "docs"\n',
      [join(home, '.kiro', 'settings', 'mcp.json')]: JSON.stringify({ mcpServers: { gh: { command: 'gh-mcp', env: { GH: 'tok' } }, web: { url: 'https://x' } } }),
    }
    for (const [p, t] of Object.entries(files)) writeFileSync(p, t)
    const before = Object.keys(files).map((p) => [readFileSync(p, 'utf8'), statSync(p).mtimeMs])
    const m = new McpServers(memoryStore(), sealer, () => {}, home)
    m.scanImports()
    const v = m.view()
    // gh appears once, the remote one can't be added.
    expect(v.imports.map((i) => [i.name, i.skip === null])).toEqual([
      ['gh', true],
      ['docs', true],
      ['web', false],
    ])
    expect(JSON.stringify(v)).not.toContain('tok')
    expect(m.addImport(v.imports[0]!.id)).toEqual({ ok: true })
    expect(m.all()[0]).toMatchObject({ name: 'gh', enabled: false, source: 'claude', env: { GH: 'tok' } })
    expect(m.addImport(v.imports[2]!.id).ok).toBe(false)
    expect(Object.keys(files).map((p) => [readFileSync(p, 'utf8'), statSync(p).mtimeMs])).toEqual(before)
  })

  it('keeps tool rules only for tools the server lists', () => {
    const m = new McpServers(memoryStore(), sealer, () => {}, tmp())
    m.add({ name: 'a', command: 'x', args: [], env: {} })
    const id = m.all()[0]!.id
    expect(m.setToolRule(id, 'anything', 'allow').ok).toBe(false)
    expect(m.setRule(id, 'everything').ok).toBe(false)
    expect(m.setEnabled(id, 'yes').ok).toBe(false)
  })
})

describe('listing a server’s tools', () => {
  it('speaks just enough MCP to read tools/list', async () => {
    const dir = tmp()
    const script = join(dir, 'srv.js')
    writeFileSync(
      script,
      `const rl = require('readline').createInterface({ input: process.stdin })
rl.on('line', (l) => { const m = JSON.parse(l); const out = (r) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: m.id, result: r }) + '\\n')
  if (m.method === 'initialize') out({ protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'x', version: '0' } })
  if (m.method === 'tools/list') out({ tools: [{ name: 'lookup', annotations: { readOnlyHint: true } }, { name: 'send_it', description: 'Sends.' }] }) })`,
    )
    const r = await listServerTools({ command: process.execPath, args: [script], env: {} }, dir)
    expect(r).toEqual({ ok: true, value: [{ name: 'lookup', readOnly: true, description: '' }, { name: 'send_it', readOnly: false, description: 'Sends.' }] })
  })

  it('fails cleanly for a command that isn’t there or never answers', async () => {
    const dir = tmp()
    expect((await listServerTools({ command: join(dir, 'missing'), args: [], env: {} }, dir)).ok).toBe(false)
    const quiet = join(dir, 'quiet.js')
    writeFileSync(quiet, 'setInterval(() => {}, 1000)')
    expect((await listServerTools({ command: process.execPath, args: [quiet], env: {} }, dir, 300)).ok).toBe(false)
  })
})
