/**
 * What one line of a CLI's output means, as plain steps. The parsers are pure (no process,
 * no clock, no randomness unless passed in), so a test can replay a recorded turn and check
 * the steps. The backends keep the process handling and apply the steps to their handlers.
 */
import { parseClaudeRateLimit } from '@shared/usage'
import { isGhostHandsTool, type TurnHandlers } from './types'

type Json = Record<string, any>

export type BackendStep =
  | { type: 'session'; id: string }
  | { type: 'text'; id: string; text: string; append: boolean }
  /** Kiro: a tool call starts a new chat bubble. */
  | { type: 'segment'; id: string }
  | { type: 'usage'; tokens: number }
  | { type: 'limits'; report: NonNullable<ReturnType<typeof parseClaudeRateLimit>> }
  | { type: 'end'; outcome: 'ok' | 'error'; message?: string; errors?: string[] }

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0)

const randomId = (): string => String(Math.random())

/** One line of CLI output as an object, or null for anything else (blank, not JSON, `null`, a number, a list). */
export function parseJsonLine(line: string): Json | null {
  const t = line.trim()
  if (!t) return null
  try {
    const v: unknown = JSON.parse(t)
    return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : null
  } catch {
    return null
  }
}

// ---- Claude Code (`claude -p --output-format stream-json --include-partial-messages`) ----
//
// Text arrives twice: as `stream_event` deltas while the model writes, then as the whole
// `assistant` message. Both use the bubble id `<message id>-<block index>`, so the deltas
// grow the bubble and the full message replaces it with the final text.

/** Uncached input plus output: cache reads are the same context paid for again, not new work. */
export function claudeFreshTokens(usage: unknown): number {
  const u = (usage && typeof usage === 'object' ? usage : {}) as Json
  return num(u.input_tokens) + num(u.cache_creation_input_tokens) + num(u.output_tokens)
}

/**
 * Per-turn state for the Claude parser, so a line can know what earlier lines did. One is made per
 * turn by the backend. `streamed` holds the api_message_ids whose text arrived as deltas: for those,
 * the whole `assistant` message is a repeat of bubbles already on screen, so its text is skipped.
 */
export interface ClaudeParseState {
  streamed: Set<string>
}

export function newClaudeParseState(): ClaudeParseState {
  return { streamed: new Set() }
}

export function parseClaudeEvent(ev: Json, newId: () => string = randomId, state: ClaudeParseState = newClaudeParseState()): BackendStep[] {
  const steps: BackendStep[] = []
  if (typeof ev.session_id === 'string') steps.push({ type: 'session', id: ev.session_id })
  switch (ev.type) {
    case 'stream_event': {
      // A subagent's text stays inside its tool call, as it does without partial messages.
      if (ev.parent_tool_use_id != null || typeof ev.api_message_id !== 'string') break
      const e: Json = ev.event ?? {}
      if (e.type === 'content_block_delta' && e.delta?.type === 'text_delta' && typeof e.delta.text === 'string' && e.delta.text && Number.isInteger(e.index)) {
        state.streamed.add(ev.api_message_id)
        steps.push({ type: 'text', id: `${ev.api_message_id}-${e.index}`, text: e.delta.text, append: true })
      }
      break
    }
    case 'assistant': {
      const message: Json = ev.message ?? {}
      // If this message's text already streamed as deltas, the bubbles are on screen keyed by the real
      // block index; re-emitting the whole message here keyed by its array position would make a second
      // bubble whenever a text block isn't block 0 (text after a thinking block or a tool call). So skip
      // it. Only emit when nothing streamed for this message (older CLI, or partial messages off).
      if (typeof message.id === 'string' && state.streamed.has(message.id)) break
      const blocks: unknown[] = Array.isArray(message.content) ? message.content : []
      blocks.forEach((block, i) => {
        const b = block as Json
        if (b.type === 'text' && typeof b.text === 'string' && b.text.trim()) steps.push({ type: 'text', id: `${String(message.id ?? newId())}-${i}`, text: b.text.trim(), append: false })
      })
      break
    }
    case 'rate_limit_event': {
      const report = parseClaudeRateLimit(ev)
      if (report) steps.push({ type: 'limits', report })
      break
    }
    case 'result':
      steps.push({ type: 'usage', tokens: claudeFreshTokens(ev.usage) })
      if (ev.is_error || (typeof ev.subtype === 'string' && ev.subtype !== 'success')) {
        // Carry ev.errors (e.g. "No conversation found with session ID…") so the classifier can tell a
        // stale session from a generic crash; ev.result is often null in that case (audit #2 B4).
        const errors = Array.isArray(ev.errors) ? ev.errors.filter((e: unknown): e is string => typeof e === 'string') : undefined
        steps.push({ type: 'end', outcome: 'error', message: typeof ev.result === 'string' && ev.result ? ev.result : `Claude Code stopped (${String(ev.subtype ?? 'error')}).`, ...(errors && errors.length ? { errors } : {}) })
      } else steps.push({ type: 'end', outcome: 'ok' })
      break
  }
  return steps
}

// ---- Codex (`codex exec --json`) ----------------------------------------------------

export function codexFriendlyError(raw: string): string {
  try {
    const parsed = JSON.parse(raw)
    const message = parsed?.error?.message ?? parsed?.message
    if (typeof message === 'string') return message
  } catch {
    // not JSON
  }
  return raw || 'Codex stopped unexpectedly.'
}

/** One Codex event. `lastError` is the latest `error` event's message, kept for a later `turn.failed`. */
export function parseCodexEvent(ev: Json, lastError: string, newId: () => string = randomId): { steps: BackendStep[]; lastError: string; thread?: string } {
  const steps: BackendStep[] = []
  switch (ev.type) {
    case 'thread.started':
      return { steps, lastError, ...(typeof ev.thread_id === 'string' ? { thread: ev.thread_id } : {}) }
    case 'item.completed': {
      const item: Json = ev.item ?? {}
      if (item.type === 'agent_message' && typeof item.text === 'string' && item.text.trim()) steps.push({ type: 'text', id: String(item.id ?? newId()), text: item.text.trim(), append: false })
      break
    }
    case 'turn.completed': {
      const u: Json = ev.usage ?? {}
      // Codex counts cached input inside input_tokens.
      steps.push({ type: 'usage', tokens: Math.max(0, num(u.input_tokens) - num(u.cached_input_tokens)) + num(u.output_tokens) })
      steps.push({ type: 'end', outcome: 'ok' })
      break
    }
    case 'turn.failed':
      steps.push({ type: 'end', outcome: 'error', message: codexFriendlyError(ev.error?.message ?? lastError) })
      break
    case 'error':
      if (typeof ev.message === 'string') return { steps, lastError: ev.message }
      break
  }
  return { steps, lastError }
}

// ---- Kiro CLI (`kiro-cli acp`, JSON-RPC) ---------------------------------------------

/** A `session/update` notification: reply text goes into the current bubble; a tool call starts the next one. */
export function parseKiroUpdate(update: Json, segment: string, newSegment: (toolCallId: string) => string): BackendStep[] {
  switch (update.sessionUpdate) {
    case 'agent_message_chunk': {
      const text = update.content?.type === 'text' ? String(update.content.text ?? '') : ''
      return text ? [{ type: 'text', id: segment, text, append: true }] : []
    }
    case 'tool_call':
      return [{ type: 'segment', id: newSegment(String(update.toolCallId ?? '')) }]
    default:
      return []
  }
}

const READ_ONLY_KINDS = new Set(['read', 'search', 'think', 'fetch'])

/**
 * Which MCP server and tool a Kiro CLI permission request is for. Kiro CLI 3.3 sends it in
 * `_meta.mcpToolIdentity` (checked live, Nov 12, 2026); its title "Running: @server/tool" is the
 * fallback. null: not an MCP tool, or Kiro CLI didn't say.
 */
export function kiroToolIdentity(params: Json): { server: string; tool: string } | null {
  const id = params?._meta?.mcpToolIdentity
  if (id && typeof id.serverName === 'string' && typeof id.toolName === 'string') return { server: id.serverName, tool: id.toolName }
  const m = /^Running: @([^/\s]+)\/(\S+)$/.exec(String(params?.toolCall?.title ?? ''))
  return m ? { server: m[1]!, tool: m[2]! } : null
}

/** The reply to a permission request: the first option of these kinds, else a cancel (a no). */
export function kiroPick(params: Json, allow: boolean): Json {
  const options: Json[] = Array.isArray(params.options) ? params.options : []
  // A user's own server is only ever allowed once: "always" would skip Klip's check next time.
  const option = options.find((o) => (allow ? o.kind === 'allow_once' : o.kind === 'reject_once' || o.kind === 'reject_always'))
  return { outcome: option ? { outcome: 'selected', optionId: option.optionId } : { outcome: 'cancelled' } }
}

/**
 * Answer a `session/request_permission`: ghost-hands and read-only tools yes, everything else no.
 * `strict`: the session also has the user's own servers and Kiro CLI didn't say which server this
 * tool is from, so a name that only looks like a ghost-hands tool is not enough.
 */
export function kiroPermissionReply(params: Json, strict = false): { result: Json; notice: string | null } {
  const tool: Json = params.toolCall ?? {}
  const options: Json[] = Array.isArray(params.options) ? params.options : []
  const identity = kiroToolIdentity(params)
  const ghostHands = identity ? identity.server === 'ghost-hands' : !strict && isGhostHandsTool(JSON.stringify(tool))
  const allowed = ghostHands || (!identity && READ_ONLY_KINDS.has(String(tool.kind ?? '')))
  const pick = (kinds: string[]) => options.find((o) => kinds.includes(o.kind))
  const option = allowed ? pick(['allow_once', 'allow_always']) : pick(['reject_once', 'reject_always'])
  return {
    result: { outcome: option ? { outcome: 'selected', optionId: option.optionId } : { outcome: 'cancelled' } },
    notice: allowed ? null : `The agent asked to use “${String(tool.title ?? 'a tool')}”. Klip only allows desktop and read-only tools, so it said no.`,
  }
}

/** Apply a step to a turn's handlers. `end` is the backend's once-only end; `session` stores the CLI's conversation id. */
export function applyStep(step: BackendStep, handlers: TurnHandlers, hooks: { session?(id: string): void; end(result: Parameters<TurnHandlers['onEnd']>[0]): void; segment?(id: string): void }): void {
  switch (step.type) {
    case 'session':
      hooks.session?.(step.id)
      break
    case 'text':
      handlers.onAgentText(step.id, step.text, step.append)
      break
    case 'segment':
      hooks.segment?.(step.id)
      break
    case 'usage':
      handlers.onUsage(step.tokens)
      break
    case 'limits':
      handlers.onLimits?.(step.report)
      break
    case 'end':
      hooks.end({ outcome: step.outcome, ...(step.message === undefined ? {} : { message: step.message }), ...(step.errors ? { errors: step.errors } : {}) })
      break
  }
}
