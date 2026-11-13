import { mkdtempSync, readFileSync, rmSync, statSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { DEFAULT_POLICY } from '@shared/policy'
import { BridgeServer } from '../bridge-server'
import { buildServerSpec } from '../mcp-spec'
import { codexArgs } from './codex'
import { claudeArgs, claudeMcpConfig } from './claude'
import fc from 'fast-check'
import { launchServers, type McpServerConfig } from '@shared/mcp-connections'
import type { TurnContext } from './types'

const dirs: string[] = []
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

function server() {
  const dir = mkdtempSync(join(tmpdir(), 'klip-bridge-'))
  dirs.push(dir)
  return { dir, bridge: new BridgeServer(dir, {} as never) }
}

describe('the bridge token stays out of every command line (security rule 7)', () => {
  it('goes to a private file, and the endpoint names only the file', () => {
    const { dir, bridge } = server()
    const ep = bridge.endpointFor('session-1')
    expect(Object.keys(ep).sort()).toEqual(['socketPath', 'tokenFile'])
    const token = readFileSync(ep.tokenFile, 'utf8')
    expect(token).toMatch(/^[0-9a-f]{64}$/)
    expect(statSync(ep.tokenFile).mode & 0o777).toBe(0o600)
    expect(statSync(join(dir, 'tokens')).mode & 0o777).toBe(0o700)
    // The same session keeps the same token and file.
    expect(readFileSync(bridge.endpointFor('session-1').tokenFile, 'utf8')).toBe(token)
    expect(bridge.endpointFor('session-2').tokenFile).not.toBe(ep.tokenFile)
  })

  it('is deleted when the session closes, and old files are swept at start-up', () => {
    const { dir, bridge } = server()
    const ep = bridge.endpointFor('s')
    bridge.revoke('s')
    expect(existsSync(ep.tokenFile)).toBe(false)
    bridge.endpointFor('left-behind')
    expect(readFileSync(join(dir, 'tokens', 'left-behind'), 'utf8')).toHaveLength(64)
    new BridgeServer(dir, {} as never)
    expect(existsSync(join(dir, 'tokens', 'left-behind'))).toBe(false)
  })

  it('never uses a path-like session id to leave the token folder', () => {
    const { dir, bridge } = server()
    const ep = bridge.endpointFor('../../etc/evil')
    expect(ep.tokenFile.startsWith(join(dir, 'tokens') + '/')).toBe(true)
    expect(ep.tokenFile).not.toContain('..')
  })

  it('is in no argument or environment value an agent CLI is given', () => {
    const { bridge } = server()
    const ep = bridge.endpointFor('s')
    const token = readFileSync(ep.tokenFile, 'utf8')
    const spec = buildServerSpec('/usr/bin/uv', '/app/ghost-hands', ep, [1, 2], '/usr/bin')
    expect(JSON.stringify(spec)).not.toContain(token)
    expect(spec.env).not.toHaveProperty('KIROGO_BRIDGE_TOKEN')
    expect(spec.env.KIROGO_BLOCKED_APPS!.split(',')).toEqual(DEFAULT_POLICY.blockedApps)
    expect(spec.env.KIROGO_BRIDGE_TOKEN_FILE).toBe(ep.tokenFile)

    const ctx: TurnContext = { cwd: '/tmp', mcp: spec, ghostName: 'Wisp', pace: 'balanced', model: null }
    for (const args of [codexArgs(ctx, null, 'hello'), codexArgs(ctx, 'thread-1', 'hello'), codexArgs({ ...ctx, ephemeral: true }, null, 'hello')]) {
      expect(args.join('\n')).not.toContain(token)
      expect(args.join('\n')).toContain('KIROGO_BRIDGE_TOKEN_FILE')
    }
  })
})

describe('the user’s own MCP servers (D65)', () => {
  const spec = buildServerSpec('/usr/bin/uv', '/app/ghost-hands', { socketPath: '/run/s.sock', tokenFile: '/run/tokens/s' }, [1], '/usr/bin')
  const secretArb = fc.stringMatching(/^[A-Za-z0-9]{12,24}$/).map((s) => `sk-${s}`)
  const serversArb = fc.array(
    fc.record({ on: fc.boolean(), secret: secretArb, arg: fc.stringMatching(/^[a-z]{0,6}$/) }),
    { minLength: 1, maxLength: 4 },
  ).map((xs) =>
    xs.map(
      (x, i): McpServerConfig => ({ id: `id${i}`, name: `srv${i}`, command: '/bin/srv', args: [x.arg], env: { API_KEY: x.secret }, enabled: x.on, rule: 'ask', toolRules: {}, tools: null, source: 'manual' }),
    ),
  )

  it('launch args never contain env secret values, for any CLI', () => {
    fc.assert(
      fc.property(serversArb, fc.boolean(), (servers, skills) => {
        for (const agent of ['claude', 'codex', 'kiro'] as const) {
          const ctx: TurnContext = { cwd: '/tmp', mcp: spec, ghostName: 'Wisp', pace: null, model: null, skills, servers: launchServers(servers, agent) }
          const argv = [...claudeArgs(ctx, '/tmp/c/mcp.json', 'ghost-hands', null), ...claudeArgs(ctx, '/tmp/c/mcp.json', 'ghost-hands', 'sess'), ...codexArgs(ctx, null, 'hi'), ...codexArgs(ctx, 't', 'hi')].join('\n')
          for (const s of servers) expect(argv).not.toContain(s.env.API_KEY)
        }
      }),
    )
  })

  it('Codex is never given them, and Claude Code gets only the enabled ones, in its private config file', () => {
    fc.assert(
      fc.property(serversArb, (servers) => {
        expect(launchServers(servers, 'codex')).toEqual([])
        const ctx: TurnContext = { cwd: '/tmp', mcp: spec, ghostName: 'Wisp', pace: null, model: null, servers: launchServers(servers, 'claude') }
        expect(codexArgs(ctx, null, 'hi').join('\n')).not.toContain('klip-')
        const config = claudeMcpConfig(ctx).mcpServers
        expect(Object.keys(config).sort()).toEqual(['ghost-hands', ...servers.filter((s) => s.enabled).map((s) => `klip-${s.name}`)].sort())
      }),
    )
  })

  it('Claude Code asks the permission tool only while a server is on, and the model can’t call it', () => {
    const off: TurnContext = { cwd: '/tmp', mcp: spec, ghostName: 'Wisp', pace: null, model: null }
    const offArgs = claudeArgs(off, '/c', 'ghost-hands', null)
    expect(offArgs.join(' ')).toContain('--permission-mode dontAsk')
    expect(offArgs.join(' ')).not.toContain('permission-prompt-tool')
    expect(claudeMcpConfig(off).mcpServers['ghost-hands']!.env).not.toHaveProperty('KIROGO_PERMISSION_TOOL')
    const on: TurnContext = { ...off, servers: [{ name: 'klip-mail', command: '/bin/m', args: [], env: { K: 'v' } }] }
    const onArgs = claudeArgs(on, '/c', 'ghost-hands', null)
    expect(onArgs).toContain('--strict-mcp-config')
    expect(onArgs.slice(onArgs.indexOf('--permission-mode'), onArgs.indexOf('--permission-mode') + 4)).toEqual(['--permission-mode', 'manual', '--permission-prompt-tool', 'mcp__ghost-hands__klip_permission'])
    expect(onArgs).toContain('--disallowedTools=mcp__ghost-hands__klip_permission')
    // The user's servers are never pre-approved.
    expect(onArgs.find((a) => a.startsWith('--allowedTools='))).toBe('--allowedTools=mcp__ghost-hands')
    expect(claudeMcpConfig(on).mcpServers['ghost-hands']!.env.KIROGO_PERMISSION_TOOL).toBe('1')
  })
})
