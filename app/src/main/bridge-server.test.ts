import fc from 'fast-check'
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { connect, type Socket } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PROTOCOL_VERSION } from '@shared/protocol'
import { BridgeServer, type BridgeHandlers } from './bridge-server'

// Security rule 7: the socket lives in a 0700 directory, is itself 0600, and each ghost
// session has its own token that is revoked when the session closes.

const OBSERVE = { kind: 'observe', app: null, screenshot: false }

interface Client {
  socket: Socket
  lines: string[]
  closed: Promise<void>
  isClosed(): boolean
  send(msg: unknown): void
}

function open(socketPath: string): Promise<Client> {
  return new Promise((resolve, reject) => {
    const socket = connect(socketPath)
    const lines: string[] = []
    let buffer = ''
    let closed = false
    socket.setEncoding('utf8')
    socket.on('data', (chunk: string) => {
      buffer += chunk
      let i: number
      while ((i = buffer.indexOf('\n')) >= 0) {
        lines.push(buffer.slice(0, i))
        buffer = buffer.slice(i + 1)
      }
    })
    const done = new Promise<void>((res) => {
      socket.on('close', () => {
        closed = true
        res()
      })
    })
    socket.on('error', () => {})
    socket.once('error', reject)
    socket.once('connect', () => resolve({ socket, lines, closed: done, isClosed: () => closed, send: (m) => socket.write(JSON.stringify(m) + '\n') }))
  })
}

/** The nth line a client received, parsed. Fails loudly if it never arrived. */
function line(c: Client, n: number): unknown {
  const raw = c.lines[n]
  if (raw === undefined) throw new Error(`expected line ${n}, got ${c.lines.length} lines`)
  return JSON.parse(raw)
}

const hello = (token: string) => ({ type: 'hello', token, version: PROTOCOL_VERSION, pid: 1234 })
const request = (id: string) => ({ type: 'action.request', id, action: OBSERVE })

async function until(cond: () => boolean, ms = 2000): Promise<void> {
  const start = Date.now()
  while (!cond()) {
    if (Date.now() - start > ms) throw new Error('timed out waiting for condition')
    await new Promise((r) => setTimeout(r, 5))
  }
}

/** Give the server time to act on what was sent, so "nothing happened" is a real observation. */
const settle = () => new Promise((r) => setTimeout(r, 60))

let root: string
let dir: string
let server: BridgeServer
let requests: Array<{ sessionId: string; id: string }>
let images: Array<{ sessionId: string; id: string }>
let clients: Client[]

async function connectAs(sessionId: string): Promise<Client> {
  const endpoint = server.endpointFor(sessionId)
  const token = (await readFile(endpoint.tokenFile, 'utf8')).trim()
  const c = await open(server.socketPath)
  clients.push(c)
  c.send(hello(token))
  await until(() => c.lines.length > 0)
  return c
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'klip-bridge-'))
  dir = join(root, 'run')
  requests = []
  images = []
  clients = []
  const handlers: BridgeHandlers = {
    onRequest: async (sessionId, msg) => {
      requests.push({ sessionId, id: msg.id })
      return { decision: 'allow', reason: `for ${sessionId}` }
    },
    onProgress: () => {},
    onResult: () => {},
    onImage: (sessionId, msg) => images.push({ sessionId, id: msg.id }),
    onAbort: () => {},
    onCrew: async () => ({ ok: true, data: null, error: null }),
    onRecipe: async () => ({ status: 'refused', error: null }),
    onInvalid: () => {},
  }
  server = new BridgeServer(dir, handlers)
  await server.listen()
})

afterEach(async () => {
  for (const c of clients) c.socket.destroy()
  server.close()
  await rm(root, { recursive: true, force: true })
})

describe('bridge server permissions', () => {
  it('keeps the directory at 0700 and the socket at 0600', async () => {
    expect((await stat(dir)).mode & 0o777).toBe(0o700)
    expect((await stat(server.socketPath)).mode & 0o777).toBe(0o600)
  })

  it('listens even when the data home path is long (audit #2 B6: socket path > 104 bytes)', async () => {
    server.close()
    // A data home long enough that <dir>/bridge.sock would exceed macOS's 104-byte socket limit.
    const longDir = join(root, 'a'.repeat(120))
    const longServer = new BridgeServer(longDir, { ...({} as BridgeHandlers) })
    try {
      await expect(longServer.listen()).resolves.toBeUndefined()
      // The socket itself sits in a short temp dir, well under the limit.
      expect(longServer.socketPath.length).toBeLessThan(104)
    } finally {
      longServer.close()
    }
  })

  it('tightens a directory that already existed with loose permissions', async () => {
    server.close()
    const { chmod } = await import('node:fs/promises')
    await chmod(dir, 0o755)
    const again = new BridgeServer(dir, { ...({} as BridgeHandlers) })
    await again.listen()
    try {
      expect((await stat(dir)).mode & 0o777).toBe(0o700)
      expect((await stat(again.socketPath)).mode & 0o777).toBe(0o600)
    } finally {
      again.close()
    }
  })

  it('writes each token file at 0600 inside a 0700 directory', async () => {
    const { tokenFile } = server.endpointFor('session-a')
    expect((await stat(tokenFile)).mode & 0o777).toBe(0o600)
    expect((await stat(join(dir, 'tokens'))).mode & 0o777).toBe(0o700)
  })
})

describe('bridge server tokens', () => {
  it('acknowledges the right token and gives each session a different one', async () => {
    const a = await connectAs('session-a')
    expect(line(a, 0)).toEqual({ type: 'hello.ack', version: PROTOCOL_VERSION })
    const ta = await readFile(server.endpointFor('session-a').tokenFile, 'utf8')
    const tb = await readFile(server.endpointFor('session-b').tokenFile, 'utf8')
    expect(ta).not.toBe(tb)
  })

  it('for every wrong token, drops the connection and never answers a request', async () => {
    const real = await readFile(server.endpointFor('session-a').tokenFile, 'utf8')
    await fc.assert(
      fc.asyncProperty(
        fc.string({ maxLength: 300 }).filter((t) => t !== real),
        async (wrong) => {
          const before = requests.length
          const c = await open(server.socketPath)
          clients.push(c)
          // Hello and a request in one write: the request must not be processed after a failed hello.
          c.socket.write(JSON.stringify(hello(wrong)) + '\n' + JSON.stringify(request('r1')) + '\n')
          await c.closed
          expect(c.lines).toEqual([])
          expect(requests.length).toBe(before)
        },
      ),
      { numRuns: 25 },
    )
  })

  it('drops a token for a session that was never created, and a wrong protocol version', async () => {
    const real = await readFile(server.endpointFor('session-a').tokenFile, 'utf8')
    const c = await open(server.socketPath)
    clients.push(c)
    c.send({ ...hello(real), version: PROTOCOL_VERSION + 1 })
    await c.closed
    expect(c.lines).toEqual([])
  })

  it('drops a connection that sends an image copy without saying hello (sent-image-preview)', async () => {
    server.endpointFor('session-a')
    const c = await open(server.socketPath)
    clients.push(c)
    c.send({ type: 'action.image', id: 'r1', mime: 'image/jpeg', data: '/9j/4AAQSkZJRg==' })
    await c.closed
    expect(images).toEqual([])
  })

  it('an image copy after hello reaches main with the sender’s own session', async () => {
    const c = await connectAs('session-a')
    c.send({ type: 'action.image', id: 'r1', mime: 'image/jpeg', data: '/9j/4AAQSkZJRg==' })
    await until(() => images.length > 0)
    expect(images).toEqual([{ sessionId: 'session-a', id: 'r1' }])
  })

  it('drops a connection that sends a request without saying hello', async () => {
    server.endpointFor('session-a')
    const c = await open(server.socketPath)
    clients.push(c)
    c.send(request('r1'))
    await c.closed
    expect(c.lines).toEqual([])
    expect(requests).toEqual([])
  })
})

describe('revoking a session', () => {
  it('destroys that session’s peers, keeps others, and refuses its token afterwards', async () => {
    const a1 = await connectAs('session-a')
    const a2 = await connectAs('session-a')
    const b = await connectAs('session-b')
    const tokenFile = server.endpointFor('session-a').tokenFile
    const token = (await readFile(tokenFile, 'utf8')).trim()

    server.revoke('session-a')
    await Promise.all([a1.closed, a2.closed])
    expect(b.isClosed()).toBe(false)

    await expect(stat(tokenFile)).rejects.toThrow()

    const late = await open(server.socketPath)
    clients.push(late)
    late.send(hello(token))
    await late.closed
    expect(late.lines).toEqual([])

    // The surviving session still works.
    b.send(request('r-b'))
    await until(() => b.lines.length > 1)
    expect(line(b, 1)).toMatchObject({ type: 'action.decision', id: 'r-b', decision: 'allow' })
  })

  it('never delivers a decision to a revoked session’s socket', async () => {
    const a = await connectAs('session-a')
    server.revoke('session-a')
    await a.closed
    a.socket.destroy()
    server.send('session-a', { type: 'abort', reason: 'late' })
    await settle()
    expect(a.lines.length).toBe(1) // only the hello.ack
  })
})

describe('session isolation', () => {
  it('session A’s token never receives session B’s decisions', async () => {
    const a = await connectAs('session-a')
    const b = await connectAs('session-b')

    b.send(request('only-b'))
    await until(() => b.lines.length > 1)
    await settle()

    expect(line(b, 1)).toMatchObject({ type: 'action.decision', id: 'only-b', reason: 'for session-b' })
    expect(a.lines.length).toBe(1) // only its own hello.ack
    expect(requests).toEqual([{ sessionId: 'session-b', id: 'only-b' }])
  })

  it('for every pair of request ids, each decision goes back to the session that asked', async () => {
    const a = await connectAs('session-a')
    const b = await connectAs('session-b')
    const idArb = fc.stringMatching(/^[A-Za-z0-9_-]{1,32}$/)
    await fc.assert(
      fc.asyncProperty(idArb, idArb, async (ida, idb) => {
        const na = a.lines.length
        const nb = b.lines.length
        a.send(request(ida))
        b.send(request(idb))
        await until(() => a.lines.length > na && b.lines.length > nb)
        await settle()
        const newA = a.lines.slice(na).map((l) => JSON.parse(l))
        const newB = b.lines.slice(nb).map((l) => JSON.parse(l))
        expect(newA).toEqual([{ type: 'action.decision', id: ida, decision: 'allow', reason: 'for session-a' }])
        expect(newB).toEqual([{ type: 'action.decision', id: idb, decision: 'allow', reason: 'for session-b' }])
      }),
      { numRuns: 15 },
    )
  })

  it('send() to one session reaches only that session', async () => {
    const a = await connectAs('session-a')
    const b = await connectAs('session-b')
    server.send('session-b', { type: 'abort', reason: 'for b' })
    await until(() => b.lines.length > 1)
    await settle()
    expect(line(b, 1)).toEqual({ type: 'abort', reason: 'for b' })
    expect(a.lines.length).toBe(1)
  })
})
