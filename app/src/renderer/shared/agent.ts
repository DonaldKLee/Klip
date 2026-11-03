/**
 * Which agent CLI a helper runs on, in words. Every helper is Klip whatever its agent, so
 * the agent has to be said: on the name tag, the identity strip and the helper tabs.
 */

import type { AppSnapshot, SessionView } from '@shared/ipc'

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

/** One word for tight spots like the desktop name tag: "Kiro", "Claude" or "Codex". */
export function agentShort(snap: AppSnapshot, s: SessionView): string | null {
  return agentName(snap, s)?.split(' ')[0] ?? null
}
