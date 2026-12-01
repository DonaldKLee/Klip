/**
 * Agent signals: one small file per event, written by Klip's hook script inside the
 * user's own Claude Code or Codex sessions (docs/10-proactive-mode-lld.md, section 4).
 * Untrusted: any process of this user could write one. A forged signal can at most show
 * a bubble, within the daily budget.
 */

import type { ParseResult } from './protocol'

export type SignalEvent = 'working' | 'waiting' | 'stop' | 'session_start' | 'session_end'

export interface AgentSignal {
  agent: 'claude' | 'codex'
  event: SignalEvent
  pid: number
  /** Seconds since the epoch, as the hook wrote it. */
  at: number
}

export const MAX_SIGNAL_BYTES = 512
/** A signal older than this is stale. Five minutes covers a Mac waking and a missed folder event (agent-signal-reliability). */
export const MAX_SIGNAL_AGE_S = 300
const KEYS = new Set(['v', 'agent', 'event', 'pid', 'at'])

export function parseSignal(text: string, nowS: number): ParseResult<AgentSignal> {
  if (text.length > MAX_SIGNAL_BYTES) return { ok: false, error: 'too big' }
  let v: unknown
  try {
    v = JSON.parse(text)
  } catch {
    return { ok: false, error: 'not JSON' }
  }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return { ok: false, error: 'not an object' }
  const o = v as Record<string, unknown>
  if (Object.keys(o).some((k) => !KEYS.has(k))) return { ok: false, error: 'unknown field' }
  if (o.v !== 1) return { ok: false, error: 'unknown version' }
  if (o.agent !== 'claude' && o.agent !== 'codex') return { ok: false, error: 'unknown agent' }
  if (!['working', 'waiting', 'stop', 'session_start', 'session_end'].includes(o.event as string)) return { ok: false, error: 'unknown event' }
  if (typeof o.pid !== 'number' || !Number.isInteger(o.pid) || o.pid < 1 || o.pid > 2 ** 31) return { ok: false, error: 'bad pid' }
  if (typeof o.at !== 'number' || !Number.isInteger(o.at) || o.at < nowS - MAX_SIGNAL_AGE_S || o.at > nowS + 5) return { ok: false, error: 'stale or future' }
  return { ok: true, value: { agent: o.agent, event: o.event as SignalEvent, pid: o.pid, at: o.at } }
}

export interface AgentEntry {
  agent: 'claude' | 'codex'
  event: SignalEvent
  /** ms */
  at: number
}

const WORKING_FOR_MS = 30 * 60_000

/** External agent sessions working now: the last event was "working", under 30 minutes ago. */
export function workingAgents(map: ReadonlyMap<number, AgentEntry>, now: number): number {
  let n = 0
  for (const e of map.values()) if (e.event === 'working' && now - e.at < WORKING_FOR_MS) n++
  return n
}
