/**
 * Apps launched from Finder get a minimal PATH, so agent CLIs and uv installed by
 * Homebrew, npm or the official installers are not found. Build a PATH that covers the
 * usual install locations, and resolve executables against it.
 */

import { execFileSync } from 'node:child_process'
import { accessSync, constants, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'

const home = homedir()

/** Newest Node from a per-version manager (nvm, n), so a CLI installed under it is on PATH. Best-effort. */
function versionedNodeBins(): string[] {
  const roots = [join(home, '.nvm/versions/node'), '/usr/local/n/versions/node']
  const bins: string[] = []
  for (const root of roots) {
    try {
      const versions = readdirSync(root).sort().reverse() // newest first by name; good enough for vX.Y.Z
      for (const v of versions) bins.push(join(root, v, 'bin'))
    } catch {
      // no such manager on this Mac
    }
  }
  return bins
}

const EXTRA_DIRS = [
  '/opt/homebrew/bin',
  '/usr/local/bin',
  join(home, '.local/bin'),
  join(home, '.cargo/bin'),
  join(home, '.kiro/bin'),
  join(home, '.bun/bin'),
  join(home, '.npm-global/bin'),
  // Per-version Node managers a Finder-launched app otherwise misses (audit 7.4).
  join(home, '.volta/bin'),
  join(home, 'Library/pnpm'),
  join(home, '.asdf/shims'),
  join(home, '.local/share/mise/shims'),
  '/usr/bin',
  '/bin',
]

/**
 * The login shell's PATH, read once. A Finder-launched app inherits a minimal PATH, so a CLI
 * installed through nvm/volta/mise/fnm (very common for `npm i -g`) is invisible even though it
 * works in Terminal. Reading `$SHELL -ilc 'printf %s "$PATH"'` picks up whatever the user's shell
 * rc sets up. Cached, bounded to 3 s, and failure-tolerant: an empty result just means we fall back
 * to the static list. Not run in tests (no login shell), so it is lazy and memoized.
 */
let loginPathCache: string[] | null = null
function loginShellPath(): string[] {
  if (loginPathCache !== null) return loginPathCache
  loginPathCache = []
  const shell = process.env.SHELL
  if (!shell || process.env.NODE_ENV === 'test' || process.env.VITEST) return loginPathCache
  try {
    const out = execFileSync(shell, ['-ilc', 'printf %s "$PATH"'], { timeout: 3000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    loginPathCache = out.split(delimiter).map((p) => p.trim()).filter(Boolean)
  } catch {
    // Login shell unavailable or slow: keep the static list only.
  }
  return loginPathCache
}

export function searchPath(): string {
  const current = (process.env.PATH ?? '').split(delimiter).filter(Boolean)
  return [...new Set([...current, ...loginShellPath(), ...EXTRA_DIRS, ...versionedNodeBins()])].join(delimiter)
}

export function which(command: string): string | null {
  for (const dir of searchPath().split(delimiter)) {
    const candidate = join(dir, command)
    try {
      accessSync(candidate, constants.X_OK)
      return candidate
    } catch {
      // keep looking
    }
  }
  return null
}

/** Environment for child processes: the user's env with a usable PATH. */
export function childEnv(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, PATH: searchPath(), ...extra }
  // Electron sets this for its own children; agent CLIs must not inherit it.
  delete env.ELECTRON_RUN_AS_NODE
  return env
}
