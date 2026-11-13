/**
 * MCP connections (HLD D65): other MCP servers the user adds in Settings → Connections, and the
 * rule that decides each call an agent makes to one of them. Pure: the config schema, the
 * import parsers for each agent CLI's own config file, the per-call decision, and the
 * send-like classifier. Main stores the config, starts nothing on its own, and asks the user.
 *
 * What this can't do: once a call is allowed, the server runs it, and Klip can't see or check
 * what a third-party server does with it.
 */

import type { BackendId } from './backend-id'
import type { ApprovalMode } from './policy'

/** The default for a server's tools: ask each time, allow tools the server lists as read-only, or off. */
export type McpServerRule = 'ask' | 'read' | 'off'
/** One tool's own rule, which wins over the server's. */
export type McpToolRule = 'ask' | 'allow' | 'off'
export type McpSource = 'manual' | 'claude' | 'codex' | 'kiro'

export const MCP_SERVER_RULES: readonly { id: McpServerRule; name: string }[] = [
  { id: 'ask', name: 'Ask each time' },
  { id: 'read', name: 'Allow read tools' },
  { id: 'off', name: 'Off' },
]

export const MCP_TOOL_RULES: readonly { id: McpToolRule; name: string }[] = [
  { id: 'ask', name: 'Ask' },
  { id: 'allow', name: 'Allow' },
  { id: 'off', name: 'Off' },
]

export interface McpTool {
  name: string
  /** The server says this tool only reads (MCP readOnlyHint). The server's word, not checked. */
  readOnly: boolean
  description: string
}

/** One server, as main stores it. `env` holds the values, which never go back to a renderer. */
export interface McpServerConfig {
  id: string
  name: string
  command: string
  args: string[]
  env: Record<string, string>
  enabled: boolean
  rule: McpServerRule
  toolRules: Record<string, McpToolRule>
  /** The tools Klip listed by starting the server once, when the user asked. null: not listed. */
  tools: McpTool[] | null
  source: McpSource
}

/** One server for the renderer: env names only, never their values. */
export interface McpServerView {
  id: string
  name: string
  command: string
  args: string[]
  envKeys: string[]
  enabled: boolean
  rule: McpServerRule
  toolRules: Record<string, McpToolRule>
  tools: McpTool[] | null
  source: McpSource
}

/** A server found in an agent CLI's config file, waiting for the user to confirm it. Env names only. */
export interface McpImportView {
  id: string
  name: string
  command: string
  args: string[]
  envKeys: string[]
  from: Exclude<McpSource, 'manual'>
  file: string
  /** Why it can't be added (a remote server, a name already taken); null: it can. */
  skip: string | null
}

/** How each agent CLI can use these servers. Codex has no per-call approval Klip can answer. */
export const MCP_AGENT_SUPPORT: Record<BackendId, 'gated' | 'unavailable'> = {
  kiro: 'gated',
  claude: 'gated',
  codex: 'unavailable',
}

export interface McpConnectionsView {
  servers: McpServerView[]
  imports: McpImportView[]
  agents: Record<BackendId, 'gated' | 'unavailable'>
  /** Set while Klip lists one server's tools. */
  listing: string | null
}

// ---- limits and names ---------------------------------------------------------------------

export const MAX_SERVERS = 20
export const MAX_ARGS = 64
export const MAX_ARG_CHARS = 4096
export const MAX_COMMAND_CHARS = 1024
export const MAX_ENV = 64
export const MAX_ENV_VALUE_CHARS = 8192
export const MAX_TOOLS = 200
export const MAX_TOOL_NAME_CHARS = 128
export const MAX_TOOL_DESCRIPTION_CHARS = 200

/** Lower-case letters, digits and single hyphens: safe in every CLI's tool names, and never "__". */
const NAME_RE = /^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?$/
const ENV_KEY_RE = /^[A-Za-z_][A-Za-z0-9_]{0,127}$/
const TOOL_NAME_RE = /^[A-Za-z0-9_.:-]{1,128}$/
/** Names Klip itself uses in a server's environment: the bridge, and its own config. */
const RESERVED_ENV = /^KIROGO_/

/**
 * The name a server is given in an agent CLI's config. The prefix keeps it apart from
 * ghost-hands and from a server of the same name in the CLI's own config, so an allow rule
 * the user wrote there for "github" does not pre-approve Klip's "github".
 */
export const LAUNCH_PREFIX = 'klip-'
export function launchName(name: string): string {
  return `${LAUNCH_PREFIX}${name}`
}

/** The Klip name back from a launch name, or null for anything else (ghost-hands, the CLI's own). */
export function fromLaunchName(launch: string): string | null {
  if (!launch.startsWith(LAUNCH_PREFIX)) return null
  const name = launch.slice(LAUNCH_PREFIX.length)
  return NAME_RE.test(name) ? name : null
}

export function isServerName(v: unknown): v is string {
  return typeof v === 'string' && NAME_RE.test(v)
}

export function isToolName(v: unknown): v is string {
  return typeof v === 'string' && TOOL_NAME_RE.test(v)
}

/** A name from an imported file, made into a valid one ("My Server" → "my-server"). null: nothing usable. */
export function suggestName(raw: string): string | null {
  const s = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32)
    .replace(/-+$/, '')
  return NAME_RE.test(s) ? s : null
}

/** Claude Code names an MCP tool `mcp__<server>__<tool>`. Only Klip's own servers parse. */
export function parseClaudeToolName(full: string): { server: string; tool: string } | null {
  const m = /^mcp__([a-z0-9-]+)__(.+)$/.exec(full)
  if (!m) return null
  const server = fromLaunchName(m[1]!)
  return server && isToolName(m[2]) ? { server, tool: m[2]! } : null
}

// ---- checking what a renderer sends ------------------------------------------------------

export type Checked<T> = { ok: true; value: T } | { ok: false; error: string }

function plain(v: string): boolean {
  // No NUL, no line breaks: a command or argument is one line.
  return !/[\0\r\n]/.test(v)
}

export interface McpServerInput {
  name: string
  command: string
  args: string[]
  /** null keeps the value stored for that name (values are never shown again after saving). */
  env: Record<string, string | null>
}

/** Check a server form from the renderer. Every field is checked; nothing is half-applied. */
export function parseServerInput(raw: unknown): Checked<McpServerInput> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return { ok: false, error: 'That isn’t a server.' }
  const o = raw as Record<string, unknown>
  const name = typeof o.name === 'string' ? o.name.trim() : ''
  if (!NAME_RE.test(name)) return { ok: false, error: 'Use a short name: lower-case letters, numbers and hyphens.' }
  const command = typeof o.command === 'string' ? o.command.trim() : ''
  if (!command || command.length > MAX_COMMAND_CHARS || !plain(command)) return { ok: false, error: 'Add the command that starts the server.' }
  if (!Array.isArray(o.args) || o.args.length > MAX_ARGS) return { ok: false, error: `Up to ${MAX_ARGS} arguments.` }
  const args: string[] = []
  for (const a of o.args) {
    if (typeof a !== 'string' || a.length > MAX_ARG_CHARS || !plain(a)) return { ok: false, error: 'An argument is too long or has a line break.' }
    args.push(a)
  }
  const envRaw = o.env === undefined ? {} : o.env
  if (typeof envRaw !== 'object' || envRaw === null || Array.isArray(envRaw)) return { ok: false, error: 'The environment must be names and values.' }
  const entries = Object.entries(envRaw as Record<string, unknown>)
  if (entries.length > MAX_ENV) return { ok: false, error: `Up to ${MAX_ENV} environment values.` }
  const env: Record<string, string | null> = {}
  for (const [k, v] of entries) {
    if (!ENV_KEY_RE.test(k)) return { ok: false, error: `“${k.slice(0, 40)}” isn’t a valid environment name.` }
    if (RESERVED_ENV.test(k)) return { ok: false, error: 'Names that start with KIROGO_ are Klip’s own.' }
    if (v === null) env[k] = null
    else if (typeof v === 'string' && v.length <= MAX_ENV_VALUE_CHARS && !v.includes('\0')) env[k] = v
    else return { ok: false, error: `The value for ${k} is too long.` }
  }
  return { ok: true, value: { name, command, args, env } }
}

/** Merge a checked form into the stored env: null keeps the old value; a name not sent is removed. */
export function mergeEnv(old: Record<string, string>, next: Record<string, string | null>): Checked<Record<string, string>> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(next)) {
    if (v !== null) out[k] = v
    else if (Object.prototype.hasOwnProperty.call(old, k)) out[k] = old[k]!
    else return { ok: false, error: `Add a value for ${k}.` }
  }
  return { ok: true, value: out }
}

export function isServerRule(v: unknown): v is McpServerRule {
  return v === 'ask' || v === 'read' || v === 'off'
}

export function isToolRule(v: unknown): v is McpToolRule {
  return v === 'ask' || v === 'allow' || v === 'off'
}

/** Check a tools/list answer: names and the read-only hint only, a short description, at most MAX_TOOLS. */
export function parseToolList(raw: unknown): McpTool[] | null {
  const list = raw && typeof raw === 'object' ? (raw as Record<string, unknown>).tools : null
  if (!Array.isArray(list)) return null
  const seen = new Set<string>()
  const out: McpTool[] = []
  for (const t of list.slice(0, MAX_TOOLS)) {
    if (!t || typeof t !== 'object') continue
    const o = t as Record<string, unknown>
    if (!isToolName(o.name) || seen.has(o.name)) continue
    seen.add(o.name)
    const ann = o.annotations && typeof o.annotations === 'object' ? (o.annotations as Record<string, unknown>) : {}
    const description = typeof o.description === 'string' ? o.description.replace(/\s+/g, ' ').trim().slice(0, MAX_TOOL_DESCRIPTION_CHARS) : ''
    out.push({ name: o.name, readOnly: ann.readOnlyHint === true, description })
  }
  return out
}

/** A stored config read back from disk. Anything malformed is dropped, never repaired into something else. */
export function parseStoredServers(raw: unknown): McpServerConfig[] {
  if (!Array.isArray(raw)) return []
  const out: McpServerConfig[] = []
  const names = new Set<string>()
  for (const r of raw.slice(0, MAX_SERVERS)) {
    if (!r || typeof r !== 'object') continue
    const o = r as Record<string, unknown>
    const input = parseServerInput({ name: o.name, command: o.command, args: o.args, env: o.env })
    if (!input.ok || typeof o.id !== 'string' || !/^[A-Za-z0-9-]{1,64}$/.test(o.id) || names.has(input.value.name)) continue
    if (Object.values(input.value.env).some((v) => v === null)) continue
    names.add(input.value.name)
    const toolRules: Record<string, McpToolRule> = {}
    if (o.toolRules && typeof o.toolRules === 'object') {
      for (const [k, v] of Object.entries(o.toolRules as Record<string, unknown>)) if (isToolName(k) && isToolRule(v)) toolRules[k] = v
    }
    const source: McpSource = o.source === 'claude' || o.source === 'codex' || o.source === 'kiro' ? o.source : 'manual'
    out.push({
      id: o.id,
      ...input.value,
      env: input.value.env as Record<string, string>,
      // Anything but a stored true is off.
      enabled: o.enabled === true,
      rule: isServerRule(o.rule) ? o.rule : 'ask',
      toolRules,
      tools: o.tools === null || o.tools === undefined ? null : parseToolList({ tools: o.tools }),
      source,
    })
  }
  return out
}

export function toView(s: McpServerConfig): McpServerView {
  return { id: s.id, name: s.name, command: s.command, args: [...s.args], envKeys: Object.keys(s.env).sort(), enabled: s.enabled, rule: s.rule, toolRules: { ...s.toolRules }, tools: s.tools, source: s.source }
}

// ---- what each agent CLI is given ----------------------------------------------------------

/** A server as an agent CLI is given it. */
export interface McpLaunch {
  /** The name in the CLI's config (launchName). */
  name: string
  command: string
  args: string[]
  env: Record<string, string>
}

/** The servers an agent CLI starts with: enabled ones only, and none for a CLI Klip can't gate. */
export function launchServers(servers: readonly McpServerConfig[], agent: BackendId): McpLaunch[] {
  if (MCP_AGENT_SUPPORT[agent] !== 'gated') return []
  return servers.filter((s) => s.enabled === true).map((s) => ({ name: launchName(s.name), command: s.command, args: [...s.args], env: { ...s.env } }))
}

// ---- the decision for one call -------------------------------------------------------------

/**
 * Words that mean a tool sends something to someone. Matched against whole words of the tool
 * name (send_email, postMessage, create-message), so "postgres" or "list_messages" don't count.
 */
const SEND_WORDS = new Set(['send', 'post', 'publish', 'reply', 'respond', 'email', 'message', 'sms', 'tweet', 'comment', 'forward', 'invite', 'notify', 'share', 'submit', 'broadcast', 'dm'])

export function toolWords(tool: string): string[] {
  return tool
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
}

/** A tool whose name looks like a send. It counts toward the 10-send limit and asks outside Full access. */
export function isSendLikeTool(tool: string): boolean {
  return toolWords(tool).some((w) => SEND_WORDS.has(w))
}

export interface McpCallFacts {
  /** The server, by Klip name; undefined when no server has that name. */
  server: Pick<McpServerConfig, 'enabled' | 'rule' | 'toolRules' | 'tools' | 'name'> | undefined
  tool: string
  /** The approval mode this task runs under. */
  mode: ApprovalMode
  sendsThisTask: number
  maxSends: number
}

export interface McpVerdict {
  decision: 'allow' | 'ask' | 'deny'
  rule: string
  reason: string
  send: boolean
}

/**
 * Allow, ask or deny one MCP call. Order: a server that is off or unknown is denied; a bad tool
 * name is denied; a send over the limit is denied; then the tool's own rule, else the server's.
 * A tool Klip has not listed is never allowed without asking, and a send-like tool always asks
 * unless the task runs in Full access.
 */
export function decideMcpCall(f: McpCallFacts): McpVerdict {
  const send = isToolName(f.tool) && isSendLikeTool(f.tool)
  const v = (decision: McpVerdict['decision'], rule: string, reason: string): McpVerdict => ({ decision, rule, reason, send })
  if (!f.server || f.server.enabled !== true) return v('deny', 'mcp_off', 'That server is off in Klip’s Connections.')
  if (!isToolName(f.tool)) return v('deny', 'mcp_bad_tool', 'That tool name isn’t one Klip accepts.')
  if (send && f.sendsThisTask >= f.maxSends) return v('deny', 'limit_sends', `This task already sent ${f.maxSends} things. Start a new task to send more.`)
  const known = f.server.tools?.find((t) => t.name === f.tool) ?? null
  const own = Object.prototype.hasOwnProperty.call(f.server.toolRules, f.tool) ? f.server.toolRules[f.tool] : undefined
  const rule: McpToolRule = own ?? (f.server.rule === 'off' ? 'off' : f.server.rule === 'read' && known?.readOnly === true ? 'allow' : 'ask')
  if (rule === 'off') return v('deny', 'mcp_tool_off', `${f.tool} is off for ${f.server.name} in Connections.`)
  if (!known) return v('ask', 'mcp_unknown_tool', `${f.server.name} wants to run a tool Klip hasn’t listed.`)
  if (rule === 'allow') {
    if (send && f.mode !== 'run_free') return v('ask', 'mcp_send', 'This tool can send something for you.')
    return v('allow', own ? 'mcp_tool_allow' : 'mcp_read', '')
  }
  return v('ask', send ? 'mcp_send' : 'mcp_ask', send ? 'This tool can send something for you.' : `You asked to approve ${f.server.name}’s tools.`)
}

// ---- the arguments, for the card and the log -------------------------------------------------

export const MAX_ARG_PREVIEW_CHARS = 2000

/** The arguments as the card shows them: indented JSON, Kiro's own purpose field left out, cut to a limit. */
export function argsPreview(args: unknown): string {
  let v = args
  if (v && typeof v === 'object' && !Array.isArray(v) && '__tool_use_purpose' in (v as Record<string, unknown>)) {
    const { __tool_use_purpose: _drop, ...rest } = v as Record<string, unknown>
    v = rest
  }
  let text: string
  try {
    text = JSON.stringify(v ?? {}, null, 2) ?? '{}'
  } catch {
    text = '(arguments Klip can’t show)'
  }
  return text.length > MAX_ARG_PREVIEW_CHARS ? `${text.slice(0, MAX_ARG_PREVIEW_CHARS)}\n…` : text
}

/** The arguments' size in characters: the only thing about them that is logged (security rule 8). */
export function argsLength(args: unknown): number {
  try {
    return (JSON.stringify(args ?? {}) ?? '').length
  } catch {
    return 0
  }
}

// ---- importing from an agent CLI's own config ------------------------------------------------

export interface McpImportCandidate {
  name: string
  command: string
  args: string[]
  env: Record<string, string>
  from: Exclude<McpSource, 'manual'>
  file: string
  skip: string | null
}

const REMOTE = 'Klip only runs servers on this Mac for now.'

function candidate(rawName: string, entry: unknown, from: McpImportCandidate['from'], file: string): McpImportCandidate | null {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null
  const e = entry as Record<string, unknown>
  const name = suggestName(rawName) ?? ''
  const base = { name: name || rawName.slice(0, 32), from, file }
  if (typeof e.url === 'string' || e.type === 'http' || e.type === 'sse' || typeof e.httpUrl === 'string') return { ...base, command: '', args: [], env: {}, skip: REMOTE }
  const args = Array.isArray(e.args) ? e.args.filter((a): a is string => typeof a === 'string') : []
  const env: Record<string, string> = {}
  if (e.env && typeof e.env === 'object' && !Array.isArray(e.env)) {
    for (const [k, v] of Object.entries(e.env as Record<string, unknown>)) if (typeof v === 'string') env[k] = v
  }
  const command = typeof e.command === 'string' ? e.command : ''
  const checked = parseServerInput({ name, command, args, env })
  return { ...base, command, args, env, skip: checked.ok ? null : name ? checked.error : 'Klip can’t make a name from this one.' }
}

function fromJson(text: string): Record<string, unknown> | null {
  try {
    const v: unknown = JSON.parse(text)
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
  } catch {
    return null
  }
}

function eachServer(block: unknown, from: McpImportCandidate['from'], file: string, out: McpImportCandidate[]): void {
  if (!block || typeof block !== 'object' || Array.isArray(block)) return
  for (const [k, v] of Object.entries(block as Record<string, unknown>)) {
    const c = candidate(k, v, from, file)
    if (c) out.push(c)
  }
}

/** ~/.claude.json (top-level and per-project mcpServers) or a .mcp.json file. Read only. */
export function parseClaudeConfig(text: string, file: string): McpImportCandidate[] {
  const o = fromJson(text)
  if (!o) return []
  const out: McpImportCandidate[] = []
  eachServer(o.mcpServers, 'claude', file, out)
  if (o.projects && typeof o.projects === 'object') {
    for (const p of Object.values(o.projects as Record<string, unknown>)) {
      if (p && typeof p === 'object') eachServer((p as Record<string, unknown>).mcpServers, 'claude', file, out)
    }
  }
  return out
}

/** ~/.kiro/settings/mcp.json. Read only. */
export function parseKiroConfig(text: string, file: string): McpImportCandidate[] {
  const o = fromJson(text)
  if (!o) return []
  const out: McpImportCandidate[] = []
  eachServer(o.mcpServers, 'kiro', file, out)
  return out
}

/**
 * ~/.codex/config.toml: only the `[mcp_servers.<name>]` tables (and their `.env` sub-table) are
 * read, with the TOML values those use: strings, arrays of strings and inline tables of strings.
 * A value Klip can't read makes that server's entry incomplete, so it is skipped, never guessed.
 */
export function parseCodexConfig(text: string, file: string): McpImportCandidate[] {
  const servers = new Map<string, Record<string, unknown>>()
  let current: { server: string; env: boolean } | null = null
  const lines = text.split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    let line = stripComment(lines[i]!).trim()
    if (!line) continue
    if (line.startsWith('[')) {
      current = null
      const header = parseHeader(line)
      if (header && header[0] === 'mcp_servers' && header.length >= 2 && header.length <= 3) {
        const server = header[1]!
        if (header.length === 3 && header[2] !== 'env') continue
        if (!servers.has(server)) servers.set(server, {})
        current = { server, env: header.length === 3 }
      }
      continue
    }
    if (!current) continue
    const eq = findEquals(line)
    if (eq < 0) continue
    const key = unquoteKey(line.slice(0, eq).trim())
    let value = line.slice(eq + 1).trim()
    // An array may run over several lines.
    while (value.startsWith('[') && !balanced(value) && i + 1 < lines.length) value += ' ' + stripComment(lines[++i]!).trim()
    const parsed = parseTomlValue(value)
    const entry = servers.get(current.server)!
    if (current.env) {
      const env = (entry.env ??= {}) as Record<string, unknown>
      if (key) env[key] = typeof parsed === 'string' ? parsed : BAD
    } else if (key) entry[key] = parsed
  }
  const out: McpImportCandidate[] = []
  for (const [name, entry] of servers) {
    const bad = entry.command === BAD || entry.args === BAD || entry.env === BAD || (entry.env && typeof entry.env === 'object' && Object.values(entry.env).includes(BAD))
    if (bad) {
      out.push({ name: suggestName(name) ?? name.slice(0, 32), command: '', args: [], env: {}, from: 'codex', file, skip: 'Klip couldn’t read this entry.' })
      continue
    }
    const c = candidate(name, entry, 'codex', file)
    if (c) out.push(c)
  }
  return out
}

const BAD = Symbol('bad')

function stripComment(line: string): string {
  let quote: string | null = null
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!
    if (quote) {
      if (ch === '\\' && quote === '"') i++
      else if (ch === quote) quote = null
    } else if (ch === '"' || ch === "'") quote = ch
    else if (ch === '#') return line.slice(0, i)
  }
  return line
}

function balanced(v: string): boolean {
  let depth = 0
  let quote: string | null = null
  for (let i = 0; i < v.length; i++) {
    const ch = v[i]!
    if (quote) {
      if (ch === '\\' && quote === '"') i++
      else if (ch === quote) quote = null
    } else if (ch === '"' || ch === "'") quote = ch
    else if (ch === '[' || ch === '{') depth++
    else if (ch === ']' || ch === '}') depth--
  }
  return depth === 0 && quote === null
}

function findEquals(line: string): number {
  let quote: string | null = null
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!
    if (quote) {
      if (ch === quote) quote = null
    } else if (ch === '"' || ch === "'") quote = ch
    else if (ch === '=') return i
  }
  return -1
}

function unquoteKey(k: string): string | null {
  if (/^[A-Za-z0-9_-]+$/.test(k)) return k
  const s = parseTomlValue(k)
  return typeof s === 'string' ? s : null
}

/** `[mcp_servers.name]`, `[mcp_servers."my name".env]` → the dotted parts. null: not a plain table header. */
function parseHeader(line: string): string[] | null {
  if (line.startsWith('[[') || !line.endsWith(']')) return null
  const inner = line.slice(1, -1).trim()
  const parts: string[] = []
  let i = 0
  while (i < inner.length) {
    while (inner[i] === ' ') i++
    if (inner[i] === '"' || inner[i] === "'") {
      const q = inner[i]!
      const end = inner.indexOf(q, i + 1)
      if (end < 0) return null
      parts.push(inner.slice(i + 1, end))
      i = end + 1
    } else {
      const m = /^[A-Za-z0-9_-]+/.exec(inner.slice(i))
      if (!m) return null
      parts.push(m[0])
      i += m[0].length
    }
    while (inner[i] === ' ') i++
    if (i < inner.length) {
      if (inner[i] !== '.') return null
      i++
    }
  }
  return parts
}

type TomlValue = string | string[] | Record<string, unknown> | typeof BAD | boolean | number

function parseTomlValue(raw: string): TomlValue {
  const v = raw.trim()
  if (v.startsWith('"""') || v.startsWith("'''")) return BAD
  if (v.startsWith('"')) return basicString(v)
  if (v.startsWith("'")) {
    const end = v.indexOf("'", 1)
    return end > 0 && v.slice(end + 1).trim() === '' ? v.slice(1, end) : BAD
  }
  if (v.startsWith('[')) {
    if (!balanced(v) || !v.endsWith(']')) return BAD
    const items = splitTop(v.slice(1, -1))
    const out: string[] = []
    for (const it of items) {
      if (!it.trim()) continue
      const s = parseTomlValue(it)
      if (typeof s !== 'string') return BAD
      out.push(s)
    }
    return out
  }
  if (v.startsWith('{')) {
    if (!balanced(v) || !v.endsWith('}')) return BAD
    const out: Record<string, unknown> = {}
    for (const it of splitTop(v.slice(1, -1))) {
      if (!it.trim()) continue
      const eq = findEquals(it)
      if (eq < 0) return BAD
      const k = unquoteKey(it.slice(0, eq).trim())
      const s = parseTomlValue(it.slice(eq + 1))
      if (!k || typeof s !== 'string') return BAD
      out[k] = s
    }
    return out
  }
  if (v === 'true' || v === 'false') return v === 'true'
  if (/^[+-]?\d[\d_]*(\.\d+)?$/.test(v)) return Number(v.replace(/_/g, ''))
  return BAD
}

function basicString(v: string): string | typeof BAD {
  let out = ''
  for (let i = 1; i < v.length; i++) {
    const ch = v[i]!
    if (ch === '"') return v.slice(i + 1).trim() === '' ? out : BAD
    if (ch === '\\') {
      const n = v[++i]
      const map: Record<string, string> = { n: '\n', t: '\t', r: '\r', '"': '"', '\\': '\\', b: '\b', f: '\f' }
      if (n && map[n] !== undefined) out += map[n]
      else if (n === 'u' || n === 'U') {
        const len = n === 'u' ? 4 : 8
        const hex = v.slice(i + 1, i + 1 + len)
        if (!/^[0-9a-fA-F]+$/.test(hex) || hex.length !== len) return BAD
        const cp = parseInt(hex, 16)
        if (cp > 0x10ffff) return BAD
        out += String.fromCodePoint(cp)
        i += len
      } else return BAD
    } else out += ch
  }
  return BAD
}

/** Split on commas that are not inside a string, array or table. */
function splitTop(s: string): string[] {
  const out: string[] = []
  let depth = 0
  let quote: string | null = null
  let start = 0
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!
    if (quote) {
      if (ch === '\\' && quote === '"') i++
      else if (ch === quote) quote = null
    } else if (ch === '"' || ch === "'") quote = ch
    else if (ch === '[' || ch === '{') depth++
    else if (ch === ']' || ch === '}') depth--
    else if (ch === ',' && depth === 0) {
      out.push(s.slice(start, i))
      start = i + 1
    }
  }
  out.push(s.slice(start))
  return out
}

/** An import candidate for the renderer: env names only. */
export function importView(c: McpImportCandidate, id: string, taken: ReadonlySet<string>): McpImportView {
  const skip = c.skip ?? (taken.has(c.name) ? 'You already have a server with this name.' : null)
  return { id, name: c.name, command: c.command, args: [...c.args], envKeys: Object.keys(c.env).sort(), from: c.from, file: c.file, skip }
}
