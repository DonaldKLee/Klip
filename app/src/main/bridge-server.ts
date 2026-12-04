/**
 * Server side of the bridge. A Unix socket in a 0700 directory, socket mode 0600, and a
 * random token per ghost session, created when the session starts and revoked when it
 * closes. The token identifies which ghost a ghost-hands process works for, so one
 * ghost's process can never ask for, or receive, another ghost's decisions.
 * A connection must say hello with a valid token within 3 seconds or it is dropped.
 */

import { randomBytes } from 'node:crypto'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type Server, type Socket } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MAX_LINE_BYTES, PROTOCOL_VERSION, parseLine, tokensEqual, type InboundMessage, type OutboundMessage, type QuestionStatus, type RecipeStatus } from '@shared/protocol'
import type { BridgeEndpoint } from './ghost-hands'

const HELLO_TIMEOUT_MS = 3000

export interface BridgeHandlers {
  onRequest(sessionId: string, msg: Extract<InboundMessage, { type: 'action.request' }>): Promise<{ decision: 'allow' | 'deny'; reason: string; detail?: string }>
  onProgress(sessionId: string, msg: Extract<InboundMessage, { type: 'action.progress' }>): void
  onResult(sessionId: string, msg: Extract<InboundMessage, { type: 'action.result' }>): void
  /** A copy of the image an allowed look sent (sent-image-preview). Display only. */
  onImage?(sessionId: string, msg: Extract<InboundMessage, { type: 'action.image' }>): void
  onAbort(sessionId: string, reason: string): void
  onCrew(sessionId: string, msg: Extract<InboundMessage, { type: 'crew.request' }>): Promise<{ ok: boolean; data: unknown; error: string | null }>
  /** A routine proposed with propose_recipe; resolves when the user answers its card. */
  onRecipe(sessionId: string, msg: Extract<InboundMessage, { type: 'recipe.propose' }>): Promise<{ status: RecipeStatus; error: string | null }>
  /** The agent's plan, to show as a checklist. Display only. */
  onPlan?(sessionId: string, plan: Extract<InboundMessage, { type: 'plan.update' }>['plan']): void
  /** Marks to draw on the screen, or null to clear. Display only. */
  onDoodle?(sessionId: string, doodle: Extract<InboundMessage, { type: 'doodle.update' }>['doodle']): void
  /** Claude Code's permission prompt for one of the user's MCP servers (D65). Absent: always denied. */
  onMcpPermission?(sessionId: string, msg: Extract<InboundMessage, { type: 'mcp.permission' }>): Promise<{ allow: boolean; reason: string }>
  /** A follow-up question (D82); resolves when the user answers, the wait runs out, or the task stops. Absent: stopped. */
  onQuestion?(sessionId: string, msg: Extract<InboundMessage, { type: 'question.ask' }>): Promise<{ status: QuestionStatus; answer: string | null; choice: number | null }>
  onInvalid(error: string): void
}

interface Peer {
  socket: Socket
  sessionId: string | null
}

export class BridgeServer {
  readonly socketPath: string
  private readonly tokenDir: string
  private server: Server | null = null
  private peers = new Set<Peer>()
  private tokens = new Map<string, string>() // sessionId -> token

  constructor(
    dir: string,
    private handlers: BridgeHandlers,
  ) {
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    chmodSync(dir, 0o700)
    // macOS caps a Unix socket path at ~104 bytes. The data home can be long (a long username, or a
    // test's sandbox dir), so the socket goes in a short per-run temp directory, mode 0700, not in the
    // data home. Tokens stay in the data home (audit #2 B6).
    const sockDir = mkdtempSync(join(tmpdir(), 'klip-'))
    chmodSync(sockDir, 0o700)
    this.socketPath = join(sockDir, 'b.sock')
    // Tokens live in private files here, never in a command line. Whatever a crash left is gone.
    this.tokenDir = join(dir, 'tokens')
    rmSync(this.tokenDir, { recursive: true, force: true })
    mkdirSync(this.tokenDir, { recursive: true, mode: 0o700 })
    chmodSync(this.tokenDir, 0o700)
  }

  listen(): Promise<void> {
    rmSync(this.socketPath, { force: true })
    return new Promise((resolve, reject) => {
      const server = createServer((socket) => this.accept(socket))
      server.once('error', reject)
      server.listen(this.socketPath, () => {
        chmodSync(this.socketPath, 0o600)
        this.server = server
        resolve()
      })
    })
  }

  /** Session ids are ours (UUIDs), but a file name gets only safe characters regardless. */
  private tokenPath(sessionId: string): string {
    return join(this.tokenDir, sessionId.replace(/[^A-Za-z0-9_-]/g, '_'))
  }

  /** The socket and this session's token. The token is created once per session. */
  endpointFor(sessionId: string): BridgeEndpoint {
    let token = this.tokens.get(sessionId)
    const tokenFile = this.tokenPath(sessionId)
    if (!token) {
      token = randomBytes(32).toString('hex')
      this.tokens.set(sessionId, token)
      writeFileSync(tokenFile, token, { mode: 0o600 })
      chmodSync(tokenFile, 0o600)
    }
    return { socketPath: this.socketPath, tokenFile }
  }

  /** Forget a closed session: its token stops working and its connections drop. */
  revoke(sessionId: string): void {
    this.tokens.delete(sessionId)
    rmSync(this.tokenPath(sessionId), { force: true })
    for (const peer of this.peers) if (peer.sessionId === sessionId) peer.socket.destroy()
  }

  /** Send to every ghost-hands process of one session. */
  send(sessionId: string, msg: OutboundMessage): void {
    for (const peer of this.peers) if (peer.sessionId === sessionId) this.write(peer, msg)
  }

  close(): void {
    for (const peer of this.peers) peer.socket.destroy()
    this.peers.clear()
    this.server?.close()
    rmSync(this.socketPath, { force: true })
  }

  private write(peer: Peer, msg: OutboundMessage): void {
    if (!peer.socket.destroyed) peer.socket.write(JSON.stringify(msg) + '\n')
  }

  private sessionForToken(token: string): string | null {
    for (const [sessionId, t] of this.tokens) if (tokensEqual(token, t)) return sessionId
    return null
  }

  private accept(socket: Socket): void {
    const peer: Peer = { socket, sessionId: null }
    this.peers.add(peer)
    socket.setEncoding('utf8')
    const helloTimer = setTimeout(() => socket.destroy(), HELLO_TIMEOUT_MS)
    let buffer = ''

    socket.on('data', (chunk: string) => {
      buffer += chunk
      if (buffer.length > MAX_LINE_BYTES * 4) {
        socket.destroy()
        return
      }
      let newline: number
      while ((newline = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, newline)
        buffer = buffer.slice(newline + 1)
        if (line.trim()) this.handleLine(peer, line, helloTimer)
      }
    })
    socket.on('close', () => {
      clearTimeout(helloTimer)
      this.peers.delete(peer)
    })
    socket.on('error', () => socket.destroy())
  }

  private handleLine(peer: Peer, line: string, helloTimer: NodeJS.Timeout): void {
    const parsed = parseLine(line)
    if (!parsed.ok) {
      this.handlers.onInvalid(parsed.error)
      if (!peer.sessionId) peer.socket.destroy()
      return
    }
    const msg = parsed.value

    if (!peer.sessionId) {
      const sessionId = msg.type === 'hello' && msg.version === PROTOCOL_VERSION ? this.sessionForToken(msg.token) : null
      if (!sessionId) {
        this.handlers.onInvalid('bridge handshake failed')
        peer.socket.destroy()
        return
      }
      clearTimeout(helloTimer)
      peer.sessionId = sessionId
      this.write(peer, { type: 'hello.ack', version: PROTOCOL_VERSION })
      return
    }

    // A session closed after this peer connected: drop it.
    const sessionId = peer.sessionId
    if (!this.tokens.has(sessionId)) {
      peer.socket.destroy()
      return
    }

    switch (msg.type) {
      case 'hello':
        return
      case 'action.request':
        this.handlers
          .onRequest(sessionId, msg)
          .then((d) => this.write(peer, { type: 'action.decision', id: msg.id, decision: d.decision, reason: d.reason, ...(d.detail ? { detail: d.detail } : {}) }))
          // Fail closed: any error while deciding is a denial.
          .catch(() => this.write(peer, { type: 'action.decision', id: msg.id, decision: 'deny', reason: 'Klip could not evaluate this action.' }))
        return
      case 'action.progress':
        this.handlers.onProgress(sessionId, msg)
        return
      case 'action.result':
        this.handlers.onResult(sessionId, msg)
        return
      case 'action.image':
        this.handlers.onImage?.(sessionId, msg)
        return
      case 'abort':
        this.handlers.onAbort(sessionId, msg.reason)
        return
      case 'crew.request':
        this.handlers
          .onCrew(sessionId, msg)
          .then((r) => this.write(peer, { type: 'crew.response', id: msg.id, ...r }))
          .catch(() => this.write(peer, { type: 'crew.response', id: msg.id, ok: false, data: null, error: 'Klip could not handle this crew request.' }))
        return
      case 'recipe.propose':
        this.handlers
          .onRecipe(sessionId, msg)
          .then((r) => this.write(peer, { type: 'recipe.response', id: msg.id, ok: r.status === 'saved', ...r }))
          .catch(() => this.write(peer, { type: 'recipe.response', id: msg.id, ok: false, status: 'refused', error: 'Klip could not handle this routine.' }))
        return
      case 'plan.update':
        this.handlers.onPlan?.(sessionId, msg.plan)
        return
      case 'doodle.update':
        this.handlers.onDoodle?.(sessionId, msg.doodle)
        return
      case 'mcp.permission':
        ;(this.handlers.onMcpPermission?.(sessionId, msg) ?? Promise.resolve({ allow: false, reason: 'Klip has no MCP connections set up.' }))
          .then((r) => this.write(peer, { type: 'mcp.permission.decision', id: msg.id, allow: r.allow === true, reason: r.reason }))
          // Fail closed: any error while deciding is a denial.
          .catch(() => this.write(peer, { type: 'mcp.permission.decision', id: msg.id, allow: false, reason: 'Klip could not check this tool.' }))
        return
      case 'question.ask':
        ;(this.handlers.onQuestion?.(sessionId, msg) ?? Promise.resolve({ status: 'stopped' as const, answer: null, choice: null }))
          .then((r) => this.write(peer, { type: 'question.answer', id: msg.id, ...r }))
          .catch(() => this.write(peer, { type: 'question.answer', id: msg.id, status: 'stopped', answer: null, choice: null }))
        return
    }
  }
}
