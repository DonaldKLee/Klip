/**
 * The receipt of a finished task: what the agent did, built only from the audit rows
 * (`ActivityItem`), so every step comes from a real bridge event. The agent's plan is kept as
 * its intent and labeled so. Typed text never appears: `stepOf` shows a length only.
 */

import type { ActivityItem } from './ipc'
import { stepOf, type StepState, type StepView } from './steps'

export const TASK_OUTCOMES = ['done', 'stopped', 'failed', 'limit'] as const
export type TaskOutcome = (typeof TASK_OUTCOMES)[number]

export interface ReceiptCounts {
  steps: number
  approved: number
  declined: number
  expired: number
  blocked: number
  failed: number
}

/** A step, plus how it was decided when that matters ("approved by you", "you declined", the policy's reason). */
export interface ReceiptStep extends StepView {
  note?: string
}

export interface ReceiptPlan {
  goal: string
  doneWhen: string
}

export interface TaskReceipt {
  taskId: string
  outcome: TaskOutcome
  startedAt: number
  endedAt: number
  counts: ReceiptCounts
  /** At most MAX_RECEIPT_STEPS, oldest first. `more` says earlier ones were cut. */
  steps: ReceiptStep[]
  more: boolean
  /** The agent's plan, as intent only. Null when it wrote none. */
  plan: ReceiptPlan | null
}

export const MAX_RECEIPT_STEPS = 60
const MAX_TEXT = 400

const READ_ONLY = new Set<ActivityItem['action']['kind']>(['observe', 'read_page', 'read_document', 'watch', 'wait'])

export function isExpired(item: ActivityItem): boolean {
  return item.status === 'declined' && (item.outcome === 'expired' || item.summary.startsWith('No answer'))
}

function counts(items: readonly ActivityItem[]): ReceiptCounts {
  const c: ReceiptCounts = { steps: items.length, approved: 0, declined: 0, expired: 0, blocked: 0, failed: 0 }
  for (const i of items) {
    if (i.status === 'declined') {
      if (isExpired(i)) c.expired++
      else c.declined++
    } else if (i.status === 'denied') c.blocked++
    else {
      if (i.status === 'failed') c.failed++
      if (i.decision === 'ask' && (i.status === 'ok' || i.status === 'running' || i.status === 'failed')) c.approved++
    }
  }
  return c
}

function noteOf(i: ActivityItem): string | undefined {
  if (i.rule.startsWith('task_allow:')) return 'Allowed for this task'
  if (i.status === 'declined') return isExpired(i) ? 'No answer in 60 seconds' : 'You declined'
  if (i.status === 'denied') return i.reason ? `Blocked: ${i.reason}` : 'Blocked'
  if (i.decision === 'ask' && (i.status === 'ok' || i.status === 'failed')) return 'Approved by you'
  return undefined
}

/** "Declined: pressed Return" and "Not allowed: clicked “Delete”" lose their prefix: "Pressed Return". */
function plainStep(text: string): string {
  const t = text.replace(/^(Declined|Not allowed): /, '')
  return t.charAt(0).toUpperCase() + t.slice(1)
}

/** Consecutive looks at the same thing become one line: "Looked at Safari (3 times)". */
function mergeLooks(items: readonly ActivityItem[]): ReceiptStep[] {
  const out: ReceiptStep[] = []
  let run: { step: ReceiptStep; n: number } | null = null
  const flush = () => {
    if (run && run.n > 1) run.step.text = `${run.step.text} (${run.n} times)`
    run = null
  }
  for (const i of items) {
    const v = stepOf(i)
    const note = noteOf(i)
    // A step that did not happen says why in its note, so its text does not also say "Declined:" or "Not allowed:".
    const text = note && (i.status === 'declined' || i.status === 'denied') ? plainStep(v.text) : v.text
    const step: ReceiptStep = { ...v, text, ...(note ? { note } : {}) }
    const mergeable = READ_ONLY.has(i.action.kind) && i.status === 'ok'
    if (mergeable && run && run.step.text === v.text) {
      run.n++
      continue
    }
    flush()
    out.push(step)
    if (mergeable) run = { step, n: 1 }
  }
  flush()
  return out
}

export function buildReceipt(
  items: readonly ActivityItem[],
  task: { id: string; startedAt: number; endedAt: number; outcome: TaskOutcome; plan: ReceiptPlan | null },
): TaskReceipt | null {
  const mine = items.filter((i) => i.taskId === task.id).sort((a, b) => a.at - b.at)
  if (mine.length === 0) return null
  const steps = mergeLooks(mine)
  return {
    taskId: task.id,
    outcome: task.outcome,
    startedAt: task.startedAt,
    endedAt: Math.max(task.endedAt, task.startedAt),
    counts: counts(mine),
    steps: steps.slice(-MAX_RECEIPT_STEPS),
    more: steps.length > MAX_RECEIPT_STEPS,
    plan: task.plan,
  }
}

/** "8 s", "1 min 20 s", "12 min". */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  if (total < 60) return `${total} s`
  const m = Math.floor(total / 60)
  const s = total % 60
  return m >= 10 || s === 0 ? `${m} min` : `${m} min ${s} s`
}

const OUTCOME_WORDS: Record<TaskOutcome, string> = { done: 'Done', stopped: 'Stopped', failed: 'Stopped with an error', limit: 'Stopped at a limit' }

export function outcomeWord(o: TaskOutcome): string {
  return OUTCOME_WORDS[o]
}

/** "Done · 14 steps · 1 min 20 s · 2 approved · 1 declined". */
export function receiptHeadline(r: TaskReceipt): string {
  const c = r.counts
  const parts = [OUTCOME_WORDS[r.outcome], `${c.steps} step${c.steps === 1 ? '' : 's'}`, formatDuration(r.endedAt - r.startedAt)]
  if (c.approved) parts.push(`${c.approved} approved`)
  if (c.declined) parts.push(`${c.declined} declined`)
  if (c.expired) parts.push(`${c.expired} expired`)
  if (c.blocked) parts.push(`${c.blocked} blocked`)
  return parts.join(' · ')
}

export function hasSkipped(r: TaskReceipt): boolean {
  return r.counts.declined + r.counts.expired + r.counts.blocked > 0
}

// ---- strict parse ----------------------------------------------------------

const STATES: readonly StepState[] = ['done', 'doing', 'waiting', 'failed']

function rec(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null
}
function str(v: unknown, max = MAX_TEXT): string | null {
  return typeof v === 'string' && v.length <= max ? v : null
}
function count(v: unknown): number | null {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 1_000_000 ? v : null
}
function time(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null
}

/** A receipt from storage, or null when anything about it is off. Never half-applied. */
export function parseReceipt(v: unknown): TaskReceipt | null {
  const o = rec(v)
  if (!o) return null
  const taskId = str(o.taskId, 200)
  const startedAt = time(o.startedAt)
  const endedAt = time(o.endedAt)
  if (!taskId || startedAt === null || endedAt === null || typeof o.outcome !== 'string' || !(TASK_OUTCOMES as readonly string[]).includes(o.outcome) || typeof o.more !== 'boolean') return null
  const c = rec(o.counts)
  if (!c) return null
  const cs = [c.steps, c.approved, c.declined, c.expired, c.blocked, c.failed].map(count)
  if (cs.some((n) => n === null)) return null
  if (!Array.isArray(o.steps) || o.steps.length > MAX_RECEIPT_STEPS) return null
  const steps: ReceiptStep[] = []
  for (const s of o.steps) {
    const r = rec(s)
    const id = r && str(r.id, 200)
    const text = r && str(r.text)
    if (!r || !id || text === null || typeof r.state !== 'string' || !(STATES as readonly string[]).includes(r.state)) return null
    if (r.note !== undefined && str(r.note) === null) return null
    steps.push({ id, text, state: r.state as StepState, ...(r.note !== undefined ? { note: r.note as string } : {}) })
  }
  let plan: ReceiptPlan | null = null
  if (o.plan !== null && o.plan !== undefined) {
    const p = rec(o.plan)
    const goal = p && str(p.goal)
    const doneWhen = p && str(p.doneWhen)
    if (!goal || !doneWhen) return null
    plan = { goal, doneWhen }
  }
  const [steps_, approved, declined, expired, blocked, failed] = cs as number[]
  return {
    taskId,
    outcome: o.outcome as TaskOutcome,
    startedAt,
    endedAt,
    counts: { steps: steps_!, approved: approved!, declined: declined!, expired: expired!, blocked: blocked!, failed: failed! },
    steps,
    more: o.more,
    plan,
  }
}
