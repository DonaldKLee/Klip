import { mkdtempSync, readFileSync, rmSync, statSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { DEFAULT_POLICY } from '@shared/policy'
import { BridgeServer } from '../bridge-server'
import { buildServerSpec } from '../mcp-spec'
import { codexArgs } from './codex'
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
