/**
 * Codex CLI backend: one `codex exec --json` process per turn, resumed by thread id.
 *
 * Runs with --ignore-user-config so that only ghost-hands is connected: tools from the
 * user's other MCP servers would bypass Klip's policy engine. Shell commands run in
 * Codex's read-only sandbox.
 */

import { execFile, spawn, type ChildProcess } from 'node:child_process'
import type { BackendInfo } from '@shared/ipc'
import { PACES } from '@shared/traits'
import { childEnv, which } from '../env'
import { applyStep, codexFriendlyError, parseCodexEvent, parseJsonLine } from './events'
import type { Backend, LocalTarget, TurnContext, TurnHandlers } from './types'
import { ephemeralArgs, ghostBrief, lead } from './types'

function toml(value: unknown): string {
  // JSON strings and arrays of strings are valid TOML.
  if (typeof value === 'string' || Array.isArray(value)) return JSON.stringify(value)
  if (value && typeof value === 'object') {
    return `{${Object.entries(value as Record<string, string>)
      .map(([k, v]) => `${k}=${JSON.stringify(v)}`)
      .join(',')}}`
  }
  return String(value)
}

/**
 * The settings that point Codex at a model on this Mac (D71), as `key=value` pairs for `-c`. A provider is
 * defined here, on the command line, because Klip already passes `--ignore-user-config`. Codex speaks the
 * Responses format, which Ollama serves under /v1. Pure.
 */
export function codexLocalConfig(local: LocalTarget): string[] {
  return [
    `model_provider="klip_local"`,
    `model_providers.klip_local.name="A model on this Mac"`,
    `model_providers.klip_local.base_url=${toml(`${local.baseUrl.replace(/\/+$/, '')}/v1`)}`,
    `model_providers.klip_local.wire_api="responses"`,
  ]
}

/** The arguments for one Codex turn. Pure, so a test can check that no secret is in them. */
export function codexArgs(ctx: TurnContext, threadId: string | null, text: string): string[] {
  const m = ctx.mcp
  const config = [
    `sandbox_mode="read-only"`,
    `approval_policy="never"`,
    `mcp_servers.${m.name}.command=${toml(m.command)}`,
    `mcp_servers.${m.name}.args=${toml(m.args)}`,
    `mcp_servers.${m.name}.env=${toml(m.env)}`,
    `mcp_servers.${m.name}.startup_timeout_sec=120`,
    // A tool call can wait up to 60 s for the user's approval.
    `mcp_servers.${m.name}.tool_timeout_sec=150`,
    // Klip's own policy engine decides; Codex should not ask a second time.
    `mcp_servers.${m.name}.default_tools_approval_mode="approve"`,
    // A skill may ask Codex to install the MCP servers it depends on: that would be a tool
    // outside Klip's policy engine (HLD D1), so it's always off.
    `features.skill_mcp_dependency_install=false`,
    // Skills off: Codex skips the user's skill folders.
    ...(ctx.skills ? [] : [`features.skip_host_skill_discovery=true`]),
    ...(ctx.local ? codexLocalConfig(ctx.local) : []),
    ...(ctx.pace ? [`model_reasoning_effort="${PACES.find((p) => p.id === ctx.pace)!.codexEffort}"`] : []),
  ].flatMap((c) => ['-c', c])
  const common = ['--json', '--skip-git-repo-check', '--ignore-user-config', ...(ctx.local ? ['-m', ctx.local.model] : ctx.model ? ['-m', ctx.model] : []), ...config]
  // `--image` takes several values, so `--` marks where the prompt starts.
  const images = (ctx.images ?? []).flatMap((p) => ['--image', p])
  return ctx.ephemeral
    ? ['exec', ...ephemeralArgs('codex')!, ...common, ...images, '--', lead(ctx, ghostBrief(ctx.ghostName) + text)]
    : threadId
      ? ['exec', 'resume', threadId, ...common, ...images, '--', lead(ctx, text)]
      : ['exec', ...common, ...images, '--', lead(ctx, ghostBrief(ctx.ghostName) + text)]
}

export class CodexBackend implements Backend {
  readonly id = 'codex' as const
  readonly name = 'Codex CLI'
  private threadId: string | null = null
  private child: ChildProcess | null = null
  private cancelled = false

  async detect(): Promise<BackendInfo> {
    const bin = which('codex')
    if (!bin) return { id: this.id, name: this.name, installed: false, problem: 'Codex CLI is not installed.' }
    const loggedIn = await new Promise<boolean>((resolve) => {
      execFile(bin, ['login', 'status'], { env: childEnv(), timeout: 15_000 }, (err) => resolve(!err))
    })
    return { id: this.id, name: this.name, installed: true, problem: loggedIn ? null : 'Run “codex login” in a terminal, then check again.' }
  }

  prompt(text: string, ctx: TurnContext, handlers: TurnHandlers): void {
    const bin = which('codex')
    if (!bin) {
      handlers.onEnd({ outcome: 'error', message: 'Codex CLI is not installed.' })
      return
    }
    const args = codexArgs(ctx, this.threadId, text)
    this.cancelled = false
    // KIROGO_HELPER tells Klip's own agent-signal hook to stay quiet: this run is a helper's.
    const child = spawn(bin, args, { cwd: ctx.cwd, env: childEnv({ KIROGO_HELPER: '1' }), stdio: ['ignore', 'pipe', 'pipe'] })
    this.child = child
    let buffer = ''
    let ended = false
    let lastError = ''
    let stderrTail = ''

    const end = (result: Parameters<TurnHandlers['onEnd']>[0]) => {
      if (ended) return
      ended = true
      this.child = null
      handlers.onEnd(result)
    }

    child.stdout!.setEncoding('utf8')
    child.stdout!.on('data', (chunk: string) => {
      buffer += chunk
      let nl: number
      while ((nl = buffer.indexOf('\n')) >= 0) {
        const ev = parseJsonLine(buffer.slice(0, nl))
        buffer = buffer.slice(nl + 1)
        if (!ev) continue
        const parsed = parseCodexEvent(ev, lastError)
        lastError = parsed.lastError
        if (parsed.thread) this.threadId = parsed.thread
        for (const step of parsed.steps) applyStep(step, handlers, { end })
      }
    })
    child.stderr!.setEncoding('utf8')
    child.stderr!.on('data', (chunk: string) => {
      stderrTail = (stderrTail + chunk).slice(-2000)
    })
    child.on('error', (err) => end({ outcome: 'error', message: err.message }))
    child.on('close', (code) => {
      if (this.cancelled) end({ outcome: 'cancelled' })
      else if (code === 0) end({ outcome: 'ok' })
      else end({ outcome: 'error', cause: 'crash', message: codexFriendlyError(lastError || stderrTail.trim().split('\n').at(-1) || `Codex exited with code ${code}.`) })
    })
  }

  cancel(): void {
    if (!this.child) return
    this.cancelled = true
    this.child.kill('SIGINT')
    const child = this.child
    setTimeout(() => {
      if (child.exitCode === null) child.kill('SIGKILL')
    }, 2000)
  }

  reset(): void {
    this.threadId = null
  }

  resumeRef(): string | null {
    return this.threadId
  }

  /** `codex exec resume <id>` picks the thread up, also after Klip restarts. */
  resumeFrom(ref: string): void {
    this.threadId = ref
  }

  dispose(): void {
    this.cancel()
  }
}
