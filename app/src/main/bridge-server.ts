/**
 * Server side of the bridge. A Unix socket in a 0700 directory, socket mode 0600, and a
 * per-launch random token. A connection must say hello with the token within 3 seconds or
 * it is dropped. Only authenticated connections can request decisions or receive aborts.
 */

import { randomBytes } from 'node:crypto'
import { chmodSync, mkdirSync, rmSync } from 'node:fs'
import { createServer, type Server, type Socket } from 'node:net'
import { join } from 'node:path'
import { MAX_LINE_BYTES, PROTOCOL_VERSION, parseLine, tokensEqual, type InboundMessage, type OutboundMessage } from '@shared/protocol'
import type { BridgeEndpoint } from './ghost-hands'

const HELLO_TIMEOUT_MS = 3000

export interface BridgeHandlers {
  onRequest(msg: Extract<InboundMessage, { type: 'action.request' }>, peerPid: number): Promise<{ decision: 'allow' | 'deny'; reason: string }>
  onProgress(msg: Extract<InboundMessage, { type: 'action.progress' }>): void
  onResult(msg: Extract<InboundMessage, { type: 'action.result' }>): void
  onAbort(reason: string): void
  onInvalid(error: string): void
}

interface Peer {
  socket: Socket
  pid: number
  authed: boolean
}

export class BridgeServer {
  readonly endpoint: BridgeEndpoint
  private server: Server | null = null
  private peers = new Set<Peer>()

  constructor(
    dir: string,
    private handlers: BridgeHandlers,
  ) {
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    chmodSync(dir, 0o700)
    this.endpoint = { socketPath: join(dir, 'bridge.sock'), token: randomBytes(32).toString('hex') }
  }

  listen(): Promise<void> {
    rmSync(this.endpoint.socketPath, { force: true })
    return new Promise((resolve, reject) => {
      const server = createServer((socket) => this.accept(socket))
      server.once('error', reject)
      server.listen(this.endpoint.socketPath, () => {
        chmodSync(this.endpoint.socketPath, 0o600)
        this.server = server
        resolve()
      })
    })
  }

  get connected(): number {
    return [...this.peers].filter((p) => p.authed).length
  }

  /** Send to every authenticated ghost-hands process. */
  broadcast(msg: OutboundMessage): void {
    for (const peer of this.peers) if (peer.authed) this.send(peer, msg)
  }

  close(): void {
    for (const peer of this.peers) peer.socket.destroy()
    this.peers.clear()
    this.server?.close()
    rmSync(this.endpoint.socketPath, { force: true })
  }

  private send(peer: Peer, msg: OutboundMessage): void {
    if (!peer.socket.destroyed) peer.socket.write(JSON.stringify(msg) + '\n')
  }

  private accept(socket: Socket): void {
    const peer: Peer = { socket, pid: 0, authed: false }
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
      if (!peer.authed) peer.socket.destroy()
      return
    }
    const msg = parsed.value

    if (!peer.authed) {
      if (msg.type !== 'hello' || !tokensEqual(msg.token, this.endpoint.token) || msg.version !== PROTOCOL_VERSION) {
        this.handlers.onInvalid('bridge handshake failed')
        peer.socket.destroy()
        return
      }
      clearTimeout(helloTimer)
      peer.authed = true
      peer.pid = msg.pid
      this.send(peer, { type: 'hello.ack', version: PROTOCOL_VERSION })
      return
    }

    switch (msg.type) {
      case 'hello':
        return
      case 'action.request':
        this.handlers
          .onRequest(msg, peer.pid)
          .then((d) => this.send(peer, { type: 'action.decision', id: msg.id, decision: d.decision, reason: d.reason }))
          // Fail closed: any error while deciding is a denial.
          .catch(() => this.send(peer, { type: 'action.decision', id: msg.id, decision: 'deny', reason: 'KiroGo could not evaluate this action.' }))
        return
      case 'action.progress':
        this.handlers.onProgress(msg)
        return
      case 'action.result':
        this.handlers.onResult(msg)
        return
      case 'abort':
        this.handlers.onAbort(msg.reason)
        return
    }
  }
}
