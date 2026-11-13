/**
 * Which agent CLI a helper runs on, in words. Every helper is Klip whatever its agent, so
 * the agent has to be said: on the identity strip, the helper tabs, and the cards it
 * asks in (with its model, when one is picked). The desktop ghost stays unlabeled.
 */

import type { AppSnapshot, BackendId, SessionView } from '@shared/ipc'
import { usedNow } from '@shared/usage'
import { modelName, whoLine } from '@shared/models'

/** The helper's own agent, or the default from Settings when it follows that. */
export function agentOf(snap: AppSnapshot, s: SessionView) {
  return s.backend ?? snap.setup.selected
}

/** "Kiro", "Claude Code" or "Codex"; null before any agent CLI is set up. */
export function agentName(snap: AppSnapshot, s: SessionView): string | null {
  const id = agentOf(snap, s)
  const b = id ? snap.setup.backends.find((x) => x.id === id) : undefined
  return b ? b.name.replace(/ CLI$/, '') : null
}

/** The model this helper picked for its agent, by name; null when it uses the agent's default. */
export function helperModel(snap: AppSnapshot, s: SessionView): string | null {
  const id = agentOf(snap, s)
  if (!id || !s.model || s.model.agent !== id) return null
  return modelName(s.model, snap.models[id] ?? null)
}

/** Who a bubble is from, said in full: "Wisp · Claude Code · Sonnet". */
export function helperWho(snap: AppSnapshot, s: SessionView): string {
  return whoLine(s.name, agentName(snap, s), helperModel(snap, s))
}

/** Below this much left (percent), an agent counts as out: a task would stop part way. */
export const OUT_BELOW_LEFT = 1

/** True when this agent's limit is used up right now, so a task can't start. */
export function isOut(snap: AppSnapshot, id: BackendId | null, now: number): boolean {
  if (!id) return false
  const used = usedNow(snap.usage?.[id], now)
  return used !== null && 100 - used < OUT_BELOW_LEFT
}

/**
 * Another agent app that is set up and has room, for "Use … instead": the one with the most
 * left, and one with no limit reported only if none says it has some.
 */
export function roomyAlternative(snap: AppSnapshot, current: BackendId | null, now: number): { id: BackendId; name: string } | null {
  const ready = snap.setup.backends.filter((b) => b.id !== current && b.installed && !b.problem)
  const scored = ready
    .map((b) => ({ b, used: usedNow(snap.usage?.[b.id], now) }))
    .filter((x) => x.used === null || 100 - x.used >= 10)
    .sort((a, c) => (a.used ?? 101) - (c.used ?? 101))
  const pick = scored[0]?.b
  return pick ? { id: pick.id, name: pick.name.replace(/ CLI$/, '') } : null
}
