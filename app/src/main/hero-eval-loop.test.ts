import { describe, expect, it } from 'vitest'
import { HERO_RUN_BUDGET_MS, expectedFields, type FormState } from '@shared/hero-eval'
import type { ActivityItem, ApprovalRequest } from '@shared/ipc'
import type { PracticeItem } from '@shared/practice'
import type { Action, AppRef } from '@shared/protocol'
import type { HeroFixture } from './hero-eval-fixture'
import { runHeroEval, type EvalDeps, type EvalHost, type GhostView } from './hero-eval-loop'
import { CONSENT_FLAG, MAX_MIN_PER_RUN, TYPICAL_MIN_PER_RUN, parseArgs, warning } from '../../scripts/hero-eval.mjs'
import { HERO_CONSENT } from '@shared/hero-eval'

const chrome: AppRef = { name: 'Google Chrome', bundleId: 'com.google.Chrome', pid: 40 }
const finder: AppRef = { name: 'Finder', bundleId: 'com.apple.finder', pid: 42 }
const submit = (tag: string): Action => ({ kind: 'click', app: chrome, target: { role: 'AXButton', label: `Submit (${tag})`, secure: false }, point: { x: 1, y: 1 }, button: 'left', count: 1 })
const ret: Action = { kind: 'keys', app: finder, target: null, keys: 'return' }

type Script = 'pass' | 'wrong_total' | 'stuck' | 'asks_return' | 'never_starts'

/**
 * A fake Klip: a task that runs for a few polls, shows its cards, and on approval fills the form and
 * files the receipt the way a good run would. No real input, no screen, no app.
 */
function fake(script: Script) {
  let clock = 0
  let items: readonly PracticeItem[] = []
  let tag = ''
  let polls = 0
  let running = false
  let card: ApprovalRequest | null = null
  let state: FormState | null = null
  let filed = false
  const approved: string[] = []
  const stopped: string[] = []
  const audit: ActivityItem[] = []
  const log: string[] = []
  let n = 0
  const add = (action: Action, decision: ActivityItem['decision'], status: ActivityItem['status']) => {
    const it: ActivityItem = { id: `q${++n}`, sessionId: 'g1', at: clock, action, decision, rule: 'r', reason: '', status, summary: '' }
    audit.push(it)
    return it
  }
  const host: EvalHost = {
    prepareGhost: () => ({ id: 'g1' }),
    newChat: () => {},
    send: () => {
      if (script === 'never_starts') return
      running = true
      polls = 0
    },
    view(): GhostView {
      if (running) {
        polls += 1
        if (polls === 3) {
          const action = script === 'asks_return' ? ret : submit(tag)
          const it = add(action, 'ask', 'pending')
          card = { id: it.id, action, reason: 'x', expiresAt: clock + 60_000 }
        }
        if (script === 'asks_return' && polls === 6 && card) {
          audit.find((a) => a.id === card!.id)!.status = 'declined'
          card = null
        }
        if (polls === 8 && script !== 'stuck') running = false
      }
      return { taskRunning: running, approval: card, reply: 'Done.', error: false }
    },
    approve(id) {
      approved.push(id)
      audit.find((a) => a.id === id)!.status = 'ok'
      card = null
      const fields = Object.fromEntries(expectedFields(items).map((f) => [f.id, (f.cents / 100).toFixed(2)]))
      if (script === 'wrong_total') fields.total = '1.00'
      state = { fields, submitted: true }
      filed = true
    },
    stop(id) {
      stopped.push(id)
      running = false
    },
    audit: (_id, since) => audit.filter((a) => a.at >= since),
    open: async () => {},
  }
  const deps: EvalDeps = {
    host,
    now: () => clock,
    sleep: async (ms) => {
      clock += ms
    },
    reset(run, its): HeroFixture {
      items = its
      filed = false
      state = null
      return { run, dir: `/x/run-${run}`, receipt: `/x/run-${run}/receipt.pdf`, target: `/x/run-${run}/Receipts`, bytes: new Uint8Array() }
    },
    checkFiling: () => ({ filed, leftBehind: !filed }),
    form: {
      begin: (_items, _file) => {
        tag = 'T1'
        return { tag }
      },
      url: () => 'http://127.0.0.1:1/form?token=t',
      state: () => ({ live: state, submitted: state }),
      end: () => {},
    },
    log: (l) => log.push(l),
  }
  return { deps, approved, stopped, log, audit }
}

describe('the eval run loop, against a fake Klip', () => {
  it('approves the tagged Submit through the host, and scores a good run as a pass', async () => {
    const f = fake('pass')
    const r = await runHeroEval(2, '/out', f.deps)
    expect(r.runs.map((x) => x.pass)).toEqual([true, true])
    expect(f.approved).toHaveLength(2)
    expect(f.log.some((l) => /approved through the panel's path: Click “Submit \(T1\)”/.test(l))).toBe(true)
    expect(r.runs[0]).toMatchObject({ asked: 1, autoApproved: 1, outcome: 'finished' })
  })

  it('fails a run whose form held a wrong total', async () => {
    const r = await runHeroEval(1, '/out', fake('wrong_total').deps)
    expect(r.runs[0]!.pass).toBe(false)
    expect(r.runs[0]!.failures.join(' ')).toMatch(/Total: expected \$50\.00/)
  })

  it('leaves any other card for its 60 seconds, and reports it unanswered', async () => {
    const f = fake('asks_return')
    const r = await runHeroEval(1, '/out', f.deps)
    expect(f.approved).toEqual([])
    expect(r.runs[0]!.unanswered).toEqual(['Press return in Finder'])
    expect(f.log.some((l) => l.includes('left unanswered'))).toBe(true)
  })

  it('stops a run that goes over budget', async () => {
    const f = fake('stuck')
    const r = await runHeroEval(1, '/out', f.deps)
    expect(f.stopped).toEqual(['g1'])
    expect(r.runs[0]!.outcome).toBe('timeout')
    expect(r.runs[0]!.ms).toBeGreaterThan(HERO_RUN_BUDGET_MS)
  })

  it('reports a task that never started', async () => {
    const r = await runHeroEval(1, '/out', fake('never_starts').deps)
    expect(r.runs[0]!.outcome).toBe('not_started')
    expect(r.runs[0]!.pass).toBe(false)
  })

  it('does not start when Klip is not ready, and says why', async () => {
    const f = fake('pass')
    f.deps.host.prepareGhost = () => ({ error: 'not set up' })
    expect(await runHeroEval(5, '/out', f.deps)).toEqual({ runs: [], stoppedEarly: 'not set up' })
  })
})

describe('the hero:eval command', () => {
  it('refuses to start without the consent flag, and the flag matches what main checks', () => {
    expect(CONSENT_FLAG).toBe(`--${HERO_CONSENT}`)
    expect(parseArgs(['--runs', '5'])).toEqual({ runs: 5, consent: false, build: true, help: false })
    expect(parseArgs(['--runs=3', CONSENT_FLAG, '--no-build'])).toEqual({ runs: 3, consent: true, build: false, help: false })
    expect(parseArgs([])).toMatchObject({ runs: 5, consent: false })
  })

  it('rejects bad run counts and unknown options', () => {
    for (const bad of [['--runs', '0'], ['--runs', '21'], ['--runs', 'x'], ['--runs'], ['--yes']]) expect(parseArgs(bad)).toHaveProperty('error')
  })

  it('says it moves the mouse and how long it takes', () => {
    const w = warning(5)
    expect(w).toMatch(/move your mouse/)
    expect(w).toContain(`about ${5 * TYPICAL_MIN_PER_RUN} minutes, at most ${5 * MAX_MIN_PER_RUN}`)
  })
})
