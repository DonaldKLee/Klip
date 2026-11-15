/**
 * The agent's plan, shown as a checklist. It comes from the agent (over the bridge), so every
 * field is checked and a plan that fails any check is dropped whole: it is never half shown.
 * A plan is display only. Nothing in it grants or changes what an action may do (security rule 3).
 */

export const PLAN_STATUSES = ['pending', 'doing', 'done', 'skipped', 'blocked'] as const
export type PlanStatus = (typeof PLAN_STATUSES)[number]

export const PLAN_LIMITS = { steps: 12, step: 140, goal: 200, doneWhen: 200 } as const

export interface PlanStep {
  text: string
  status: PlanStatus
}

export interface PlanView {
  goal: string
  doneWhen: string
  steps: PlanStep[]
  revision: number
}

function text(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null
  const t = v.trim()
  return t.length > 0 && t.length <= max ? t : null
}

/** The plan, or null when anything about it is wrong. */
export function parsePlan(v: unknown): PlanView | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null
  const o = v as Record<string, unknown>
  const goal = text(o.goal, PLAN_LIMITS.goal)
  const doneWhen = text(o.doneWhen, PLAN_LIMITS.doneWhen)
  if (goal === null || doneWhen === null) return null
  if (!Array.isArray(o.steps) || o.steps.length < 1 || o.steps.length > PLAN_LIMITS.steps) return null
  const steps: PlanStep[] = []
  for (const s of o.steps) {
    if (typeof s !== 'object' || s === null || Array.isArray(s)) return null
    const r = s as Record<string, unknown>
    const t = text(r.text, PLAN_LIMITS.step)
    if (t === null || typeof r.status !== 'string' || !(PLAN_STATUSES as readonly string[]).includes(r.status)) return null
    steps.push({ text: t, status: r.status as PlanStatus })
  }
  const revision = typeof o.revision === 'number' && Number.isInteger(o.revision) && o.revision >= 1 && o.revision <= 10_000 ? o.revision : 1
  return { goal, doneWhen, steps, revision }
}

/** "2 of 5 done" for the checklist's heading. */
export function planProgress(p: PlanView): { done: number; total: number } {
  return { done: p.steps.filter((s) => s.status === 'done' || s.status === 'skipped').length, total: p.steps.length }
}
