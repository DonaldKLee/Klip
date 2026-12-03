/** The ghost-hands MCP server entry an agent CLI is given. Pure, so a test can read what it contains. */
import { join } from 'node:path'
import { DEFAULT_POLICY } from '@shared/policy'

export interface McpServerSpec {
  name: 'ghost-hands'
  command: string
  args: string[]
  env: Record<string, string>
}

export interface BridgeEndpoint {
  socketPath: string
  /** A private file holding this session's token. The token itself never goes in a command line. */
  tokenFile: string
}

export function buildServerSpec(uv: string, dir: string, bridge: BridgeEndpoint, selfPids: number[], path: string, extraEnv: Record<string, string> = {}): McpServerSpec {
  return {
    name: 'ghost-hands',
    command: uv,
    // --frozen: never rewrite uv.lock. In a signed bundle the lock is read-only, and a rewrite
    // attempt both fails and is a needless per-launch cost; setup already synced the environment (audit 6.2).
    args: ['run', '--frozen', '--quiet', '--directory', dir, 'python', '-m', 'ghost_hands'],
    env: {
      KIROGO_BRIDGE_SOCKET: bridge.socketPath,
      KIROGO_BRIDGE_TOKEN_FILE: bridge.tokenFile,
      KIROGO_APP_PIDS: selfPids.join(','),
      // The apps the policy blocks, so a watch can stop the moment one comes to the front. Not secret; the policy engine still decides.
      KIROGO_BLOCKED_APPS: DEFAULT_POLICY.blockedApps.join(','),
      // Some macOS setups hide the venv's editable-install .pth file, which Python
      // then skips. Pointing at the sources directly avoids that failure.
      PYTHONPATH: join(dir, 'src'),
      PATH: path,
      ...extraEnv,
    },
  }
}
