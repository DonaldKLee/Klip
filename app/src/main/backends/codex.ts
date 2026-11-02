/**
 * Codex CLI backend: one `codex exec --json` process per turn, resumed by thread id.
 *
 * Runs with --ignore-user-config so that only ghost-hands is connected: tools from the
 * user's other MCP servers would bypass KiroGo's policy engine. Shell commands run in
 * Codex's read-only sandbox.
 */

import { execFile, spawn, type ChildProcess } from 'node:child_process'
import type { BackendInfo } from '@shared/ipc'
import { PACES } from '@shared/traits'
import { childEnv, which } from '../env'
import type { Backend, TurnContext, TurnHandlers } from './types'
import { ephemeralArgs, ghostBrief } from './types'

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
      // KiroGo's own policy engine decides; Codex should not ask a second time.
      `mcp_servers.${m.name}.default_tools_approval_mode="approve"`,
      ...(ctx.pace ? [`model_reasoning_effort="${PACES.find((p) => p.id === ctx.pace)!.codexEffort}"`] : []),
    ].flatMap((c) => ['-c', c])
    const common = ['--json', '--skip-git-repo-check', '--ignore-user-config', ...(ctx.model ? ['-m', ctx.model] : []), ...config]
    // `--image` takes several values, so `--` marks where the prompt starts.
    const images = (ctx.images ?? []).flatMap((p) => ['--image', p])
    const args = ctx.ephemeral
      ? ['exec', ...ephemeralArgs('codex')!, ...common, ...images, '--', ghostBrief(ctx.ghostName) + text]
      : this.threadId
        ? ['exec', 'resume', this.threadId, ...common, ...images, '--', text]
        : ['exec', ...common, ...images, '--', ghostBrief(ctx.ghostName) + text]

    this.cancelled = false
    // KIROGO_HELPER tells KiroGo's own agent-signal hook to stay quiet: this run is a helper's.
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
        const line = buffer.slice(0, nl).trim()
        buffer = buffer.slice(nl + 1)
        if (!line) continue
        let ev: Record<string, any>
        try {
          ev = JSON.parse(line)
        } catch {
          continue
        }
        switch (ev.type) {
          case 'thread.started':
            if (typeof ev.thread_id === 'string') this.threadId = ev.thread_id
            break
          case 'item.completed': {
            const item = ev.item ?? {}
            if (item.type === 'agent_message' && typeof item.text === 'string' && item.text.trim()) {
              handlers.onAgentText(String(item.id ?? Math.random()), item.text.trim(), false)
            }
            break
          }
          case 'turn.completed': {
            const u = ev.usage ?? {}
            const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0)
            // Codex counts cached input inside input_tokens.
            handlers.onUsage(Math.max(0, n(u.input_tokens) - n(u.cached_input_tokens)) + n(u.output_tokens))
            end({ outcome: 'ok' })
            break
          }
          case 'turn.failed':
            end({ outcome: 'error', message: friendlyError(ev.error?.message ?? lastError) })
            break
          case 'error':
            if (typeof ev.message === 'string') lastError = ev.message
            break
        }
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
      else end({ outcome: 'error', message: friendlyError(lastError || stderrTail.trim().split('\n').at(-1) || `Codex exited with code ${code}.`) })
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

  /** `codex exec resume <id>` picks the thread up, also after KiroGo restarts. */
  resumeFrom(ref: string): void {
    this.threadId = ref
  }

  dispose(): void {
    this.cancel()
  }
}

function friendlyError(raw: string): string {
  try {
    const parsed = JSON.parse(raw)
    const message = parsed?.error?.message ?? parsed?.message
    if (typeof message === 'string') return message
  } catch {
    // not JSON
  }
  return raw || 'Codex stopped unexpectedly.'
}
