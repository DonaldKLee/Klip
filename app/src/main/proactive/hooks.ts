/**
 * Connect Claude Code or Codex to proactive mode (docs/10-proactive-mode-lld.md, 4.2–4.3):
 * add hook entries that run Klip's signal script, so "Agent finished" can fire for the
 * user's own agent sessions.
 *
 * Files: Claude Code `~/.claude/settings.json` (its `hooks` key), Codex `~/.codex/hooks.json`
 * (same layout). Install refuses invalid JSON, never edits or reorders the user's own
 * entries, shows a diff, backs the file up, and writes atomically only after the user
 * confirms. Uninstall removes only entries that run Klip's script.
 *
 * Codex events are limited to the ones confirmed in a real hooks.json (spike SP-5): Stop and
 * PostToolUse. Claude Code's events are the documented ones (spike SP-4).
 */

import { randomUUID } from 'node:crypto'
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

export type HookAgent = 'claude' | 'codex'

/** Hook event → signal. */
export const HOOK_EVENTS: Record<HookAgent, Record<string, string>> = {
  claude: { UserPromptSubmit: 'working', Notification: 'waiting', Stop: 'stop', SessionStart: 'session_start', SessionEnd: 'session_end' },
  codex: { PostToolUse: 'working', Stop: 'stop' },
}

/** The script Klip installs. It never reads the agent's input and never blocks it. */
export const SIGNAL_SCRIPT = `#!/bin/sh
# Klip agent signal. Never blocks the agent CLI and never reads its input.
cat >/dev/null 2>&1
# Klip's own helpers: Klip already knows their state.
[ -n "$KIROGO_HELPER" ] && exit 0
case "$1" in claude|codex) ;; *) exit 0 ;; esac
case "$2" in working|waiting|stop|session_start|session_end) ;; *) exit 0 ;; esac
dir="$HOME/Library/Application Support/KiroGo/signals"
[ -d "$dir" ] || exit 0
tmp=$(mktemp "$dir/.sig.XXXXXX") 2>/dev/null || exit 0
printf '{"v":1,"agent":"%s","event":"%s","pid":%d,"at":%d}\\n' "$1" "$2" "$PPID" "$(date +%s)" > "$tmp"
mv "$tmp" "$tmp.json" 2>/dev/null
exit 0
`

type Json = Record<string, unknown>
type Group = { matcher?: string; hooks?: Array<{ type?: string; command?: string; timeout?: number }> }

function shellQuote(s: string): string {
  return `'${s.replace(/'/g, `'\\''`)}'`
}

export function commandFor(script: string, agent: HookAgent, signal: string): string {
  return `${shellQuote(script)} ${agent} ${signal}`
}

function ours(group: Group, script: string): boolean {
  return Array.isArray(group.hooks) && group.hooks.some((h) => typeof h.command === 'string' && h.command.startsWith(shellQuote(script)))
}

/** The settings with Klip's entries added after the user's own. Pure. Throws on a shape it won't touch. */
export function addHooks(settings: Json, agent: HookAgent, script: string): Json {
  const hooks = settings.hooks === undefined ? {} : settings.hooks
  if (!hooks || typeof hooks !== 'object' || Array.isArray(hooks)) throw new Error('Its "hooks" setting isn’t an object, so Klip won’t change it.')
  const next: Json = { ...(hooks as Json) }
  for (const [event, signal] of Object.entries(HOOK_EVENTS[agent])) {
    const list = next[event] === undefined ? [] : next[event]
    if (!Array.isArray(list)) throw new Error(`Its "${event}" hooks aren’t a list, so Klip won’t change them.`)
    const kept = (list as Group[]).filter((g) => !ours(g, script))
    next[event] = [...kept, { hooks: [{ type: 'command', command: commandFor(script, agent, signal), timeout: 5 }] }]
  }
  return { ...settings, hooks: next }
}

/** The settings without any entry that runs Klip's script. Pure. */
export function removeHooks(settings: Json, script: string): Json {
  const hooks = settings.hooks
  if (!hooks || typeof hooks !== 'object' || Array.isArray(hooks)) return settings
  const next: Json = {}
  for (const [event, list] of Object.entries(hooks as Json)) {
    if (!Array.isArray(list)) {
      next[event] = list
      continue
    }
    const kept = (list as Group[]).filter((g) => !ours(g, script))
    if (kept.length) next[event] = kept
  }
  const out: Json = { ...settings }
  if (Object.keys(next).length) out.hooks = next
  else delete out.hooks
  return out
}

export function hasHooks(settings: Json, script: string): boolean {
  const hooks = settings.hooks
  if (!hooks || typeof hooks !== 'object') return false
  return Object.values(hooks as Json).some((list) => Array.isArray(list) && (list as Group[]).some((g) => ours(g, script)))
}

/** The lines that change, prefixed + or −, for the confirm dialog. */
export function diffLines(before: string, after: string): string {
  const a = before.split('\n')
  const b = after.split('\n')
  const inA = new Set(a)
  const inB = new Set(b)
  return [...a.filter((l) => !inB.has(l)).map((l) => `− ${l}`), ...b.filter((l) => !inA.has(l)).map((l) => `+ ${l}`)].join('\n')
}

export type HookStatus = 'absent' | 'installed' | 'unknown'

/** Reads and writes the real files. */
export class AgentHooks {
  private pending = new Map<string, { agent: HookAgent; path: string; before: string; after: string }>()

  constructor(
    private home: string,
    /** Where the script goes: <userData>/bin/kirogo-signal. */
    private script: string,
  ) {}

  path(agent: HookAgent): string {
    return agent === 'claude' ? join(this.home, '.claude', 'settings.json') : join(this.home, '.codex', 'hooks.json')
  }

  status(agent: HookAgent): HookStatus {
    try {
      const p = this.path(agent)
      if (!existsSync(p)) return 'absent'
      return hasHooks(JSON.parse(readFileSync(p, 'utf8')) as Json, this.script) ? 'installed' : 'absent'
    } catch {
      return 'unknown'
    }
  }

  /**
   * Hooks are installed but Klip's own script is missing or from an older Klip: write it again, so
   * every hook keeps working (agent-signal-reliability). Only Klip's file is written; the user's
   * settings.json and hooks.json are not touched. Returns whether it wrote.
   */
  repairScript(): boolean {
    if (this.status('claude') !== 'installed' && this.status('codex') !== 'installed') return false
    try {
      if (existsSync(this.script) && readFileSync(this.script, 'utf8') === SIGNAL_SCRIPT) return false
      mkdirSync(dirname(this.script), { recursive: true, mode: 0o700 })
      writeFileSync(this.script, SIGNAL_SCRIPT, { mode: 0o700 })
      chmodSync(this.script, 0o700)
      return true
    } catch {
      return false
    }
  }

  /** Step 1: work out the change and show it. Nothing is written yet. */
  prepare(agent: HookAgent): { diff: string; confirmId: string } | { error: string } {
    const path = this.path(agent)
    const before = existsSync(path) ? readFileSync(path, 'utf8') : ''
    let settings: Json
    try {
      settings = before.trim() ? (JSON.parse(before) as Json) : {}
      if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw new Error()
    } catch {
      return { error: `${path} isn’t valid JSON, so Klip won’t touch it. Fix it, then try again.` }
    }
    let after: string
    try {
      after = `${JSON.stringify(addHooks(settings, agent, this.script), null, 2)}\n`
    } catch (err) {
      return { error: err instanceof Error ? err.message : String(err) }
    }
    const confirmId = randomUUID()
    this.pending.set(confirmId, { agent, path, before, after })
    return { diff: diffLines(before, after), confirmId }
  }

  /** Step 2: the user confirmed. Install the script, back the file up, write atomically. */
  confirm(confirmId: unknown): { ok: true } | { ok: false; error: string } {
    const p = typeof confirmId === 'string' ? this.pending.get(confirmId) : undefined
    if (!p) return { ok: false, error: 'That change expired. Try again.' }
    this.pending.delete(confirmId as string)
    const now = existsSync(p.path) ? readFileSync(p.path, 'utf8') : ''
    if (now !== p.before) return { ok: false, error: 'The file changed since Klip read it. Try again.' }
    mkdirSync(dirname(this.script), { recursive: true, mode: 0o700 })
    writeFileSync(this.script, SIGNAL_SCRIPT, { mode: 0o700 })
    chmodSync(this.script, 0o700)
    this.write(p.path, p.after)
    return { ok: true }
  }

  remove(agent: HookAgent): void {
    const path = this.path(agent)
    if (!existsSync(path)) return
    const before = readFileSync(path, 'utf8')
    let settings: Json
    try {
      settings = JSON.parse(before) as Json
    } catch {
      return
    }
    if (!hasHooks(settings, this.script)) return
    this.write(path, `${JSON.stringify(removeHooks(settings, this.script), null, 2)}\n`)
  }

  private write(path: string, text: string): void {
    mkdirSync(dirname(path), { recursive: true })
    if (existsSync(path)) copyFileSync(path, `${path}.kirogo-backup-${Date.now()}`)
    const tmp = `${path}.kirogo-tmp-${process.pid}`
    writeFileSync(tmp, text, { mode: 0o600 })
    renameSync(tmp, path)
  }
}
