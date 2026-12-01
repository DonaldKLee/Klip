import { parsePlan, type PlanView } from './plan'
import { parseDoodle, type DoodleMessage } from './doodle'
import { MAX_NOTE_BYTES, MAX_NOTE_TITLE_CHARS, noteBytes } from './notes'
import { parseScan, type ScanState } from './scan'

/**
 * Bridge protocol between ghost-hands (Python) and the main process.
 * NDJSON over a Unix socket. Every inbound message is validated here; a message that
 * fails validation is rejected whole, and a valid one is rebuilt from checked fields only,
 * so unexpected extra fields never reach the rest of the app.
 */

export const PROTOCOL_VERSION = 1
/** A note (up to 64 KiB of text) is escaped on the wire, so a line may be a few times that. */
export const MAX_LINE_BYTES = 256 * 1024
/** A sent image's copy, base64: ghost-hands keeps the JPEG at 150 KB, so 200,000 characters (sent-image-preview). */
export const MAX_IMAGE_B64 = 200_000

/** Base64 only (no data: prefix, no whitespace), whole groups of four, starting with the JPEG marker FF D8 FF ("/9j/"). */
export function isJpegBase64(s: string): boolean {
  return s.length >= 8 && s.length % 4 === 0 && s.startsWith('/9j/') && /^[A-Za-z0-9+/]+={0,2}$/.test(s)
}

export interface AppRef {
  name: string
  bundleId: string
  pid: number
}

export interface TargetRef {
  role: string
  label: string
  secure: boolean
  /** macOS reports this element as a terminal, such as the one built into a code editor. */
  terminal?: boolean
}

export interface Point {
  x: number
  y: number
}

export type Action =
  | { kind: 'observe'; app: AppRef | null; screenshot: boolean }
  /** Read the front browser tab from its AX tree. Look-only, like observe. */
  | { kind: 'read_page'; app: AppRef | null }
  /** Read the text of the document open in the front window (a PDF, a text or Word file saved on this Mac). Look-only, like read_page; the agent names no path. */
  | { kind: 'read_document'; app: AppRef | null }
  /** Take `frames` screenshots over `seconds` and return them in memory. Look-only. The policy owns the caps. */
  | { kind: 'watch'; app: AppRef | null; frames: number; seconds: number }
  /** Guide mode: fly the ghost to a spot with a caption. Moves nothing of the user's. Look-only. */
  | { kind: 'point'; app: AppRef | null; point: Point; caption: string }
  | { kind: 'click'; app: AppRef | null; target: TargetRef | null; point: Point; button: 'left' | 'right'; count: 1 | 2 }
  | { kind: 'type'; app: AppRef | null; target: TargetRef | null; textLength: number; hasNewline: boolean }
  | { kind: 'keys'; app: AppRef | null; target: TargetRef | null; keys: string }
  | { kind: 'scroll'; app: AppRef | null; point: Point; direction: 'up' | 'down' | 'left' | 'right'; amount: number }
  | {
      kind: 'drag'
      app: AppRef | null
      target: TargetRef | null
      dropApp: AppRef | null
      dropTarget: TargetRef | null
      from: Point
      to: Point
      holdMs: number
      durationMs: number
      endHoldMs: number
    }
  | { kind: 'open_app'; app: AppRef }
  /** Ask a running app to quit (so it can be opened again fresh). `force` ends it without letting it save, for an app that is frozen. */
  | { kind: 'quit_app'; app: AppRef; force: boolean }
  /** Save a note into this task's own folder (D43). `name` is the title as asked; main picks the file name. */
  | { kind: 'save'; app: null; name: string; format: 'md' | 'txt'; bytes: number }
  | { kind: 'wait'; app: null; seconds: number }
  /**
   * A call to one of the user's own MCP servers (D65). Built by main, never parsed from the bridge.
   * Only the tool's name and the arguments' length are kept (security rule 8).
   */
  | { kind: 'mcp'; app: null; server: string; tool: string; argBytes: number; send: boolean }

export type ActionKind = Action['kind']

/** The lead ghost's requests to hand work to other ghosts (crew mode). */
export type CrewRequest =
  | { op: 'delegate'; task: string; helper: string | null }
  | { op: 'wait'; jobs: string[] | null; timeoutS: number }

export const MAX_CREW_TASK_CHARS = 2000
export const MAX_CREW_WAIT_S = 120

export type InboundMessage =
  | { type: 'hello'; token: string; version: number; pid: number }
  /**
   * `preview` is the exact text a `type` action will type, or a `save` action's note. It sits beside `action`, never in
   * it, because actions are stored and logged and the text must not be (security rule 8).
   */
  | { type: 'action.request'; id: string; action: Action; preview?: string }
  | { type: 'action.progress'; id: string; phase: 'moving' | 'acting' | 'scanning'; to: Point | null; durationMs: number | null; elapsedMs?: number; scan?: ScanState }
  | { type: 'action.result'; id: string; ok: boolean; summary: string; error: string | null }
  /**
   * A small JPEG copy of the image an allowed look just sent to the agent CLI (sent-image-preview).
   * Display only. Main keeps it in memory for the session and accepts it only for a request it allowed with an image.
   */
  | { type: 'action.image'; id: string; mime: 'image/jpeg'; data: string }
  | { type: 'abort'; reason: string }
  | { type: 'crew.request'; id: string; request: CrewRequest }
  /** A routine the agent proposes with propose_recipe. Checked field by field by parseProposal. */
  | { type: 'recipe.propose'; id: string; recipe: Record<string, unknown> }
  /** The agent's plan (set_plan, update_plan): display only, a checklist in the chat. Checked whole by parsePlan. */
  | { type: 'plan.update'; plan: PlanView }
  /** Marks to draw on the screen (doodle mode), or null to clear them. Display only. Checked whole by parseDoodle. */
  | { type: 'doodle.update'; doodle: DoodleMessage | null }
  /**
   * Claude Code's permission prompt (D65): ghost-hands' permission tool asks whether the agent may
   * call `tool` (a `mcp__klip-…` name) with `input`. `input` is the JSON text, cut to MAX_MCP_INPUT_CHARS;
   * `inputChars` is its full length. Only the length is ever logged.
   */
  | { type: 'mcp.permission'; id: string; tool: string; toolUseId: string | null; input: string; inputChars: number }
  /**
   * A follow-up question (ask_user, D82): the agent asks the user to pick one of up to three answers,
   * or to write their own. Display only: it never touches the desktop. The text is the agent's, shown as plain text.
   */
  | { type: 'question.ask'; id: string; question: string; options: string[] }

export const MAX_RECIPE_BYTES = 8 * 1024
export const WATCH_PARSE_MAX_FRAMES = 120
export const WATCH_PARSE_MAX_SECONDS = 600
/** The longest text a preview may carry: the same limit as the type_text tool. */
export const MAX_PREVIEW_CHARS = 2000

export type RecipeStatus = 'saved' | 'declined' | 'expired' | 'refused' | 'invalid'

/** The longest follow-up question, and the longest option on it. */
export const MAX_QUESTION_CHARS = 300
export const MAX_OPTION_CHARS = 80
export const MIN_OPTIONS = 2
export const MAX_OPTIONS = 3
/** The longest answer sent back to the agent: the same limit as a chat message. */
export const MAX_ANSWER_CHARS = 4000
/**
 * How a question ended, for the agent. `answered` carries the user's words; `waiting` means no answer
 * before the tool had to return (the question stays up, and a later answer arrives as the next message);
 * `stopped` means the task ended.
 */
export type QuestionStatus = 'answered' | 'waiting' | 'stopped'

export type OutboundMessage =
  | { type: 'hello.ack'; version: number }
  /** `detail` says what an allowed `save` produced: the file name main chose. */
  | { type: 'action.decision'; id: string; decision: 'allow' | 'deny'; reason: string; detail?: string }
  | { type: 'abort'; reason: string }
  | { type: 'abort.clear' }
  | { type: 'crew.response'; id: string; ok: boolean; data: unknown; error: string | null }
  | { type: 'recipe.response'; id: string; ok: boolean; status: RecipeStatus; error: string | null }
  | { type: 'mcp.permission.decision'; id: string; allow: boolean; reason: string }
  | { type: 'question.answer'; id: string; status: QuestionStatus; answer: string | null; choice: number | null }

/** The most of a permission request's arguments the bridge carries, for the approval card. */
export const MAX_MCP_INPUT_CHARS = 16_000

export type ParseResult<T> = { ok: true; value: T } | { ok: false; error: string }

class Invalid extends Error {}

type Obj = Record<string, unknown>

function obj(v: unknown, where: string): Obj {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new Invalid(`${where} must be an object`)
  return v as Obj
}

function str(o: Obj, key: string, max = 512, allowEmpty = true): string {
  const v = o[key]
  if (typeof v !== 'string') throw new Invalid(`${key} must be a string`)
  if (v.length > max) throw new Invalid(`${key} is too long`)
  if (!allowEmpty && v.length === 0) throw new Invalid(`${key} must not be empty`)
  return v
}

function num(o: Obj, key: string, min: number, max: number): number {
  const v = o[key]
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) throw new Invalid(`${key} must be a number in [${min}, ${max}]`)
  return v
}

function int(o: Obj, key: string, min: number, max: number): number {
  const v = num(o, key, min, max)
  if (!Number.isInteger(v)) throw new Invalid(`${key} must be an integer`)
  return v
}

function bool(o: Obj, key: string): boolean {
  const v = o[key]
  if (typeof v !== 'boolean') throw new Invalid(`${key} must be a boolean`)
  return v
}

function oneOf<T extends string>(o: Obj, key: string, options: readonly T[]): T {
  const v = o[key]
  if (typeof v !== 'string' || !(options as readonly string[]).includes(v)) throw new Invalid(`${key} must be one of ${options.join(', ')}`)
  return v as T
}

const COORD = 100_000

function point(v: unknown, where: string): Point {
  const o = obj(v, where)
  return { x: num(o, 'x', -COORD, COORD), y: num(o, 'y', -COORD, COORD) }
}

function app(v: unknown): AppRef {
  const o = obj(v, 'app')
  return { name: str(o, 'name', 256), bundleId: str(o, 'bundleId', 256), pid: int(o, 'pid', 0, 2 ** 31) }
}

function appOrNull(v: unknown): AppRef | null {
  return v === null || v === undefined ? null : app(v)
}

function target(v: unknown): TargetRef | null {
  if (v === null || v === undefined) return null
  const o = obj(v, 'target')
  return { role: str(o, 'role', 128), label: str(o, 'label', 512), secure: bool(o, 'secure'), ...(o.terminal === true ? { terminal: true } : {}) }
}

export const MAX_CAPTION_CHARS = 80

/** A caption from the agent: control characters become spaces, runs of spaces collapse, cut at the limit. */
function caption(o: Obj): string {
  const raw = o.caption === undefined || o.caption === null ? '' : str(o, 'caption', 2000)
  // eslint-disable-next-line no-control-regex
  return [...raw.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim()].slice(0, MAX_CAPTION_CHARS).join('')
}

const KEYS_RE = /^[a-z0-9+=\-[\]\\;',./`]{1,64}$/

export function parseAction(v: unknown): Action {
  const o = obj(v, 'action')
  const kind = oneOf(o, 'kind', ['observe', 'read_page', 'read_document', 'watch', 'point', 'click', 'type', 'keys', 'scroll', 'drag', 'open_app', 'quit_app', 'save', 'wait'] as const)
  switch (kind) {
    case 'observe':
      return { kind, app: appOrNull(o.app), screenshot: bool(o, 'screenshot') }
    case 'read_page':
    case 'read_document':
      return { kind, app: appOrNull(o.app) }
    case 'point':
      // The caption is shown beside the ghost. It comes from the agent, so it is plain text, one line, short.
      return { kind, app: appOrNull(o.app), point: point(o.point, 'point'), caption: caption(o) }
    case 'watch':
      // A loose guard: the policy engine holds the real caps, so an over-cap watch is a denial with a reason, not a parse error.
      return { kind, app: appOrNull(o.app), frames: int(o, 'frames', 2, WATCH_PARSE_MAX_FRAMES), seconds: int(o, 'seconds', 1, WATCH_PARSE_MAX_SECONDS) }
    case 'click': {
      const count = int(o, 'count', 1, 2) as 1 | 2
      return { kind, app: appOrNull(o.app), target: target(o.target), point: point(o.point, 'point'), button: oneOf(o, 'button', ['left', 'right'] as const), count }
    }
    case 'type':
      return { kind, app: appOrNull(o.app), target: target(o.target), textLength: int(o, 'textLength', 1, 2000), hasNewline: bool(o, 'hasNewline') }
    case 'keys': {
      const keys = str(o, 'keys', 64, false)
      if (!KEYS_RE.test(keys)) throw new Invalid('keys is not a canonical key combo')
      return { kind, app: appOrNull(o.app), target: target(o.target), keys }
    }
    case 'scroll':
      return { kind, app: appOrNull(o.app), point: point(o.point, 'point'), direction: oneOf(o, 'direction', ['up', 'down', 'left', 'right'] as const), amount: int(o, 'amount', 1, 25) }
    case 'drag':
      return {
        kind,
        app: appOrNull(o.app),
        target: target(o.target),
        dropApp: appOrNull(o.dropApp),
        dropTarget: target(o.dropTarget),
        from: point(o.from, 'from'),
        to: point(o.to, 'to'),
        holdMs: int(o, 'holdMs', 0, 5000),
        durationMs: int(o, 'durationMs', 50, 5000),
        endHoldMs: int(o, 'endHoldMs', 0, 5000),
      }
    case 'open_app':
      return { kind, app: app(o.app) }
    case 'quit_app':
      return { kind, app: app(o.app), force: bool(o, 'force') }
    case 'save': {
      if (o.app !== null && o.app !== undefined) throw new Invalid('save has no app')
      return { kind, app: null, name: str(o, 'name', MAX_NOTE_TITLE_CHARS, false), format: oneOf(o, 'format', ['md', 'txt'] as const), bytes: int(o, 'bytes', 1, MAX_NOTE_BYTES) }
    }
    case 'wait':
      if (o.app !== null && o.app !== undefined) throw new Invalid('wait has no app')
      return { kind, app: null, seconds: num(o, 'seconds', 0.001, 10) }
  }
}

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/

export function parseCrewRequest(v: unknown): CrewRequest {
  const o = obj(v, 'request')
  const op = oneOf(o, 'op', ['delegate', 'wait'] as const)
  if (op === 'delegate') {
    const helper = o.helper === null || o.helper === undefined ? null : str(o, 'helper', 64, false)
    return { op, task: str(o, 'task', MAX_CREW_TASK_CHARS, false), helper }
  }
  let jobs: string[] | null = null
  if (o.jobs !== null && o.jobs !== undefined) {
    if (!Array.isArray(o.jobs) || o.jobs.length > 8) throw new Invalid('jobs must be a list of at most 8 ids')
    jobs = o.jobs.map((j) => {
      if (typeof j !== 'string' || !ID_RE.test(j)) throw new Invalid('jobs must be ids')
      return j
    })
  }
  return { op, jobs, timeoutS: int(o, 'timeoutS', 0, MAX_CREW_WAIT_S) }
}

function id(o: Obj): string {
  const v = str(o, 'id', 64, false)
  if (!ID_RE.test(v)) throw new Invalid('id has invalid characters')
  return v
}

/**
 * The preview beside a `type` request. A wrong type, an oversized text, or a preview on any
 * other kind rejects the whole message. A length that disagrees with the action's `textLength`
 * drops the preview instead, so a miscount can never block typing or show the wrong text.
 */
function parsePreview(o: Obj, action: Action): string | null {
  if (o.preview === undefined || o.preview === null) return null
  if (action.kind === 'save') {
    // A note's text, which must be as long as the action said it is.
    const text = str(o, 'preview', MAX_NOTE_BYTES, false)
    return noteBytes(text) === action.bytes ? text : null
  }
  if (action.kind !== 'type') throw new Invalid('preview is only allowed on a type or save request')
  // ghost-hands counts characters (code points); JavaScript's length counts UTF-16 units,
  // which is up to twice as many for emoji.
  const text = str(o, 'preview', MAX_PREVIEW_CHARS * 2, false)
  return [...text].length === action.textLength ? text : null
}

export function parseInbound(raw: unknown): ParseResult<InboundMessage> {
  try {
    const o = obj(raw, 'message')
    const type = oneOf(o, 'type', ['hello', 'action.request', 'action.progress', 'action.result', 'action.image', 'abort', 'crew.request', 'recipe.propose', 'plan.update', 'doodle.update', 'mcp.permission', 'question.ask'] as const)
    switch (type) {
      case 'hello':
        return { ok: true, value: { type, token: str(o, 'token', 256, false), version: int(o, 'version', 0, 1000), pid: int(o, 'pid', 1, 2 ** 31) } }
      case 'action.request': {
        const action = parseAction(o.action)
        const preview = parsePreview(o, action)
        return { ok: true, value: { type, id: id(o), action, ...(preview === null ? {} : { preview }) } }
      }
      case 'action.progress': {
        const data = o.data === undefined ? {} : obj(o.data, 'data')
        const to = data.to !== undefined ? point(data.to, 'to') : data.at !== undefined ? point(data.at, 'at') : null
        const durationMs = data.durationMs === undefined ? null : int(data, 'durationMs', 0, 10_000)
        // How long a watch has run, for the ghost's "Watching · 0:42".
        const elapsedMs = data.elapsedMs === undefined ? null : int(data, 'elapsedMs', 0, 10 * 60_000)
        const phase = oneOf(o, 'phase', ['moving', 'acting', 'scanning'] as const)
        // A scan is geometry only. A malformed one is rejected whole, so it can never half-apply.
        const scan = phase === 'scanning' ? parseScan(data) : null
        if (phase === 'scanning' && scan === null) throw new Invalid('scan must have a region')
        return { ok: true, value: { type, id: id(o), phase, to, durationMs, ...(elapsedMs === null ? {} : { elapsedMs }), ...(scan === null ? {} : { scan }) } }
      }
      case 'action.result':
        return {
          ok: true,
          value: { type, id: id(o), ok: bool(o, 'ok'), summary: str(o, 'summary', 2000), error: o.error === undefined || o.error === null ? null : str(o, 'error', 64) },
        }
      case 'action.image': {
        if (Object.keys(o).some((k) => k !== 'type' && k !== 'id' && k !== 'mime' && k !== 'data')) throw new Invalid('unknown field')
        oneOf(o, 'mime', ['image/jpeg'] as const)
        const data = str(o, 'data', MAX_IMAGE_B64, false)
        if (!isJpegBase64(data)) throw new Invalid('data must be a base64 JPEG')
        return { ok: true, value: { type, id: id(o), mime: 'image/jpeg', data } }
      }
      case 'abort':
        return { ok: true, value: { type, reason: str(o, 'reason', 64) } }
      case 'crew.request':
        return { ok: true, value: { type, id: id(o), request: parseCrewRequest(o.request) } }
      case 'recipe.propose': {
        const recipe = obj(o.recipe, 'recipe')
        if (JSON.stringify(recipe).length > MAX_RECIPE_BYTES) throw new Invalid('recipe is too big')
        return { ok: true, value: { type, id: id(o), recipe } }
      }
      case 'plan.update': {
        const plan = parsePlan(o.plan)
        if (plan === null) throw new Invalid('plan is not valid')
        return { ok: true, value: { type, plan } }
      }
      case 'doodle.update': {
        if (o.doodle === null) return { ok: true, value: { type, doodle: null } }
        const doodle = parseDoodle(o.doodle)
        if (doodle === null) throw new Invalid('doodle is not valid')
        return { ok: true, value: { type, doodle } }
      }
      case 'question.ask': {
        const question = str(o, 'question', MAX_QUESTION_CHARS, false).trim()
        if (!question) throw new Invalid('question must not be empty')
        if (!Array.isArray(o.options) || o.options.length < MIN_OPTIONS || o.options.length > MAX_OPTIONS) throw new Invalid(`options must be ${MIN_OPTIONS} to ${MAX_OPTIONS} strings`)
        const options = o.options.map((v, i) => {
          if (typeof v !== 'string' || !v.trim() || v.length > MAX_OPTION_CHARS) throw new Invalid(`option ${i + 1} must be 1 to ${MAX_OPTION_CHARS} characters`)
          return v.trim()
        })
        if (new Set(options.map((x) => x.toLowerCase())).size !== options.length) throw new Invalid('options must differ')
        return { ok: true, value: { type, id: id(o), question, options } }
      }
      case 'mcp.permission': {
        const toolUseId = o.toolUseId === undefined || o.toolUseId === null ? null : str(o, 'toolUseId', 128)
        return { ok: true, value: { type, id: id(o), tool: str(o, 'tool', 256, false), toolUseId, input: str(o, 'input', MAX_MCP_INPUT_CHARS), inputChars: int(o, 'inputChars', 0, 2 ** 31) } }
      }
    }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'invalid message' }
  }
}

/** Parse one NDJSON line. Oversized or non-JSON lines are rejected. */
export function parseLine(line: string): ParseResult<InboundMessage> {
  if (line.length > MAX_LINE_BYTES) return { ok: false, error: 'line too long' }
  let raw: unknown
  try {
    raw = JSON.parse(line)
  } catch {
    return { ok: false, error: 'not JSON' }
  }
  return parseInbound(raw)
}

/** Constant-time comparison for the bridge token. */
export function tokensEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}
