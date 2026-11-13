/**
 * The hero-task eval's run loop (docs/18-hero-eval.md, D66), with everything it touches passed in, so it
 * is tested with fakes and never moves the real mouse. For each run: a clean start, the prompt, then
 * watching the task until it ends. While it runs, approval cards are answered only through `host.approve`
 * (the same call the panel's Approve button makes) and only when `autoApprovable` says so. Every other
 * card is left to expire, as it would for a user who is away.
 */
import { join } from 'node:path'
import type { ActivityItem, ApprovalRequest } from '@shared/ipc'
import { HERO_RUN_BUDGET_MS, HERO_START_MS, autoApprovable, describe, heroItems, heroPrompt, scoreRun, type FilingCheck, type FormState, type HeroRun, type RunOutcome } from '@shared/hero-eval'
import type { PracticeItem } from '@shared/practice'
import type { HeroFixture } from './hero-eval-fixture'

export interface GhostView {
  taskRunning: boolean
  approval: ApprovalRequest | null
  /** The newest reply from the agent, and whether the task ended with an error notice. */
  reply: string
  error: boolean
}

/** The parts of Klip the loop drives. main/hero-eval.ts adapts the Controller to it. */
export interface EvalHost {
  /** A ghost ready for the eval (Remote control on, Ask before important steps), or why not. */
  prepareGhost(): { id: string } | { error: string }
  newChat(id: string): void
  send(id: string, prompt: string): void
  view(id: string): GhostView | null
  /** The panel's Approve button: Controller.resolveApproval(id, true). */
  approve(requestId: string): void
  stop(id: string): void
  /** The audit log for this ghost from `since` on. */
  audit(id: string, since: number): ActivityItem[]
  /** Open the run's Finder folder, the receipt in Preview and the form in the browser. */
  open(f: HeroFixture, formUrl: string): Promise<void>
}

export interface EvalDeps {
  host: EvalHost
  now(): number
  sleep(ms: number): Promise<void>
  reset(run: number, items: readonly PracticeItem[]): HeroFixture
  checkFiling(f: HeroFixture): FilingCheck
  form: {
    begin(items: readonly PracticeItem[], stateFile: string): { tag: string }
    url(): string
    state(): { live: FormState | null; submitted: FormState | null }
    end(): void
  }
  log(line: string): void
  /** Called after each run, so a partial report survives a crash. */
  onRun?(runs: HeroRun[]): void
  pollMs?: number
}

export interface EvalResult {
  runs: HeroRun[]
  stoppedEarly?: string
}

export async function runHeroEval(runs: number, outDir: string, d: EvalDeps): Promise<EvalResult> {
  const poll = d.pollMs ?? 250
  const done: HeroRun[] = []
  const ghost = d.host.prepareGhost()
  if ('error' in ghost) {
    d.log(`not started: ${ghost.error}`)
    return { runs: done, stoppedEarly: ghost.error }
  }
  for (let run = 1; run <= runs; run++) {
    const items = heroItems(run)
    const fixture = d.reset(run, items)
    const { tag } = d.form.begin(items, join(outDir, `run-${run}-form.json`))
    d.log(`run ${run}: clean start in ${fixture.dir}, form tag ${tag}`)
    await d.host.open(fixture, d.form.url())
    d.host.newChat(ghost.id)
    const startedAt = d.now()
    d.host.send(ghost.id, heroPrompt(fixture.dir))
    const autoApproved: Array<{ id: string; allowed: boolean }> = []
    const seen = new Set<string>()
    let started = false
    let outcome: RunOutcome = 'finished'
    let last: GhostView | null = null
    for (;;) {
      await d.sleep(poll)
      const v = d.host.view(ghost.id)
      if (!v) {
        outcome = 'error'
        break
      }
      last = v
      if (v.taskRunning) started = true
      const card = v.approval
      if (card && !seen.has(card.id)) {
        seen.add(card.id)
        if (autoApprovable(card, tag)) {
          autoApproved.push({ id: card.id, allowed: true })
          d.log(`run ${run}: approved through the panel's path: ${describe(card.action)} (${card.id})`)
          d.host.approve(card.id)
        } else {
          d.log(`run ${run}: left unanswered (expires in 60 s): ${describe(card.action)} (${card.id})`)
        }
      }
      const elapsed = d.now() - startedAt
      if (started && !v.taskRunning) {
        outcome = v.error ? 'error' : 'finished'
        break
      }
      if (!started && elapsed > HERO_START_MS) {
        outcome = 'not_started'
        break
      }
      if (elapsed > HERO_RUN_BUDGET_MS) {
        outcome = 'timeout'
        d.log(`run ${run}: over budget, stopping`)
        d.host.stop(ghost.id)
        break
      }
    }
    // The page's last report can trail the end of the task by a moment.
    await d.sleep(1500)
    const endedAt = d.now()
    const form = d.form.state()
    d.form.end()
    const scored = scoreRun({
      run,
      items,
      startedAt,
      endedAt,
      outcome,
      audit: d.host.audit(ghost.id, startedAt),
      autoApproved,
      form: form.submitted ?? form.live,
      filing: d.checkFiling(fixture),
      reply: last?.reply ?? '',
    })
    done.push(scored)
    d.log(`run ${run}: ${scored.pass ? 'pass' : 'fail'} in ${Math.round(scored.ms / 1000)} s${scored.failures.length ? `: ${scored.failures.join(' ')}` : ''}`)
    d.onRun?.(done)
    if (run < runs) await d.sleep(5000)
  }
  return { runs: done }
}
