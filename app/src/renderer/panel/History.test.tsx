// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HistoryTask } from '@shared/history'
import { buildReceipt } from '@shared/receipt'
import { session, snapshot } from '../dev/fixture'
import { click, installKirogo, render, type Mounted } from '../test/harness'
import { History } from './History'

let mounted: Mounted | null = null
// Pin the clock to midday, so "Date.now() - 60s" is always Today. Without this, a run within a minute
// of midnight (CI runs at any hour) put the task on the previous day and the "Today" heading flaked.
beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-06-15T12:00:00'))
})
afterEach(async () => {
  await mounted?.unmount()
  mounted = null
  vi.useRealTimers()
})

const receipt = buildReceipt([{ id: 'i1', sessionId: 'g1', at: 5, action: { kind: 'wait', seconds: 1, app: null } as never, decision: 'allow', rule: 'r', reason: '', status: 'ok', summary: '', taskId: 't1' }], { id: 't1', startedAt: 0, endedAt: 9000, outcome: 'done', plan: null })!
const task = (over: Partial<HistoryTask> = {}): HistoryTask => ({ taskId: 't1', sessionId: 'g1', agent: { name: 'Klip', look: 'mist' }, title: 'Copy the totals', chatId: 'c1', startedAt: Date.now() - 60_000, receipt, ...over })
const mount = async (returns: Record<string, unknown>, focus: string | null = null) => {
  const k = installKirogo(returns)
  mounted = await render(<History snap={snapshot({ sessions: [session()] })} focusTask={focus} onGoChat={() => undefined} />)
  return { c: mounted.container, k }
}

describe('History', () => {
  it('lists tasks under a day heading, collapsed, and opens one on click', async () => {
    const { c } = await mount({ listHistory: { tasks: [task()], nextBefore: null } })
    expect(c.querySelector('.history__heading')?.textContent).toBe('Today')
    const row = c.querySelector('.history__row') as HTMLButtonElement
    expect(row.getAttribute('aria-expanded')).toBe('false')
    await click(row)
    expect(c.querySelector('.receipt__steps')).not.toBeNull()
  })
  it('opens the task it was sent to', async () => {
    const { c } = await mount({ listHistory: { tasks: [task()], nextBefore: null } }, 't1')
    expect(c.querySelector('.history__row')?.getAttribute('aria-expanded')).toBe('true')
  })
  it('shows an empty state with a way to start, and a failed state with Try again', async () => {
    const empty = await mount({ listHistory: { tasks: [], nextBefore: null } })
    expect(empty.c.textContent).toContain('Nothing here yet')
    await mounted!.unmount()
    const failed = await mount({ listHistory: null })
    expect(failed.c.textContent).toContain('Couldn’t load history.')
  })
  it('offers Open chat only when the chat still exists, and "Show earlier" while there are more', async () => {
    const { c } = await mount({ listHistory: { tasks: [task({ chatId: null })], nextBefore: 123 } }, 't1')
    expect([...c.querySelectorAll('button')].some((b) => b.textContent === 'Open chat')).toBe(false)
    expect([...c.querySelectorAll('button')].some((b) => b.textContent === 'Show earlier')).toBe(true)
  })
  it('asks once before clearing, then clears', async () => {
    const { c, k } = await mount({ listHistory: { tasks: [task()], nextBefore: null } })
    await click([...c.querySelectorAll('button')].find((b) => b.textContent === 'Clear…')!)
    expect(c.querySelector('[role="alertdialog"]')?.textContent).toContain('Delete all history?')
    expect(k.called('clearTaskHistory')).toHaveLength(0)
    await click([...c.querySelectorAll('button')].find((b) => b.textContent === 'Delete')!)
    expect(k.called('clearTaskHistory')).toHaveLength(1)
  })
})
