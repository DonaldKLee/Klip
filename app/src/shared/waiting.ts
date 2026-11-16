/**
 * Another agent is waiting for an answer. The panel and the quick bar show a banner for the one
 * whose approval expires first, so a question from an agent you are not looking at does not
 * run out its 60 seconds unseen. The banner never carries Approve: a yes is given only on the
 * full card, where the reason and the preview are visible.
 */

import type { LookId } from './ghosts'
import type { ApprovalRequest, SessionView } from './ipc'

export interface Waiting {
  sessionId: string
  name: string
  look: LookId
  approval: ApprovalRequest
  /** How many other agents, besides this one, are also waiting. */
  others: number
}

export function waitingElsewhere(sessions: readonly Pick<SessionView, 'id' | 'name' | 'look' | 'approval'>[], selectedId: string | null): Waiting | null {
  const waiting = sessions.filter((s): s is typeof s & { approval: ApprovalRequest } => s.id !== selectedId && s.approval !== null)
  if (waiting.length === 0) return null
  const first = [...waiting].sort((a, b) => a.approval.expiresAt - b.approval.expiresAt)[0]!
  return { sessionId: first.id, name: first.name, look: first.look, approval: first.approval, others: waiting.length - 1 }
}
