/**
 * Kiro CLI backend over the Agent Client Protocol (`kiro-cli acp`): JSON-RPC 2.0 over
 * stdio, one long-lived process and session per conversation.
 *
 * ghost-hands is passed in `session/new`, with the servers the user turned on in Settings →
 * Connections (D65) under Klip's own names, so the user's other MCP servers are not loaded for
 * Klip sessions. Permission requests for ghost-hands and read-only tools are granted (Klip's
 * policy engine gates every ghost-hands action); a call to one of the user's servers goes to
 * Klip's gate and is allowed once at most; anything else, such as shell commands or file
 * edits, is declined.
 *
 * Status: written against the ACP spec. Not yet verified against a live kiro-cli; see
 * spike S1 in docs/02-high-level-design.md.
 */

import { execFile, spawn, type ChildProcess } from 'node:child_process'
import type { BackendInfo } from '@shared/ipc'
import { childEnv, which } from '../env'
import type { Backend, TurnContext, TurnHandlers } from './types'
import { ghostBrief, lead } from './types'
import { kiroPermissionReply, kiroPick, kiroToolIdentity, parseJsonLine, parseKiroUpdate } from './events'
import { argsLength, fromLaunchName } from '@shared/mcp-connections'

type Json = Record<string, any>

/** Kiro CLI may not report token counts; then Klip estimates them from the text. */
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

/** The CLI process ended while a request was waiting for its answer. */
class CliExit extends Error {}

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
  /** The user's own servers this session was started with (launch names), and the turn's gate (D65). */
  private external = new Set<string>()
  private gate: TurnContext['gate'] = undefined
  /** Calls to the user's servers Kiro CLI announced, and the ones Klip allowed. */
  private externalCalls = new Map<string, string>()
  private allowedCalls = new Set<string>()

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
      .catch((err: Error) => end({ outcome: 'error', message: err.message, ...(err instanceof CliExit ? { cause: 'crash' as const } : {}) }))
  }

  private async run(text: string, ctx: TurnContext, turn: KiroTurn): Promise<string | undefined> {
    const servers = ctx.servers ?? []
    const mcpKey = JSON.stringify([ctx.mcp, servers])
    this.gate = ctx.gate
    let first = false
    if (!this.child || !this.sessionId || mcpKey !== this.sessionMcpKey) {
      await this.start()
      const mcpServers = [ctx.mcp, ...servers].map((m) => ({ name: m.name, command: m.command, args: m.args, env: Object.entries(m.env).map(([name, value]) => ({ name, value })) }))
      this.external = new Set(servers.map((s) => s.name))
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
    const result = await this.call('session/prompt', { sessionId: this.sessionId, prompt: [{ type: 'text', text: lead(ctx, brief + text) }] })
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
      for (const w of this.waiting.values()) w.reject(new CliExit(reason))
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
      const msg = parseJsonLine(this.buffer.slice(0, nl))
      this.buffer = this.buffer.slice(nl + 1)
      if (!msg) continue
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
        this.write({ id: msg.id, error: { code: -32601, message: 'Not supported by Klip' } })
      }
    }
  }

  private onUpdate(update: Json): void {
    const turn = this.turn
    if (!turn || this.loading) return
    this.watchExternal(update)
    for (const step of parseKiroUpdate(update, turn.segment, (id) => `kiro-${Date.now()}-${id}`)) {
      if (step.type === 'text') {
        turn.handlers.onAgentText(step.id, step.text, step.append)
        turn.chars += step.text.length
      } else if (step.type === 'segment') turn.segment = step.id
    }
  }
  private onPermission(id: number | string, params: Json): void {
    const identity = kiroToolIdentity(params)
    if (identity && identity.server !== 'ghost-hands') {
      void this.onExternalPermission(id, params, identity)
      return
    }
    const { result, notice } = kiroPermissionReply(params, this.external.size > 0)
    if (notice) this.turn?.handlers.onNotice(notice)
    this.write({ id, result })
  }

  /**
   * A call to one of the user's own servers goes to Klip's gate, which may show a card. Only a
   * server Klip started in this session counts: another name (the CLI's own config) is refused.
   */
  private async onExternalPermission(id: number | string, params: Json, identity: { server: string; tool: string }): Promise<void> {
    const server = this.external.has(identity.server) ? fromLaunchName(identity.server) : null
    const gate = this.gate
    let allow = false
    if (server && gate && this.turn) {
      const args = params.toolCall?.rawInput ?? {}
      try {
        allow = (await gate({ server, tool: identity.tool, args, argChars: argsLength(args) })).allow === true
      } catch {
        allow = false
      }
    } else {
      this.turn?.handlers.onNotice(`The agent asked to use “${identity.tool}” from ${identity.server}, which isn’t a server you turned on in Connections, so Klip said no.`)
    }
    const callId = params.toolCall?.toolCallId
    if (allow && typeof callId === 'string') this.allowedCalls.add(callId)
    this.write({ id, result: kiroPick(params, allow) })
  }

  /**
   * A safety net: if Kiro CLI runs a call to one of the user's servers that Klip never allowed
   * (for example because the user's Kiro agent pre-trusts that tool), Klip stops the turn and says so.
   */
  private watchExternal(update: Json): void {
    const callId = typeof update.toolCallId === 'string' ? update.toolCallId : null
    if (!callId || this.external.size === 0) return
    if (update.sessionUpdate === 'tool_call') {
      const server = update._meta?.kiro?.mcpServerName
      if (typeof server === 'string' && server !== 'ghost-hands') this.externalCalls.set(callId, server)
      return
    }
    if (update.sessionUpdate !== 'tool_call_update' || !this.externalCalls.has(callId)) return
    if (update.status === 'completed' && !this.allowedCalls.has(callId)) {
      const server = this.externalCalls.get(callId)!
      this.externalCalls.delete(callId)
      this.turn?.handlers.onNotice(`Kiro CLI ran a tool from ${fromLaunchName(server) ?? server} without asking Klip, so Klip stopped. Check that your Kiro agent doesn’t pre-approve that server’s tools.`)
      this.cancel()
    } else if (update.status === 'completed' || update.status === 'failed') {
      this.externalCalls.delete(callId)
      this.allowedCalls.delete(callId)
    }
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
