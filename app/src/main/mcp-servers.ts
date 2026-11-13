/**
 * The user's own MCP servers (HLD D65), kept in Klip's store, never in an agent CLI's own
 * config file. Env values are sealed with macOS Keychain-backed encryption (Electron
 * safeStorage) and never go back to a renderer. Every change here comes from renderer IPC
 * checked in main: nothing on the bridge or in an agent CLI can add, turn on or approve a server.
 *
 * Importing reads the CLIs' files and never writes them. Listing a server's tools starts it
 * once, only when the user asks, and only to ask it for its tool list.
 */

import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import {
  MAX_SERVERS,
  MCP_AGENT_SUPPORT,
  importView,
  isServerRule,
  isToolName,
  isToolRule,
  mergeEnv,
  parseClaudeConfig,
  parseCodexConfig,
  parseKiroConfig,
  parseServerInput,
  parseStoredServers,
  parseToolList,
  toView,
  type Checked,
  type McpConnectionsView,
  type McpImportCandidate,
  type McpServerConfig,
  type McpTool,
} from '@shared/mcp-connections'
import { childEnv } from './env'

/** Seals and opens env values. null: this Mac can't do it right now. */
export interface Sealer {
  seal(plain: string): string | null
  open(sealed: string): string | null
}

/** What sits in Klip's settings store: everything but the env values, which are sealed. */
interface StoredServer extends Omit<McpServerConfig, 'env'> {
  envSealed: string | null
}

export interface McpStoreBackend {
  get<T>(key: string, fallback: T): T
  set(key: string, value: unknown): void
}

const KEY = 'mcpConnections'
const MAX_FILE_BYTES = 4 * 1024 * 1024

type Result = { ok: true } | { ok: false; error: string }

export class McpServers {
  private servers: McpServerConfig[] = []
  private imports = new Map<string, McpImportCandidate>()
  private listing: string | null = null

  constructor(
    private store: McpStoreBackend,
    private sealer: Sealer,
    private onChange: () => void,
    private home: string = homedir(),
  ) {
    this.load()
  }

  private load(): void {
    const raw = this.store.get<unknown>(KEY, [])
    if (!Array.isArray(raw)) return
    const opened = raw.map((r) => {
      if (!r || typeof r !== 'object') return null
      const { envSealed, ...rest } = r as StoredServer
      let env: unknown = {}
      if (typeof envSealed === 'string') {
        const text = this.sealer.open(envSealed)
        try {
          env = text === null ? null : JSON.parse(text)
        } catch {
          env = null
        }
      }
      // A server whose secrets can't be opened is kept, but off: it can't start without them.
      return env === null ? { ...rest, env: {}, enabled: false } : { ...rest, env }
    })
    this.servers = parseStoredServers(opened.filter(Boolean))
  }

  private save(): Result {
    const out: StoredServer[] = []
    for (const s of this.servers) {
      const { env, ...rest } = s
      let envSealed: string | null = null
      if (Object.keys(env).length > 0) {
        envSealed = this.sealer.seal(JSON.stringify(env))
        if (envSealed === null) return { ok: false, error: 'Klip can’t lock away secrets on this Mac right now, so it didn’t save.' }
      }
      out.push({ ...rest, envSealed })
    }
    this.store.set(KEY, out)
    this.onChange()
    return { ok: true }
  }

  /** The servers with their env values, for the gate and for launching. Main only. */
  all(): readonly McpServerConfig[] {
    return this.servers
  }

  view(): McpConnectionsView {
    const taken = new Set(this.servers.map((s) => s.name))
    return {
      servers: this.servers.map(toView),
      imports: [...this.imports].map(([id, c]) => importView(c, id, taken)),
      agents: { ...MCP_AGENT_SUPPORT },
      listing: this.listing,
    }
  }

  // ---- changes from the renderer (each checked here) ----------------------------------

  add(raw: unknown): Result {
    if (this.servers.length >= MAX_SERVERS) return { ok: false, error: `Up to ${MAX_SERVERS} servers.` }
    const input = parseServerInput(raw)
    if (!input.ok) return input
    if (this.servers.some((s) => s.name === input.value.name)) return { ok: false, error: 'You already have a server with this name.' }
    const env = mergeEnv({}, input.value.env)
    if (!env.ok) return env
    return this.commit([...this.servers, { id: randomUUID(), ...input.value, env: env.value, enabled: false, rule: 'ask', toolRules: {}, tools: null, source: 'manual' }])
  }

  /** Edit a server. A changed command, arguments or env turns it off and forgets its tool list. */
  update(id: unknown, raw: unknown): Result {
    const s = this.find(id)
    if (!s) return { ok: false, error: 'That server is gone.' }
    const input = parseServerInput(raw)
    if (!input.ok) return input
    if (this.servers.some((o) => o.id !== s.id && o.name === input.value.name)) return { ok: false, error: 'You already have a server with this name.' }
    const env = mergeEnv(s.env, input.value.env)
    if (!env.ok) return env
    const changed = s.command !== input.value.command || JSON.stringify(s.args) !== JSON.stringify(input.value.args) || JSON.stringify(s.env) !== JSON.stringify(env.value) || s.name !== input.value.name
    const next: McpServerConfig = changed ? { ...s, ...input.value, env: env.value, enabled: false, tools: null, toolRules: {} } : s
    return this.commit(this.servers.map((o) => (o.id === s.id ? next : o)))
  }

  remove(id: unknown): Result {
    const s = this.find(id)
    if (!s) return { ok: true }
    return this.commit(this.servers.filter((o) => o.id !== s.id))
  }

  setEnabled(id: unknown, on: unknown): Result {
    const s = this.find(id)
    if (!s || typeof on !== 'boolean') return { ok: false, error: 'That server is gone.' }
    return this.commit(this.servers.map((o) => (o.id === s.id ? { ...o, enabled: on } : o)))
  }

  setRule(id: unknown, rule: unknown): Result {
    const s = this.find(id)
    if (!s || !isServerRule(rule)) return { ok: false, error: 'That isn’t a rule.' }
    return this.commit(this.servers.map((o) => (o.id === s.id ? { ...o, rule } : o)))
  }

  /** One tool's own rule; null goes back to the server's rule. Only for a tool Klip listed. */
  setToolRule(id: unknown, tool: unknown, rule: unknown): Result {
    const s = this.find(id)
    if (!s || !isToolName(tool) || !s.tools?.some((t) => t.name === tool)) return { ok: false, error: 'List the tools first.' }
    if (rule !== null && !isToolRule(rule)) return { ok: false, error: 'That isn’t a rule.' }
    const toolRules = { ...s.toolRules }
    if (rule === null) delete toolRules[tool]
    else toolRules[tool] = rule
    return this.commit(this.servers.map((o) => (o.id === s.id ? { ...o, toolRules } : o)))
  }

  private commit(next: McpServerConfig[]): Result {
    const before = this.servers
    this.servers = next
    const r = this.save()
    if (!r.ok) this.servers = before
    return r
  }

  private find(id: unknown): McpServerConfig | undefined {
    return typeof id === 'string' ? this.servers.find((s) => s.id === id) : undefined
  }

  // ---- importing (read only) ------------------------------------------------------------

  /** Look in each agent CLI's own config for servers. Nothing is added until the user confirms one. */
  scanImports(): void {
    const h = this.home
    const files: Array<[string, string, (text: string, file: string) => McpImportCandidate[]]> = [
      [join(h, '.claude.json'), '~/.claude.json', parseClaudeConfig],
      [join(h, '.mcp.json'), '~/.mcp.json', parseClaudeConfig],
      [join(h, '.codex', 'config.toml'), '~/.codex/config.toml', parseCodexConfig],
      [join(h, '.kiro', 'settings', 'mcp.json'), '~/.kiro/settings/mcp.json', parseKiroConfig],
    ]
    this.imports.clear()
    const seen = new Set<string>()
    for (const [path, label, parse] of files) {
      const text = readSmall(path)
      if (text === null) continue
      for (const c of parse(text, label)) {
        // The same server in two files is offered once.
        const key = `${c.name}\0${c.command}\0${c.args.join('\0')}`
        if (seen.has(key)) continue
        seen.add(key)
        this.imports.set(randomUUID(), c)
      }
    }
    this.onChange()
  }

  /** Add one server the user confirmed from the import list. It starts off, like any other. */
  addImport(id: unknown): Result {
    const c = typeof id === 'string' ? this.imports.get(id) : undefined
    if (!c) return { ok: false, error: 'That one isn’t in the list anymore.' }
    if (c.skip) return { ok: false, error: c.skip }
    if (this.servers.length >= MAX_SERVERS) return { ok: false, error: `Up to ${MAX_SERVERS} servers.` }
    if (this.servers.some((s) => s.name === c.name)) return { ok: false, error: 'You already have a server with this name.' }
    const input = parseServerInput({ name: c.name, command: c.command, args: c.args, env: c.env })
    if (!input.ok) return input
    const r = this.commit([...this.servers, { id: randomUUID(), ...input.value, env: c.env, enabled: false, rule: 'ask', toolRules: {}, tools: null, source: c.from }])
    if (r.ok) {
      this.imports.delete(id as string)
      this.onChange()
    }
    return r
  }

  dismissImports(): void {
    this.imports.clear()
    this.onChange()
  }

  // ---- listing tools ---------------------------------------------------------------------

  /** Start the server once and ask for its tools. Only when the user asks; it runs for 20 s at most. */
  async listTools(id: unknown, cwd: string): Promise<Result> {
    const s = this.find(id)
    if (!s) return { ok: false, error: 'That server is gone.' }
    if (this.listing) return { ok: false, error: 'Klip is already listing a server’s tools.' }
    this.listing = s.id
    this.onChange()
    try {
      const tools = await listServerTools(s, cwd)
      if (!tools.ok) return tools
      const current = this.find(s.id)
      // The server changed while it was listed: that list is for the old one.
      if (!current || current.command !== s.command || JSON.stringify(current.args) !== JSON.stringify(s.args)) return { ok: false, error: 'The server changed while Klip listed it. Try again.' }
      const names = new Set(tools.value.map((t) => t.name))
      const toolRules = Object.fromEntries(Object.entries(current.toolRules).filter(([k]) => names.has(k)))
      return this.commit(this.servers.map((o) => (o.id === s.id ? { ...o, tools: tools.value, toolRules } : o)))
    } finally {
      this.listing = null
      this.onChange()
    }
  }
}

function readSmall(path: string): string | null {
  try {
    if (statSync(path).size > MAX_FILE_BYTES) return null
    return readFileSync(path, 'utf8')
  } catch {
    return null
  }
}

const LIST_TIMEOUT_MS = 20_000
const MAX_OUTPUT = 4 * 1024 * 1024

/** Speak just enough MCP over stdio to read `tools/list`, then stop the server. */
export function listServerTools(s: Pick<McpServerConfig, 'command' | 'args' | 'env'>, cwd: string, timeoutMs = LIST_TIMEOUT_MS): Promise<Checked<McpTool[]>> {
  return new Promise((resolve) => {
    let done = false
    let child: ReturnType<typeof spawn>
    try {
      child = spawn(s.command, s.args, { cwd, env: childEnv(s.env), stdio: ['pipe', 'pipe', 'ignore'] })
    } catch {
      resolve({ ok: false, error: 'Klip couldn’t start that command.' })
      return
    }
    const finish = (r: Checked<McpTool[]>) => {
      if (done) return
      done = true
      clearTimeout(timer)
      child.kill('SIGTERM')
      setTimeout(() => child.exitCode === null && child.kill('SIGKILL'), 2000).unref()
      resolve(r)
    }
    const timer = setTimeout(() => finish({ ok: false, error: 'The server didn’t answer within 20 seconds.' }), timeoutMs)
    const send = (msg: Record<string, unknown>) => child.stdin?.write(JSON.stringify({ jsonrpc: '2.0', ...msg }) + '\n')
    const tools: McpTool[] = []
    let buffer = ''
    let total = 0
    let page = 0
    child.on('error', () => finish({ ok: false, error: 'Klip couldn’t start that command.' }))
    child.on('close', () => finish({ ok: false, error: 'The server stopped before it listed its tools.' }))
    child.stdin?.on('error', () => {})
    child.stdout!.setEncoding('utf8')
    child.stdout!.on('data', (chunk: string) => {
      total += chunk.length
      if (total > MAX_OUTPUT) return finish({ ok: false, error: 'The server sent too much.' })
      buffer += chunk
      let nl: number
      while ((nl = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, nl)
        buffer = buffer.slice(nl + 1)
        let msg: Record<string, unknown>
        try {
          msg = JSON.parse(line) as Record<string, unknown>
        } catch {
          continue
        }
        if (msg.id === 1) {
          if (msg.error) return finish({ ok: false, error: 'The server refused to start.' })
          send({ method: 'notifications/initialized' })
          send({ id: 2, method: 'tools/list', params: {} })
        } else if (typeof msg.id === 'number' && msg.id >= 2) {
          const list = parseToolList(msg.result)
          if (!list) return finish({ ok: false, error: 'The server didn’t list its tools.' })
          tools.push(...list.filter((t) => !tools.some((o) => o.name === t.name)))
          const cursor = (msg.result as Record<string, unknown> | undefined)?.nextCursor
          if (typeof cursor === 'string' && cursor && ++page < 5 && tools.length < 200) send({ id: 2 + page, method: 'tools/list', params: { cursor } })
          else return finish({ ok: true, value: tools.slice(0, 200) })
        }
      }
    })
    send({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'klip', version: '0.1.0' } } })
  })
}
