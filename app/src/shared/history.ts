/**
 * History: finished tasks across all agents, newest first. Pure types and helpers; the rows
 * come from the store (main/history.ts) and carry only what a receipt carries, never typed text.
 */

import type { LookId } from './ghosts'
import type { TaskReceipt } from './receipt'

export interface HistoryTask {
  taskId: string
  sessionId: string
  /** Name and look at read time; null when the agent no longer exists. */
  agent: { name: string; look: LookId } | null
  title: string
  /** The chat the task ran in, or null when that chat was deleted. */
  chatId: string | null
  startedAt: number
  receipt: TaskReceipt
}

export interface HistoryPage {
  tasks: HistoryTask[]
  /** Pass as `before` for the next page; null when there are no earlier tasks. */
  nextBefore: number | null
}

export interface HistoryFilter {
  sessionId?: string
  skippedOnly?: boolean
  /** Only tasks that started before this time (ms). */
  before?: number
  limit?: number
}

export const HISTORY_PAGE = 30
export const HISTORY_MAX_PAGE = 50
export const HISTORY_KEEP_DAYS = 90
export const HISTORY_KEEP_ROWS = 5000

/** A filter from the renderer, checked field by field. Anything off yields null (the call is refused whole). */
export function parseHistoryFilter(v: unknown): Required<Pick<HistoryFilter, 'limit'>> & HistoryFilter | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null
  const o = v as Record<string, unknown>
  const out: HistoryFilter & { limit: number } = { limit: HISTORY_PAGE }
  if (o.limit !== undefined) {
    if (typeof o.limit !== 'number' || !Number.isInteger(o.limit) || o.limit < 1 || o.limit > HISTORY_MAX_PAGE) return null
    out.limit = o.limit
  }
  if (o.before !== undefined) {
    if (typeof o.before !== 'number' || !Number.isInteger(o.before) || o.before < 1) return null
    out.before = o.before
  }
  if (o.sessionId !== undefined) {
    if (typeof o.sessionId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(o.sessionId)) return null
    out.sessionId = o.sessionId
  }
  if (o.skippedOnly !== undefined) {
    if (typeof o.skippedOnly !== 'boolean') return null
    out.skippedOnly = o.skippedOnly
  }
  return out
}

const startOfDay = (t: number): number => {
  const d = new Date(t)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** 'Today', 'Yesterday', or 'Mon, Nov 9'. */
export function dayHeading(at: number, now: number): string {
  const today = startOfDay(now)
  const day = startOfDay(at)
  if (day === today) return 'Today'
  const y = new Date(today)
  y.setDate(y.getDate() - 1)
  if (day === y.getTime()) return 'Yesterday'
  return new Date(at).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
}

/** Consecutive tasks under one heading, in the order given. */
export function groupByDay<T extends { startedAt: number }>(tasks: readonly T[], now: number): Array<{ heading: string; tasks: T[] }> {
  const out: Array<{ heading: string; tasks: T[] }> = []
  for (const t of tasks) {
    const heading = dayHeading(t.startedAt, now)
    const last = out[out.length - 1]
    if (last && last.heading === heading) last.tasks.push(t)
    else out.push({ heading, tasks: [t] })
  }
  return out
}
