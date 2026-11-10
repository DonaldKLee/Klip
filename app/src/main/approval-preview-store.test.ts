import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import fc from 'fast-check'
import { afterEach, describe, expect, it } from 'vitest'
import { DEFAULT_POLICY, evaluate, type PolicyContext } from '@shared/policy'
import { approvalPreview } from '@shared/approval-preview'
import { parseLine } from '@shared/protocol'
import { newActivityItem } from './activity-item'
import { Approvals } from './approvals'
import { Store } from './store'

// Security rule 8: typed text is shown on the approval card and never written down.
const dirs: string[] = []
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

const ctx: PolicyContext = {
  taskActive: true,
  actionsThisTask: 0,
  taskStartedAt: 0,
  now: 1,
  consecutiveErrors: 0,
  sendsThisTask: 0,
  selfPids: [],
  mode: 'ask_every',
  desktopBusy: false,
}

describe('typed text never reaches the store or the log', () => {
  it('for any text, after the whole request path, no stored byte holds it', async () => {
    await fc.assert(
      fc.asyncProperty(fc.stringMatching(/^[A-Za-z0-9]{12,40}$/), async (secret) => {
        const dir = mkdtempSync(join(tmpdir(), 'kirogo-preview-'))
        dirs.push(dir)
        const file = join(dir, 'kirogo.db')
        const store = new Store(file)
        const logged: string[] = []
        const approvals = new Approvals(() => {})

        const line = JSON.stringify({ type: 'action.request', id: 'r1', action: { kind: 'type', app: null, target: null, textLength: secret.length, hasNewline: false }, preview: secret })
        const parsed = parseLine(line)
        expect(parsed.ok).toBe(true)
        if (!parsed.ok || parsed.value.type !== 'action.request') return
        const msg = parsed.value

        const verdict = evaluate(msg.action, DEFAULT_POLICY, ctx)
        expect(verdict.decision).toBe('ask')
        const item = newActivityItem(msg, verdict, { sessionId: 's1', taskId: 't1', taskTitle: 'Task' }, 1)
        store.saveAction(item)
        logged.push(JSON.stringify(item))

        const outcome = approvals.request(msg.id, msg.action, verdict.reason, approvalPreview(msg.action, verdict, msg.preview))
        expect(approvals.current?.preview).toBe(secret) // the card has it
        approvals.resolve(msg.id, true)
        await outcome
        store.saveAction({ ...item, status: 'running' })
        store.close()

        expect(logged.join('\n')).not.toContain(secret)
        for (const f of readdirSync(dir)) expect(readFileSync(join(dir, f)).includes(secret)).toBe(false)
        expect(approvals.current).toBeNull()
      }),
      { numRuns: 25 },
    )
  })
})
