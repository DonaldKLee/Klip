/**
 * Apps launched from Finder get a minimal PATH, so agent CLIs and uv installed by
 * Homebrew, npm or the official installers are not found. Build a PATH that covers the
 * usual install locations, and resolve executables against it.
 */

import { accessSync, constants } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'

const home = homedir()

const EXTRA_DIRS = [
  '/opt/homebrew/bin',
  '/usr/local/bin',
  join(home, '.local/bin'),
  join(home, '.cargo/bin'),
  join(home, '.kiro/bin'),
  join(home, '.bun/bin'),
  join(home, '.npm-global/bin'),
  '/usr/bin',
  '/bin',
]

export function searchPath(): string {
  const current = (process.env.PATH ?? '').split(delimiter).filter(Boolean)
  return [...new Set([...current, ...EXTRA_DIRS])].join(delimiter)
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
