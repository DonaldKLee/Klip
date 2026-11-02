/**
 * Claude Code backend: one `claude -p --output-format stream-json` process per turn,
 * resumed by session id.
 *
 * Only ghost-hands is connected (--strict-mcp-config): tools from the user's other MCP
 * servers would bypass KiroGo's policy engine. Built-in tools are limited to read-only
 * ones (--tools), and dontAsk mode denies anything not pre-approved instead of prompting,
 * so the model cannot reach the desktop or change files through a side door.
 */

import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { parseClaudeRateLimit } from '@shared/usage'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { BackendInfo } from '@shared/ipc'
import { PACES } from '@shared/traits'
import { childEnv, which } from '../env'
import type { Backend, TurnContext, TurnHandlers } from './types'
import { ephemeralArgs, ghostBrief } from './types'

const READ_ONLY_TOOLS = 'Read,Glob,Grep'

export class ClaudeBackend implements Backend {
  readonly id = 'claude' as const
  readonly name = 'Claude Code'
  private sessionId: string | null = null
  private child: ChildProcess | null = null
  private cancelled = false

  async detect(): Promise<BackendInfo> {
    const bin = which('claude')
    if (!bin) return { id: this.id, name: this.name, installed: false, problem: 'Claude Code is not installed. Install it from claude.com/claude-code.' }
    if (process.env.ANTHROPIC_API_KEY) return { id: this.id, name: this.name, installed: true, problem: null }
    const loggedIn = await new Promise<boolean>((resolve) => {
      execFile(bin, ['auth', 'status', '--json'], { env: childEnv(), timeout: 15_000 }, (err, stdout) => {
        if (err) return resolve(false)
        try {
          resolve(JSON.parse(stdout)?.loggedIn === true)
        } catch {
          resolve(true)
        }
      })
    })
    return { id: this.id, name: this.name, installed: true, problem: loggedIn ? null : 'Run “claude auth login” in a terminal, then check again.' }
  }

  prompt(text: string, ctx: TurnContext, handlers: TurnHandlers): void {
    const bin = which('claude')
    if (!bin) {
      handlers.onEnd({ outcome: 'error', message: 'Claude Code is not installed.' })
      return
    }
    // The MCP config holds the bridge token, so it goes in a private file, not argv,
    // which other local users can read with ps.
    const configDir = mkdtempSync(join(tmpdir(), 'kirogo-claude-'))
    const configPath = join(configDir, 'mcp.json')
    const m = ctx.mcp
    writeFileSync(configPath, JSON.stringify({ mcpServers: { [m.name]: { type: 'stdio', command: m.command, args: m.args, env: m.env } } }), { mode: 0o600 })
    const cleanup = () => rmSync(configDir, { recursive: true, force: true })

    const args = [
      '-p',
      '--output-format', 'stream-json',
      '--verbose',
      '--strict-mcp-config',
      `--mcp-config=${configPath}`,
      `--tools=${READ_ONLY_TOOLS}`,
      // KiroGo's own policy engine decides on every ghost-hands action.
      `--allowedTools=mcp__${m.name}`,
      '--permission-mode', 'dontAsk',
      // A model the user picked wins; otherwise the pace's alias, otherwise Claude's default.
      ...(ctx.model ? ['--model', ctx.model] : ctx.pace ? ['--model', PACES.find((p) => p.id === ctx.pace)!.claudeModel] : []),
      ...(ctx.ephemeral ? ephemeralArgs('claude')! : this.sessionId ? ['--resume', this.sessionId] : []),
    ]
    const env = {
      ...childEnv(),
      // Tells KiroGo's own agent-signal hook to stay quiet: this run is a helper's.
      KIROGO_HELPER: '1',
      // uv may need to build ghost-hands' environment on first start.
      MCP_TIMEOUT: '120000',
      // A tool call can wait up to 60 s for the user's approval.
      MCP_TOOL_TIMEOUT: '150000',
    }

    this.cancelled = false
    const child = spawn(bin, args, { cwd: ctx.cwd, env, stdio: ['pipe', 'pipe', 'pipe'] })
    this.child = child
    // The prompt goes on stdin: the variadic flags above would swallow a trailing argument.
    child.stdin!.end(this.sessionId && !ctx.ephemeral ? text : ghostBrief(ctx.ghostName) + text)
    let buffer = ''
    let ended = false
    let stderrTail = ''

    const end = (result: Parameters<TurnHandlers['onEnd']>[0]) => {
      if (ended) return
      ended = true
      this.child = null
      cleanup()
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
        if (typeof ev.session_id === 'string') this.sessionId = ev.session_id
        switch (ev.type) {
          case 'assistant': {
            const message = ev.message ?? {}
            const blocks: unknown[] = Array.isArray(message.content) ? message.content : []
            blocks.forEach((block, i) => {
              const b = block as Record<string, unknown>
              if (b.type === 'text' && typeof b.text === 'string' && b.text.trim()) {
                handlers.onAgentText(`${String(message.id ?? Math.random())}-${i}`, b.text.trim(), false)
              }
            })
            break
          }
          case 'rate_limit_event': {
            const limits = parseClaudeRateLimit(ev)
            if (limits) handlers.onLimits?.(limits)
            break
          }
          case 'result':
            handlers.onUsage(freshTokens(ev.usage))
            if (ev.is_error || (typeof ev.subtype === 'string' && ev.subtype !== 'success')) {
              end({ outcome: 'error', message: typeof ev.result === 'string' && ev.result ? ev.result : `Claude Code stopped (${String(ev.subtype ?? 'error')}).` })
            } else {
              end({ outcome: 'ok' })
            }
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
      else end({ outcome: 'error', message: stderrTail.trim().split('\n').at(-1) || `Claude Code exited with code ${code}.` })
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
    this.sessionId = null
  }

  resumeRef(): string | null {
    return this.sessionId
  }

  /** `claude -p --resume <id>` continues the session; it is stored per working folder. */
  resumeFrom(ref: string): void {
    this.sessionId = ref
  }

  dispose(): void {
    this.cancel()
  }
}

/** Uncached input plus output: cache reads are the same context paid for again, not new work. */
function freshTokens(usage: unknown): number {
  const u = (usage && typeof usage === 'object' ? usage : {}) as Record<string, unknown>
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0)
  return n(u.input_tokens) + n(u.cache_creation_input_tokens) + n(u.output_tokens)
}
