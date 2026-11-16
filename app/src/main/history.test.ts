import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { ActivityItem } from '@shared/ipc'
import { newActivityItem } from './activity-item'
import { finishReceipt, historyPage, taskOutcome, type EndedTask } from './history'
import { Store } from './store'

const dirs: string[] = []
const tempStore = () => {
  const d = mkdtempSync(join(tmpdir(), 'klip-hist-'))
  dirs.push(d)
  return new Store(join(d, 'k.db'))
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

const item = (n: number, over: Partial<ActivityItem> = {}): ActivityItem =>
  ({ id: `i${n}`, sessionId: 's1', at: 100 + n, action: { kind: 'wait' }, decision: 'allow', rule: 'r', reason: '', status: 'ok', summary: '', taskId: 't1', taskTitle: 'Do it', ...over }) as ActivityItem
const ended = (over: Partial<EndedTask> = {}): EndedTask => ({ id: 't1', title: 'Do it', sessionId: 's1', chatId: 'c1', startedAt: 100, plan: null, offRecord: false, aborted: false, result: 'ok', ...over })

describe('taskOutcome', () => {
  it('maps how a turn ended', () => {
    expect(taskOutcome({ aborted: false, result: 'ok' }, [item(1)])).toBe('done')
    expect(taskOutcome({ aborted: true, result: 'ok' }, [item(1)])).toBe('stopped')
    expect(taskOutcome({ aborted: false, result: 'cancelled' }, [])).toBe('stopped')
    expect(taskOutcome({ aborted: false, result: 'error' }, [item(1)])).toBe('failed')
  })
  it('calls a task that ended on a limit denial a limit', () => {
    expect(taskOutcome({ aborted: false, result: 'ok' }, [item(1), item(2, { status: 'denied', rule: 'limit_actions' })])).toBe('limit')
    expect(taskOutcome({ aborted: false, result: 'ok' }, [item(1, { status: 'denied', rule: 'blocked_app' })])).toBe('done')
  })
})

describe('finishReceipt', () => {
  it('stores a finished task and returns its receipt', () => {
    const store = tempStore()
    const r = finishReceipt(store, [item(1), item(2, { status: 'declined', summary: 'You declined.' })], ended(), 5000)
    expect(r?.counts.steps).toBe(2)
    const rows = store.tasks({ limit: 5 })
    expect(rows).toHaveLength(1)
    expect(rows[0]!.skipped).toBe(1)
    expect(rows[0]!.title).toBe('Do it')
    store.close()
  })
  it('does nothing for an incognito task or a task with no desktop request', () => {
    const store = tempStore()
    expect(finishReceipt(store, [item(1)], ended({ offRecord: true }), 5000)).toBeNull()
    expect(finishReceipt(store, [], ended(), 5000)).toBeNull()
    expect(store.tasks({ limit: 5 })).toEqual([])
    store.close()
  })
})

describe('typed text never reaches History (security rule 8)', () => {
  it('a type request with its preview leaves only the length in the database and the receipt', () => {
    const d = mkdtempSync(join(tmpdir(), 'klip-hist-'))
    dirs.push(d)
    const store = new Store(join(d, 'k.db'))
    const secret = 'hunter2-SECRET-typed-words'
    const msg = {
      type: 'action.request' as const,
      id: 'ty1',
      preview: secret,
      action: { kind: 'type', app: { name: 'Safari', bundleId: 'com.apple.Safari', pid: 9 }, target: { role: 'AXTextField', label: 'Amount', secure: false }, textLength: secret.length, hasNewline: false } as ActivityItem['action'],
    }
    const it1 = { ...newActivityItem(msg, { decision: 'allow', rule: 'type', reason: '' }, { sessionId: 's1', taskId: 't1', taskTitle: 'Do it' }, 101), status: 'ok' as const, summary: `typed ${secret.length} characters` }
    store.saveAction(it1)
    const r = finishReceipt(store, [it1], ended(), 5000)
    expect(JSON.stringify(r)).not.toContain(secret)
    expect(JSON.stringify(r)).toContain(String(secret.length))
    store.close()
    for (const f of readdirSync(d)) expect(readFileSync(join(d, f)).includes(secret), f).toBe(false)
  })
})

describe('historyPage', () => {
  it('reports whether an earlier page exists and names live agents only', () => {
    const store = tempStore()
    for (let i = 1; i <= 3; i++) finishReceipt(store, [item(i, { taskId: `t${i}` })], ended({ id: `t${i}`, startedAt: 100 * i }), 1000 * i)
    const first = historyPage(store, { limit: 2 }, (id) => (id === 's1' ? { name: 'Wisp', look: 'mist' } : null))
    expect(first.tasks.map((t) => t.taskId)).toEqual(['t3', 't2'])
    expect(first.tasks[0]!.agent).toEqual({ name: 'Wisp', look: 'mist' })
    expect(first.nextBefore).toBe(200)
    const second = historyPage(store, { limit: 2, before: first.nextBefore! }, () => null)
    expect(second.tasks.map((t) => t.taskId)).toEqual(['t1'])
    expect(second.tasks[0]!.agent).toBeNull()
    expect(second.nextBefore).toBeNull()
    store.close()
  })
})
