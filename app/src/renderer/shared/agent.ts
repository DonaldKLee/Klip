/**
 * Which agent CLI a helper runs on, in words. Every helper is Klip whatever its agent, so
 * the agent has to be said: on the identity strip, the helper tabs, and the cards it
 * asks in (with its model, when one is picked). The desktop ghost stays unlabeled.
 */

import type { AppSnapshot, SessionView } from '@shared/ipc'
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
