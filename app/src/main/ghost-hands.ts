/** Locating and launching the ghost-hands MCP server. */

import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { app } from 'electron'
import type { Permissions } from '@shared/ipc'
import { childEnv, which } from './env'
import { buildServerSpec, type BridgeEndpoint, type McpServerSpec } from './mcp-spec'

export type { BridgeEndpoint, McpServerSpec } from './mcp-spec'

export function ghostHandsDir(): string {
  // Packaged: Resources/ghost-hands. From source: the repo's ghost-hands folder.
  const packaged = join(process.resourcesPath ?? '', 'ghost-hands')
  if (app.isPackaged && existsSync(packaged)) return packaged
  return resolve(app.getAppPath(), '..', 'ghost-hands')
}

export function locateUv(): { path: string } | { problem: string } {
  const uv = which('uv')
  if (!uv) return { problem: 'Klip needs uv to run its desktop tools. Install it with “brew install uv”, then check again.' }
  if (!existsSync(join(ghostHandsDir(), 'pyproject.toml'))) return { problem: `ghost-hands was not found at ${ghostHandsDir()}.` }
  return { path: uv }
}

export function serverSpec(uv: string, bridge: BridgeEndpoint, selfPids: number[]): McpServerSpec {
  return buildServerSpec(uv, ghostHandsDir(), bridge, selfPids, childEnv().PATH ?? '')
}

export interface ProbeResult {
  permissions: Permissions
}

/** Ask ghost-hands for permission status. With prompt, macOS shows its dialog for that permission (true: both). */
export function probe(uv: string, prompt: keyof Permissions | boolean = false): Promise<ProbeResult> {
  const dir = ghostHandsDir()
  const args = ['run', '--quiet', '--directory', dir, 'python', '-m', 'ghost_hands', '--probe', ...(prompt === true ? ['--prompt'] : prompt ? [`--prompt=${prompt}`] : [])]
  return new Promise((resolvePromise, reject) => {
    // The first run creates the Python environment, which can take a minute.
    execFile(uv, args, { env: childEnv({ PYTHONPATH: join(dir, 'src') }), timeout: 180_000, maxBuffer: 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        reject(new Error(lastLine(stderr) || err.message))
        return
      }
      try {
        const parsed = JSON.parse(lastLine(stdout)) as { permissions?: Partial<Permissions> }
        resolvePromise({
          permissions: {
            accessibility: parsed.permissions?.accessibility === true,
            screenRecording: parsed.permissions?.screenRecording === true,
          },
        })
      } catch {
        reject(new Error('ghost-hands returned an unreadable status.'))
      }
    })
  })
}

function lastLine(text: string): string {
  return text.trim().split('\n').at(-1)?.trim() ?? ''
}
