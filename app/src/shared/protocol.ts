/**
 * Bridge protocol between ghost-hands (Python) and the main process.
 * NDJSON over a Unix socket. Every inbound message is validated here; a message that
 * fails validation is rejected whole, and a valid one is rebuilt from checked fields only,
 * so unexpected extra fields never reach the rest of the app.
 */

export const PROTOCOL_VERSION = 1
export const MAX_LINE_BYTES = 64 * 1024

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
  | { kind: 'wait'; app: null; seconds: number }

export type ActionKind = Action['kind']

/** The lead ghost's requests to hand work to other ghosts (crew mode). */
export type CrewRequest =
  | { op: 'delegate'; task: string; helper: string | null }
  | { op: 'wait'; jobs: string[] | null; timeoutS: number }

export const MAX_CREW_TASK_CHARS = 2000
export const MAX_CREW_WAIT_S = 120

export type InboundMessage =
  | { type: 'hello'; token: string; version: number; pid: number }
  | { type: 'action.request'; id: string; action: Action }
  | { type: 'action.progress'; id: string; phase: 'moving' | 'acting'; to: Point | null; durationMs: number | null }
  | { type: 'action.result'; id: string; ok: boolean; summary: string; error: string | null }
  | { type: 'abort'; reason: string }
  | { type: 'crew.request'; id: string; request: CrewRequest }
  /** A routine the agent proposes with propose_recipe. Checked field by field by parseProposal. */
  | { type: 'recipe.propose'; id: string; recipe: Record<string, unknown> }

export const MAX_RECIPE_BYTES = 8 * 1024

export type RecipeStatus = 'saved' | 'declined' | 'expired' | 'refused' | 'invalid'

export type OutboundMessage =
  | { type: 'hello.ack'; version: number }
  | { type: 'action.decision'; id: string; decision: 'allow' | 'deny'; reason: string }
  | { type: 'abort'; reason: string }
  | { type: 'abort.clear' }
  | { type: 'crew.response'; id: string; ok: boolean; data: unknown; error: string | null }
  | { type: 'recipe.response'; id: string; ok: boolean; status: RecipeStatus; error: string | null }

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

const KEYS_RE = /^[a-z0-9+=\-[\]\\;',./`]{1,64}$/

export function parseAction(v: unknown): Action {
  const o = obj(v, 'action')
  const kind = oneOf(o, 'kind', ['observe', 'click', 'type', 'keys', 'scroll', 'drag', 'open_app', 'wait'] as const)
  switch (kind) {
    case 'observe':
      return { kind, app: appOrNull(o.app), screenshot: bool(o, 'screenshot') }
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

export function parseInbound(raw: unknown): ParseResult<InboundMessage> {
  try {
    const o = obj(raw, 'message')
    const type = oneOf(o, 'type', ['hello', 'action.request', 'action.progress', 'action.result', 'abort', 'crew.request', 'recipe.propose'] as const)
    switch (type) {
      case 'hello':
        return { ok: true, value: { type, token: str(o, 'token', 256, false), version: int(o, 'version', 0, 1000), pid: int(o, 'pid', 1, 2 ** 31) } }
      case 'action.request':
        return { ok: true, value: { type, id: id(o), action: parseAction(o.action) } }
      case 'action.progress': {
        const data = o.data === undefined ? {} : obj(o.data, 'data')
        const to = data.to !== undefined ? point(data.to, 'to') : data.at !== undefined ? point(data.at, 'at') : null
        const durationMs = data.durationMs === undefined ? null : int(data, 'durationMs', 0, 10_000)
        return { ok: true, value: { type, id: id(o), phase: oneOf(o, 'phase', ['moving', 'acting'] as const), to, durationMs } }
      }
      case 'action.result':
        return {
          ok: true,
          value: { type, id: id(o), ok: bool(o, 'ok'), summary: str(o, 'summary', 2000), error: o.error === undefined || o.error === null ? null : str(o, 'error', 64) },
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
