/** Locating and launching the ghost-hands MCP server. */

import { execFile, spawn } from 'node:child_process'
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

/** The `uv` that ships inside the app (build/uv.json pins it), when this is the packaged app. */
function bundledUv(): string | null {
  if (!app.isPackaged) return null
  const p = join(process.resourcesPath ?? '', 'bin', 'uv')
  return existsSync(p) ? p : null
}

/**
 * Environment for running ghost-hands' Python with `uv run`. A packaged app keeps the
 * environment in Klip's data folder: building it inside the signed app would break the seal.
 */
export function pythonEnv(): Record<string, string> {
  return { PYTHONPATH: join(ghostHandsDir(), 'src'), ...(app.isPackaged ? { UV_PROJECT_ENVIRONMENT: join(app.getPath('userData'), 'ghost-hands-env') } : {}) }
}

export function locateUv(): { path: string } | { problem: string } {
  // The copy inside the app first, so a fresh Mac needs nothing installed; then one on the PATH.
  const uv = bundledUv() ?? which('uv')
  if (!uv) return { problem: 'Klip needs uv to run its desktop tools. Install it with “brew install uv”, then check again.' }
  if (!existsSync(join(ghostHandsDir(), 'pyproject.toml'))) return { problem: `ghost-hands was not found at ${ghostHandsDir()}.` }
  return { path: uv }
}

export function serverSpec(uv: string, bridge: BridgeEndpoint, selfPids: number[]): McpServerSpec {
  return buildServerSpec(uv, ghostHandsDir(), bridge, selfPids, childEnv().PATH ?? '', app.isPackaged ? { UV_PROJECT_ENVIRONMENT: pythonEnv().UV_PROJECT_ENVIRONMENT! } : {})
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
    execFile(uv, args, { env: childEnv(pythonEnv()), timeout: 180_000, maxBuffer: 1024 * 1024 }, (err, stdout, stderr) => {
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

/** The front window's visible text, for the "look first when the message is vague" prefetch. */
export interface ScreenText {
  app: string | null
  window: string | null
  focused: string | null
  text: string
}

/**
 * One read-only text snapshot of the frontmost window (screen-context-rule Layer 2). Runs
 * `--snapshot-text`, which reads the AX tree, redacts secure fields and refuses a blocked front app.
 * Returns null on any failure, a blocked app, or missing permission: the caller then just doesn't
 * prefetch. Bounded to 2 s so a slow read never delays the turn.
 */
export function snapshotText(uv: string, selfPids: number[]): Promise<ScreenText | null> {
  const dir = ghostHandsDir()
  const args = ['run', '--frozen', '--no-sync', '--quiet', '--directory', dir, 'python', '-m', 'ghost_hands', '--snapshot-text']
  return new Promise((resolvePromise) => {
    execFile(uv, args, { env: childEnv({ ...pythonEnv(), KIROGO_APP_PIDS: selfPids.join(',') }), timeout: 2000, maxBuffer: 1024 * 1024 }, (err, stdout) => {
      if (err) return resolvePromise(null)
      try {
        const o = JSON.parse(lastLine(stdout)) as Partial<ScreenText> & { blocked?: string; error?: string }
        if (o.blocked || o.error || typeof o.text !== 'string') return resolvePromise(null)
        resolvePromise({ app: o.app ?? null, window: o.window ?? null, focused: o.focused ?? null, text: o.text })
      } catch {
        resolvePromise(null)
      }
    })
  })
}

/**
 * Build ghost-hands' Python environment with `uv sync`, one line of its output at a time, so the
 * first launch can show progress. An environment that is up to date prints little and returns at once.
 * Resolves with the last lines of output on failure (the caller redacts them before anyone sees them).
 */
export function prepareEnvironment(uv: string, onLine: (line: string) => void, timeoutMs = 300_000): Promise<{ ok: true } | { ok: false; output: string }> {
  return new Promise((resolvePromise) => {
    const tail: string[] = []
    let rest = ''
    const take = (line: string) => {
      tail.push(line)
      if (tail.length > 40) tail.shift()
      onLine(line)
    }
    let child: ReturnType<typeof spawn>
    try {
      // --frozen: treat uv.lock as the truth and never rewrite it (read-only in a signed bundle).
      // --no-dev: ship only runtime deps, not the test group (pytest, hypothesis) every user would otherwise install (audit 6.2).
      child = spawn(uv, ['sync', '--frozen', '--no-dev', '--directory', ghostHandsDir()], { env: childEnv(pythonEnv()), stdio: ['ignore', 'ignore', 'pipe'] })
    } catch (err) {
      resolvePromise({ ok: false, output: err instanceof Error ? err.message : String(err) })
      return
    }
    const timer = setTimeout(() => child.kill('SIGTERM'), timeoutMs)
    child.stderr?.on('data', (chunk: Buffer) => {
      rest += chunk.toString('utf8')
      const lines = rest.split(/\r?\n/)
      rest = lines.pop() ?? ''
      for (const l of lines) if (l.trim()) take(l)
    })
    child.on('error', (err) => {
      clearTimeout(timer)
      resolvePromise({ ok: false, output: err.message })
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (rest.trim()) take(rest)
      resolvePromise(code === 0 ? { ok: true } : { ok: false, output: tail.join('\n') })
    })
  })
}

function lastLine(text: string): string {
  return text.trim().split('\n').at(-1)?.trim() ?? ''
}
