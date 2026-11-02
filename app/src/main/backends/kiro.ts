/**
 * Kiro CLI backend over the Agent Client Protocol (`kiro-cli acp`): JSON-RPC 2.0 over
 * stdio, one long-lived process and session per conversation.
 *
 * ghost-hands is passed in `session/new`, so the user's other MCP servers are not loaded
 * for KiroGo sessions. Permission requests for ghost-hands and read-only tools are
 * granted (KiroGo's policy engine gates every ghost-hands action); anything else, such as
 * shell commands or file edits, is declined.
 *
 * Status: written against the ACP spec. Not yet verified against a live kiro-cli; see
 * spike S1 in docs/02-high-level-design.md.
 */

import { execFile, spawn, type ChildProcess } from 'node:child_process'
import type { BackendInfo } from '@shared/ipc'
import { childEnv, which } from '../env'
import type { Backend, TurnContext, TurnHandlers } from './types'
import { ghostBrief, isGhostHandsTool } from './types'

type Json = Record<string, any>

const READ_ONLY_KINDS = new Set(['read', 'search', 'think', 'fetch'])
/** Kiro CLI may not report token counts; then KiroGo estimates them from the text. */
const CHARS_PER_TOKEN = 4

interface KiroTurn {
  handlers: TurnHandlers
  segment: string
  ended: boolean
  /** Characters sent and received, for the estimate. 0 until the prompt is sent. */
  chars: number
  /** Tokens Kiro CLI reported, if it did. */
  usage: number | null
}

function reportedTokens(usage: unknown): number | null {
  const u = (usage && typeof usage === 'object' ? usage : {}) as Record<string, unknown>
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0)
  const total = n(u.totalTokens) || n(u.inputTokens) - n(u.cachedReadTokens) + n(u.outputTokens)
  return total > 0 ? total : null
}

export class KiroBackend implements Backend {
  readonly id = 'kiro' as const
  readonly name = 'Kiro CLI'
  private child: ChildProcess | null = null
  private sessionId: string | null = null
  private sessionMcpKey = ''
  /** A saved session to reopen with `session/load` on the next prompt. */
  private loadRef: string | null = null
  /** The agent said it supports `session/load` (initialize: agentCapabilities.loadSession). */
  private canLoad = false
  /** While loading, Kiro CLI replays the old conversation as updates; they must not reach the chat. */
  private loading = false
  /** The model this session runs on, and the one it started with (to go back to "default"). */
  private sessionModel: string | null = null
  private sessionDefaultModel: string | null = null
  private nextId = 1
  private waiting = new Map<number, { resolve(v: Json): void; reject(e: Error): void }>()
  private turn: KiroTurn | null = null
  private buffer = ''

  async detect(): Promise<BackendInfo> {
    const bin = which('kiro-cli')
    if (!bin) return { id: this.id, name: this.name, installed: false, problem: 'Kiro CLI is not installed. Install it from kiro.dev/cli.' }
    // `kiro-cli acp` exits at once when signed out. A KIRO_API_KEY also counts as signed in.
    if (process.env.KIRO_API_KEY) return { id: this.id, name: this.name, installed: true, problem: null }
    const signedIn = await new Promise<boolean>((resolve) => {
      execFile(bin, ['whoami'], { env: childEnv(), timeout: 15_000 }, (err) => resolve(!err))
    })
    return { id: this.id, name: this.name, installed: true, problem: signedIn ? null : 'Run “kiro-cli login” in a terminal, then check again.' }
  }

  prompt(text: string, ctx: TurnContext, handlers: TurnHandlers): void {
    const turn: KiroTurn = { handlers, segment: `kiro-${Date.now()}`, ended: false, chars: 0, usage: null }
    this.turn = turn
    const end = (result: Parameters<TurnHandlers['onEnd']>[0]) => {
      if (turn.ended) return
      turn.ended = true
      if (this.turn === turn) this.turn = null
      if (turn.chars > 0) handlers.onUsage(turn.usage ?? Math.ceil(turn.chars / CHARS_PER_TOKEN))
      handlers.onEnd(result)
    }
    this.run(text, ctx, turn)
      .then((stop) => end({ outcome: stop === 'cancelled' ? 'cancelled' : stop === 'end_turn' || !stop ? 'ok' : 'error', message: stop === 'refusal' ? 'The agent declined this task.' : undefined }))
      .catch((err: Error) => end({ outcome: 'error', message: err.message }))
  }

  private async run(text: string, ctx: TurnContext, turn: KiroTurn): Promise<string | undefined> {
    const mcpKey = JSON.stringify(ctx.mcp)
    let first = false
    if (!this.child || !this.sessionId || mcpKey !== this.sessionMcpKey) {
      await this.start()
      const mcpServers = [{ name: ctx.mcp.name, command: ctx.mcp.command, args: ctx.mcp.args, env: Object.entries(ctx.mcp.env).map(([name, value]) => ({ name, value })) }]
      // Reopen this chat's saved session when there is one, with this launch's ghost-hands.
      const ref = this.sessionId ?? this.loadRef
      let loaded = false
      if (ref && this.canLoad) {
        this.loading = true
        try {
          await this.call('session/load', { sessionId: ref, cwd: ctx.cwd, mcpServers })
          this.sessionId = ref
          loaded = true
        } catch {
          turn.handlers.onNotice('Kiro CLI couldn’t reopen this chat’s earlier conversation, so it starts fresh from here.')
        } finally {
          this.loading = false
        }
      }
      if (!loaded) {
        const session = await this.call('session/new', { cwd: ctx.cwd, mcpServers })
        if (typeof session.sessionId !== 'string') throw new Error('Kiro CLI did not start a session.')
        this.sessionId = session.sessionId
        first = true
        const current = session.models?.currentModelId
        this.sessionDefaultModel = typeof current === 'string' ? current : null
        this.sessionModel = this.sessionDefaultModel
      } else {
        // A reloaded session may be on any model; set it explicitly below.
        this.sessionModel = null
      }
      this.loadRef = null
      this.sessionMcpKey = mcpKey
    }
    // ACP session/set_model switches the model for this session from the next prompt on.
    const wanted = ctx.model ?? this.sessionDefaultModel
    if (wanted && wanted !== this.sessionModel) {
      await this.call('session/set_model', { sessionId: this.sessionId, modelId: wanted })
      this.sessionModel = wanted
    }
    const brief = first ? ghostBrief(ctx.ghostName) : ''
    turn.chars += brief.length + text.length
    const result = await this.call('session/prompt', { sessionId: this.sessionId, prompt: [{ type: 'text', text: brief + text }] })
    turn.usage = reportedTokens(result.usage)
    return typeof result.stopReason === 'string' ? result.stopReason : undefined
  }

  private async start(): Promise<void> {
    if (this.child) return
    const bin = which('kiro-cli')
    if (!bin) throw new Error('Kiro CLI is not installed.')
    const child = spawn(bin, ['acp'], { env: childEnv(), stdio: ['pipe', 'pipe', 'pipe'] })
    this.child = child
    this.buffer = ''
    child.stdout!.setEncoding('utf8')
    child.stdout!.on('data', (chunk: string) => this.onData(chunk))
    let stderrTail = ''
    child.stderr!.setEncoding('utf8')
    child.stderr!.on('data', (chunk: string) => {
      stderrTail = (stderrTail + chunk).slice(-1000)
    })
    child.on('close', () => {
      this.child = null
      // Keep the id, so the next prompt reloads the same conversation in a new process.
      this.loadRef = this.sessionId ?? this.loadRef
      this.sessionId = null
      const reason = stderrTail.trim().split('\n').at(-1)?.replace(/^error:\s*/i, '') || 'Kiro CLI stopped.'
      for (const w of this.waiting.values()) w.reject(new Error(reason))
      this.waiting.clear()
    })
    child.on('error', () => {})
    const init = await this.call('initialize', {
      protocolVersion: 1,
      clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
      clientInfo: { name: 'kirogo', version: '0.1.0' },
    })
    this.canLoad = init.agentCapabilities?.loadSession === true
  }

  private write(msg: Json): void {
    this.child?.stdin?.write(JSON.stringify({ jsonrpc: '2.0', ...msg }) + '\n')
  }

  private call(method: string, params: Json): Promise<Json> {
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject })
      this.write({ id, method, params })
    })
  }

  private onData(chunk: string): void {
    this.buffer += chunk
    let nl: number
    while ((nl = this.buffer.indexOf('\n')) >= 0) {
      const line = this.buffer.slice(0, nl).trim()
      this.buffer = this.buffer.slice(nl + 1)
      if (!line) continue
      let msg: Json
      try {
        msg = JSON.parse(line)
      } catch {
        continue
      }
      if ('id' in msg && !('method' in msg)) {
        const w = this.waiting.get(msg.id)
        if (!w) continue
        this.waiting.delete(msg.id)
        if (msg.error) w.reject(new Error(String(msg.error.message ?? 'Kiro CLI error')))
        else w.resolve((msg.result ?? {}) as Json)
      } else if (msg.method === 'session/update') {
        this.onUpdate(msg.params?.update ?? {})
      } else if (msg.method === 'session/request_permission' && 'id' in msg) {
        this.onPermission(msg.id, msg.params ?? {})
      } else if ('id' in msg && msg.method) {
        // A request we don't support (we advertised no fs or terminal capability).
        this.write({ id: msg.id, error: { code: -32601, message: 'Not supported by KiroGo' } })
      }
    }
  }

  private onUpdate(update: Json): void {
    const turn = this.turn
    if (!turn || this.loading) return
    switch (update.sessionUpdate) {
      case 'agent_message_chunk': {
        const text = update.content?.type === 'text' ? String(update.content.text ?? '') : ''
        if (text) turn.handlers.onAgentText(turn.segment, text, true)
        turn.chars += text.length
        break
      }
      case 'tool_call':
        // Start a new chat bubble after each tool call, so replies read in order.
        turn.segment = `kiro-${Date.now()}-${update.toolCallId ?? ''}`
        break
    }
  }

  private onPermission(id: number, params: Json): void {
    const tool = params.toolCall ?? {}
    const options: Json[] = Array.isArray(params.options) ? params.options : []
    const allowed = isGhostHandsTool(JSON.stringify(tool)) || READ_ONLY_KINDS.has(String(tool.kind ?? ''))
    const pick = (kinds: string[]) => options.find((o) => kinds.includes(o.kind))
    const option = allowed ? pick(['allow_once', 'allow_always']) : pick(['reject_once', 'reject_always'])
    if (!allowed) this.turn?.handlers.onNotice(`The agent asked to use “${String(tool.title ?? 'a tool')}”. KiroGo only allows desktop and read-only tools, so it said no.`)
    this.write({ id, result: { outcome: option ? { outcome: 'selected', optionId: option.optionId } : { outcome: 'cancelled' } } })
  }

  cancel(): void {
    if (this.sessionId) this.write({ method: 'session/cancel', params: { sessionId: this.sessionId } })
  }

  reset(): void {
    this.sessionId = null
    this.loadRef = null
  }

  resumeRef(): string | null {
    return this.sessionId ?? this.loadRef
  }

  resumeFrom(ref: string): void {
    this.sessionId = null
    this.loadRef = ref
  }

  dispose(): void {
    this.child?.kill()
    this.child = null
  }
}
