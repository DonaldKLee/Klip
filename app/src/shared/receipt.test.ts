import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { ActivityItem } from './ipc'
import { buildReceipt, formatDuration, hasSkipped, MAX_RECEIPT_STEPS, parseReceipt, receiptHeadline, type TaskReceipt } from './receipt'

const STATUSES: ActivityItem['status'][] = ['pending', 'running', 'ok', 'failed', 'denied', 'declined']

const item = (n: number, status: ActivityItem['status'], over: Partial<ActivityItem> = {}, taskId = 't1'): ActivityItem => ({
  id: `i${n}`,
  sessionId: 's',
  at: 1000 + n,
  action: { kind: 'click', target: { label: 'Go', x: 1, y: 1 } } as unknown as ActivityItem['action'],
  decision: 'allow',
  rule: 'r',
  reason: '',
  status,
  summary: '',
  taskId,
  ...over,
})
const look = (n: number, status: ActivityItem['status'] = 'ok') => item(n, status, { action: { kind: 'observe', app: { name: 'Safari', bundleId: 'x' } } as unknown as ActivityItem['action'] })
const task = { id: 't1', startedAt: 1000, endedAt: 81_000, outcome: 'done' as const, plan: null }

const itemArb = fc.record({ n: fc.integer({ min: 0, max: 500 }), status: fc.constantFrom(...STATUSES), ask: fc.boolean() }).map(({ n, status, ask }) => item(n, status, { decision: ask ? 'ask' : 'allow' }))

describe('formatDuration', () => {
  it('uses short plain forms', () => {
    expect(formatDuration(0)).toBe('0 s')
    expect(formatDuration(59_999)).toBe('59 s')
    expect(formatDuration(60_000)).toBe('1 min')
    expect(formatDuration(61_000)).toBe('1 min 1 s')
    expect(formatDuration(80_000)).toBe('1 min 20 s')
    expect(formatDuration(12 * 60_000 + 30_000)).toBe('12 min')
  })
})

describe('buildReceipt', () => {
  it('is null for a task with no steps', () => {
    expect(buildReceipt([], task)).toBeNull()
    expect(buildReceipt([item(1, 'ok', {}, 'other')], task)).toBeNull()
  })
  it('writes the headline with approved, declined, expired and blocked counts', () => {
    const items = [item(1, 'ok', { decision: 'ask' }), item(2, 'ok', { decision: 'ask' }), item(3, 'declined', { summary: 'You declined.' }), item(4, 'declined', { summary: 'No answer within 60 seconds.' }), item(5, 'denied', { reason: 'Off-limits.' })]
    const r = buildReceipt(items, task)!
    expect(receiptHeadline(r)).toBe('Done · 5 steps · 1 min 20 s · 2 approved · 1 declined · 1 expired · 1 blocked')
    expect(hasSkipped(r)).toBe(true)
  })
  it('states why a step did not happen', () => {
    const r = buildReceipt([item(1, 'declined', { summary: 'You declined.' }), item(2, 'denied', { reason: 'That app is off-limits.' })], task)!
    expect(r.steps[0]!.note).toBe('You declined')
    expect(r.steps.map((x) => x.text).join(' ')).not.toMatch(/Declined:|Not allowed:/)
    expect(r.steps[1]!.note).toBe('Blocked: That app is off-limits.')
  })
  it('merges consecutive looks into one line', () => {
    const r = buildReceipt([look(1), look(2), look(3), item(4, 'ok')], task)!
    expect(r.steps.map((s) => s.text)).toEqual(['Looked at Safari (3 times)', 'Clicked “Go”'])
    expect(r.counts.steps).toBe(4)
  })
  it('never shows typed text, only its length', () => {
    const typed = item(1, 'ok', { action: { kind: 'type', textLength: 6, text: 'hunter2' } as unknown as unknown as ActivityItem['action'] })
    expect(JSON.stringify(buildReceipt([typed], task))).not.toContain('hunter2')
  })
  it('caps the steps and says earlier ones were cut', () => {
    const many = Array.from({ length: MAX_RECEIPT_STEPS + 5 }, (_, i) => item(i, i % 2 ? 'ok' : 'failed'))
    const r = buildReceipt(many, task)!
    expect(r.steps).toHaveLength(MAX_RECEIPT_STEPS)
    expect(r.more).toBe(true)
  })

  it('property: counts.steps is the number of items of the task, in any order', () => {
    fc.assert(fc.property(fc.array(itemArb, { minLength: 1, maxLength: 40 }), (items) => {
      const r = buildReceipt([...items].reverse(), task)!
      expect(r.counts.steps).toBe(items.length)
    }))
  })
  it('property: a denied or declined item never renders as done', () => {
    fc.assert(fc.property(fc.array(itemArb, { minLength: 1, maxLength: 40 }), (items) => {
      const r = buildReceipt(items, task)!
      const skipped = items.filter((i) => i.status === 'denied' || i.status === 'declined').length
      expect(r.steps.filter((s) => s.state === 'done').length).toBeLessThanOrEqual(items.length - skipped)
    }))
  })
  it('property: items of other tasks change nothing', () => {
    fc.assert(fc.property(fc.array(itemArb, { minLength: 1, maxLength: 20 }), fc.array(itemArb, { maxLength: 20 }), (mine, others) => {
      const foreign = others.map((o) => ({ ...o, id: `x${o.id}`, taskId: 't2' }))
      expect(buildReceipt([...mine, ...foreign], task)).toEqual(buildReceipt(mine, task))
    }))
  })
  it('property: hasSkipped is true exactly when declined, expired or blocked is above zero', () => {
    fc.assert(fc.property(fc.array(itemArb, { minLength: 1, maxLength: 30 }), (items) => {
      const r = buildReceipt(items, task)!
      expect(hasSkipped(r)).toBe(items.some((i) => i.status === 'declined' || i.status === 'denied'))
    }))
  })
  it('property: parseReceipt round-trips through JSON', () => {
    fc.assert(fc.property(fc.array(itemArb, { minLength: 1, maxLength: 30 }), fc.boolean(), (items, withPlan) => {
      const r = buildReceipt(items, { ...task, plan: withPlan ? { goal: 'g', doneWhen: 'd' } : null })!
      expect(parseReceipt(JSON.parse(JSON.stringify(r)))).toEqual(r)
    }))
  })
  it('property: parseReceipt rejects what is not a receipt', () => {
    fc.assert(fc.property(fc.anything(), (v) => {
      const r = parseReceipt(v)
      if (r !== null) expect(parseReceipt(JSON.parse(JSON.stringify(r)))).toEqual(r)
    }))
    const good = buildReceipt([item(1, 'ok')], task) as TaskReceipt
    expect(parseReceipt({ ...good, outcome: 'weird' })).toBeNull()
    expect(parseReceipt({ ...good, counts: { ...good.counts, steps: -1 } })).toBeNull()
    expect(parseReceipt({ ...good, steps: [{ id: 'a', text: 'x', state: 'nope' }] })).toBeNull()
  })
})
