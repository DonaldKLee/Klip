import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { parseInbound } from './protocol'
import { PLAN_LIMITS, PLAN_STATUSES, parsePlan, planProgress } from './plan'

const step = fc.record({ text: fc.string({ minLength: 1, maxLength: PLAN_LIMITS.step }).filter((s) => s.trim() !== ''), status: fc.constantFrom(...PLAN_STATUSES) })
const plan = fc.record({
  goal: fc.string({ minLength: 1, maxLength: PLAN_LIMITS.goal }).filter((s) => s.trim() !== ''),
  doneWhen: fc.string({ minLength: 1, maxLength: PLAN_LIMITS.doneWhen }).filter((s) => s.trim() !== ''),
  steps: fc.array(step, { minLength: 1, maxLength: PLAN_LIMITS.steps }),
  revision: fc.integer({ min: 1, max: 50 }),
})

describe('the agent’s plan', () => {
  it('a valid plan is kept, with only the checked fields', () => {
    fc.assert(
      fc.property(plan, (p) => {
        const r = parsePlan({ ...p, extra: 'x' })
        expect(r).not.toBeNull()
        expect(Object.keys(r!).sort()).toEqual(['doneWhen', 'goal', 'revision', 'steps'])
        expect(r!.steps).toHaveLength(p.steps.length)
      }),
    )
  })

  it('any single broken field drops the whole plan, never part of it', () => {
    fc.assert(
      fc.property(plan, fc.constantFrom('goal', 'doneWhen', 'steps', 'status', 'text', 'toomany'), (p, broken) => {
        const bad: Record<string, unknown> = JSON.parse(JSON.stringify(p))
        if (broken === 'goal') bad.goal = ''
        if (broken === 'doneWhen') bad.doneWhen = 42
        if (broken === 'steps') bad.steps = []
        if (broken === 'status') (bad.steps as Array<Record<string, unknown>>)[0]!.status = 'finished'
        if (broken === 'text') (bad.steps as Array<Record<string, unknown>>)[0]!.text = 'x'.repeat(PLAN_LIMITS.step + 1)
        if (broken === 'toomany') bad.steps = Array.from({ length: PLAN_LIMITS.steps + 1 }, () => ({ text: 'a', status: 'pending' }))
        expect(parsePlan(bad)).toBeNull()
        expect(parseInbound({ type: 'plan.update', plan: bad }).ok).toBe(false)
      }),
    )
  })

  it('arrives over the bridge only when it is valid, and not as anything else', () => {
    fc.assert(
      fc.property(plan, (p) => {
        const r = parseInbound({ type: 'plan.update', plan: p })
        expect(r.ok && r.value.type === 'plan.update').toBe(true)
      }),
    )
    expect(parseInbound({ type: 'plan.update' }).ok).toBe(false)
    expect(parseInbound({ type: 'plan.update', plan: 'do it' }).ok).toBe(false)
  })

  it('counts done and skipped steps as finished', () => {
    const p = parsePlan({ goal: 'g', doneWhen: 'd', steps: [{ text: 'a', status: 'done' }, { text: 'b', status: 'skipped' }, { text: 'c', status: 'doing' }, { text: 'd', status: 'blocked' }] })!
    expect(planProgress(p)).toEqual({ done: 2, total: 4 })
  })
})
