/**
 * Claude Code backend: one `claude -p --output-format stream-json --include-partial-messages`
 * process per turn, resumed by session id. Reply text streams in as it's written.
 *
 * Only ghost-hands is connected (--strict-mcp-config): tools from the user's other MCP
 * servers would bypass Klip's policy engine. Built-in tools are limited to read-only
 * ones (--tools), and dontAsk mode denies anything not pre-approved instead of prompting,
 * so the model cannot reach the desktop or change files through a side door.
 */

import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { BackendInfo } from '@shared/ipc'
import { PACES } from '@shared/traits'
import { childEnv, which } from '../env'
import { applyStep, parseClaudeEvent, parseJsonLine } from './events'
import type { Backend, TurnContext, TurnHandlers } from './types'
import { ephemeralArgs, ghostBrief, lead } from './types'

const READ_ONLY_TOOLS = 'Read,Glob,Grep'

/**
 * The arguments for one Claude Code turn, after the MCP config path. Pure, for tests.
 * With skills on, the Skill tool is added: it loads a skill's instructions and grants
 * nothing else, because the tool list (--tools) still has no shell and no file writes,
 * and a skill's own `allowed-tools` can only pre-approve tools that are in that list.
 */
export function claudeArgs(ctx: TurnContext, configPath: string, mcpName: string, sessionId: string | null): string[] {
  const tools = ctx.skills ? `${READ_ONLY_TOOLS},Skill` : READ_ONLY_TOOLS
  return [
    '-p',
    '--output-format', 'stream-json',
    '--verbose',
    // Text as the model writes it, not only once each message is done.
    '--include-partial-messages',
    '--strict-mcp-config',
    `--mcp-config=${configPath}`,
    `--tools=${tools}`,
    // Klip's own policy engine decides on every ghost-hands action.
    `--allowedTools=mcp__${mcpName}${ctx.skills ? ',Skill' : ''}`,
    '--permission-mode', 'dontAsk',
    ...(ctx.skills ? [] : ['--disable-slash-commands']),
    // A model the user picked wins; otherwise the pace's alias, otherwise Claude's default.
    ...(ctx.model ? ['--model', ctx.model] : ctx.pace ? ['--model', PACES.find((p) => p.id === ctx.pace)!.claudeModel] : []),
    ...(ctx.ephemeral ? ephemeralArgs('claude')! : sessionId ? ['--resume', sessionId] : []),
  ]
}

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

    const args = claudeArgs(ctx, configPath, m.name, this.sessionId)
    const env = {
      ...childEnv(),
      // Tells Klip's own agent-signal hook to stay quiet: this run is a helper's.
      KIROGO_HELPER: '1',
      // uv may need to build ghost-hands' environment on first start.
      MCP_TIMEOUT: '120000',
      // A tool call can wait up to 60 s for the user's approval.
      MCP_TOOL_TIMEOUT: '150000',
      // Skills synced from the Claude app: a print-mode run waits for the list before it answers.
      ...(ctx.skills ? { CLAUDE_CODE_SYNC_SKILLS: '1' } : {}),
    }

    this.cancelled = false
    const child = spawn(bin, args, { cwd: ctx.cwd, env, stdio: ['pipe', 'pipe', 'pipe'] })
    this.child = child
    // The prompt goes on stdin: the variadic flags above would swallow a trailing argument.
    child.stdin!.end(lead(ctx, this.sessionId && !ctx.ephemeral ? text : ghostBrief(ctx.ghostName) + text))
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
        const ev = parseJsonLine(buffer.slice(0, nl))
        buffer = buffer.slice(nl + 1)
        if (!ev) continue
        for (const step of parseClaudeEvent(ev)) applyStep(step, handlers, { session: (id) => (this.sessionId = id), end })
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
      else end({ outcome: 'error', cause: 'crash', message: stderrTail.trim().split('\n').at(-1) || `Claude Code exited with code ${code}.` })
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
