/**
 * Task receipts and History, kept out of the controller. A receipt is built from the audit
 * rows of one task when it ends; History reads the finished-task rows back, a page at a time.
 * Nothing typed is ever here: steps come from `stepOf`, which shows a length only.
 */

import type { ActivityItem } from '@shared/ipc'
import type { HistoryPage, HistoryTask, HistoryFilter } from '@shared/history'
import type { LookId } from '@shared/ghosts'
import type { PlanView } from '@shared/plan'
import { buildReceipt, hasSkipped, type TaskOutcome, type TaskReceipt } from '@shared/receipt'
import type { Store } from './store'

/** How a turn ended, in the receipt's words. A limit denial as the last step wins over a plain end. */
export function taskOutcome(how: { aborted: boolean; result: 'ok' | 'error' | 'cancelled' }, items: readonly ActivityItem[]): TaskOutcome {
  if (how.aborted || how.result === 'cancelled') return 'stopped'
  const last = [...items].sort((a, b) => a.at - b.at).at(-1)
  if (last && last.status === 'denied' && last.rule.startsWith('limit_')) return 'limit'
  return how.result === 'error' ? 'failed' : 'done'
}

export interface EndedTask {
  id: string
  title: string
  sessionId: string
  chatId: string
  startedAt: number
  plan: PlanView | null | undefined
  offRecord: boolean
  aborted: boolean
  result: 'ok' | 'error' | 'cancelled'
}

/**
 * Build the receipt of a task that just ended and record it for History. Returns null (and
 * stores nothing) for an incognito task or one with no desktop request.
 */
export function finishReceipt(store: Store, activity: readonly ActivityItem[], t: EndedTask, now: number): TaskReceipt | null {
  if (t.offRecord) return null
  const mine = activity.filter((a) => a.taskId === t.id)
  const outcome = taskOutcome({ aborted: t.aborted, result: t.result }, mine)
  const receipt = buildReceipt(mine, { id: t.id, startedAt: t.startedAt, endedAt: now, outcome, plan: t.plan ? { goal: t.plan.goal, doneWhen: t.plan.doneWhen } : null })
  if (!receipt) return null
  store.saveTask({
    id: t.id,
    sessionId: t.sessionId,
    chatId: t.chatId,
    title: mine.find((a) => a.taskTitle)?.taskTitle ?? t.title,
    startedAt: t.startedAt,
    endedAt: now,
    outcome,
    skipped: hasSkipped(receipt) ? receipt.counts.declined + receipt.counts.expired + receipt.counts.blocked : 0,
    receipt,
  })
  return receipt
}

/** One page of History. `agentOf` gives a live agent's name and look, or null when it is gone. */
export function historyPage(store: Store, filter: HistoryFilter & { limit: number }, agentOf: (sessionId: string) => { name: string; look: LookId } | null): HistoryPage {
  // One extra row says whether an earlier page exists.
  const rows = store.tasks({ ...filter, limit: filter.limit + 1 })
  const page = rows.slice(0, filter.limit)
  const tasks: HistoryTask[] = page.map((r) => ({
    taskId: r.id,
    sessionId: r.sessionId,
    agent: agentOf(r.sessionId),
    title: r.title.trim() || 'Untitled task',
    chatId: r.chatExists ? r.chatId : null,
    startedAt: r.startedAt,
    receipt: r.receipt,
  }))
  return { tasks, nextBefore: rows.length > filter.limit && page.length > 0 ? page[page.length - 1]!.startedAt : null }
}
