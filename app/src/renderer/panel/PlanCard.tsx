/** The agent's plan as a checklist under the working line: what it will do, and how it will know it is done. */

import { planProgress, type PlanStatus, type PlanView } from '@shared/plan'

const MARK: Record<PlanStatus, string> = { pending: '○', doing: '●', done: '✓', skipped: '–', blocked: '!' }
const WORD: Record<PlanStatus, string> = { pending: 'To do', doing: 'Doing now', done: 'Done', skipped: 'Skipped', blocked: 'Blocked' }

export function PlanCard({ plan }: { plan: PlanView }) {
  const { done, total } = planProgress(plan)
  return (
    <section className="plan" aria-label="The plan">
      <p className="plan__head">
        <span className="plan__goal">{plan.goal}</span>
        <span className="plan__count">
          {done} of {total}
        </span>
      </p>
      <ol className="plan__steps">
        {plan.steps.map((s, i) => (
          <li key={i} className="plan__step" data-status={s.status}>
            <span className="plan__mark" aria-hidden="true">
              {MARK[s.status]}
            </span>
            <span className="sr-only">{WORD[s.status]}: </span>
            {s.text}
          </li>
        ))}
      </ol>
      <p className="plan__done">Done when: {plan.doneWhen}</p>
    </section>
  )
}
