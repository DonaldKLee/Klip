/**
 * Runs routine steps that reach outside KiroGo (docs/10-proactive-mode-lld.md, section
 * 8.3), only after `evaluateStep` allowed them. No shell: fixed binaries and argv only.
 * `say`, `mood` and `timer` stay inside ProactiveService; `task` and `glance` go to an
 * off-the-record chat.
 */

import { execFile } from 'node:child_process'
import { realpathSync } from 'node:fs'
import { stepFilePath } from '@shared/policy'
import type { ChoiceStep } from '@shared/recipes'

/** The side effects StepRunner needs, so tests replace them. */
export interface StepEffects {
  openExternal(url: string): Promise<void>
  openPath(path: string): Promise<string>
  execFile(file: string, args: readonly string[], timeoutMs: number): Promise<string>
  realpath(path: string): string
  homeDir: string
  now(): number
}

const SHORTCUTS_TTL_MS = 10 * 60_000

export class StepRunner {
  private shortcuts: { names: string[]; at: number } | null = null

  constructor(private fx: StepEffects) {}

  /** Shortcut names on this Mac, from `shortcuts list`, cached for 10 minutes. */
  knownShortcuts(): string[] {
    const c = this.shortcuts
    if (!c || this.fx.now() - c.at > SHORTCUTS_TTL_MS) void this.refreshShortcuts()
    return c?.names ?? []
  }

  async refreshShortcuts(): Promise<string[]> {
    try {
      const out = await this.fx.execFile('/usr/bin/shortcuts', ['list'], 10_000)
      const names = out
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.length > 0 && l.length <= 128)
        .slice(0, 500)
      this.shortcuts = { names, at: this.fx.now() }
      return names
    } catch {
      this.shortcuts = { names: [], at: this.fx.now() }
      return []
    }
  }

  /** What happened, in a few words for the Tasks list ("opened docs.google.com"), or throws. */
  async run(step: Extract<ChoiceStep, { do: 'open' | 'shortcut' }>, eventLink: string | null = null): Promise<string> {
    if (step.do === 'shortcut') {
      await this.fx.execFile('/usr/bin/shortcuts', ['run', step.name], 30_000)
      return `ran the Shortcut “${step.name}”`
    }
    const t = step.target
    if (t.kind === 'eventLink') {
      if (!eventLink?.startsWith('https://')) throw new Error('There’s no meeting link to open.')
      await this.fx.openExternal(new URL(eventLink).toString())
      return 'opened the meeting link'
    }
    if (t.kind === 'url') {
      const u = new URL(t.url)
      // evaluateStep checked this; check again right before acting.
      if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('Only web pages can be opened.')
      await this.fx.openExternal(u.toString())
      return `opened ${u.hostname}`
    }
    if (t.kind === 'file') {
      const path = stepFilePath(t.path, this.fx.homeDir)
      if (!path) throw new Error('That file is outside your home folder.')
      // Follow symlinks, then check again: a link must not lead out of home or into ~/Library.
      const real = stepFilePath(this.fx.realpath(path), this.fx.homeDir)
      if (!real) throw new Error('That file links outside your home folder.')
      const err = await this.fx.openPath(real)
      if (err) throw new Error(err)
      return `opened ${real.split('/').at(-1)}`
    }
    await this.fx.execFile('/usr/bin/open', ['-b', t.bundleId], 10_000)
    return `opened ${t.bundleId}`
  }
}

/** The real effects, for the app. `shell` comes from Electron, passed in so this file stays testable. */
export function realEffects(shell: { openExternal(url: string): Promise<void>; openPath(path: string): Promise<string> }, homeDir: string): StepEffects {
  return {
    openExternal: (url) => shell.openExternal(url),
    openPath: (path) => shell.openPath(path),
    execFile: (file, args, timeoutMs) =>
      new Promise((resolve, reject) => {
        execFile(file, [...args], { timeout: timeoutMs, env: { PATH: '/usr/bin:/bin' } }, (err, stdout) => (err ? reject(err) : resolve(String(stdout))))
      }),
    realpath: (path) => realpathSync(path),
    homeDir,
    now: () => Date.now(),
  }
}
