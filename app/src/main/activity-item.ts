import type { ActivityItem } from '@shared/ipc'
import type { Verdict } from '@shared/policy'
import type { InboundMessage } from '@shared/protocol'

/**
 * The audit-log entry for an action request. It is built from the action and the verdict only:
 * the request's `preview` (the text a `type` action will type) is not a parameter, so it can
 * never reach the activity list or the database (security rule 8). The action keeps the text's length.
 */
export function newActivityItem(
  msg: Pick<Extract<InboundMessage, { type: 'action.request' }>, 'id' | 'action'>,
  verdict: Verdict,
  who: { sessionId: string; taskId?: string; taskTitle?: string },
  at: number,
): ActivityItem {
  return {
    id: msg.id,
    sessionId: who.sessionId,
    taskId: who.taskId,
    taskTitle: who.taskTitle,
    at,
    action: msg.action,
    decision: verdict.decision,
    rule: verdict.rule,
    reason: verdict.reason,
    status: 'pending',
    summary: '',
  }
}
