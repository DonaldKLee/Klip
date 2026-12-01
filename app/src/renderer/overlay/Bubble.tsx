/**
 * A proactive nudge (docs/10-proactive-mode-lld.md, section 13.1): plain text above the
 * proactive helper, its choices as buttons, then ×. It goes after 20 s. The overlay never
 * takes focus (D6), so tapping a choice leaves the user's app active. It says how many of
 * today's tips this is. × is "Not now"; "Less often", "Never show this" and "Why this?" stay
 * out of sight until the pointer or keyboard reaches the bubble.
 *
 * A habit offer (D68, docs/20-habit-memory.md section 4) has its own three answers as buttons
 * (Run now or Make a Routine, Not now, Never here) and a quiet "Why am I seeing this?" that
 * shows the one log summary behind it and how sure Klip is. Esc on the bubble is Not now.
 */

import { useId, useState } from 'react'
import type { NudgeNo, NudgeView } from '@shared/ipc'
import { whySentence } from '@shared/habits-view'
import { tipCount } from '@shared/nudge'
import { CloseIcon } from '../shared/icons'

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function NudgeBubble({ nudge, tip, below }: { nudge: NudgeView; tip: { shown: number; perDay: number } | null; below: boolean }) {
  const leftMs = Math.max(0, nudge.expiresAt - Date.now())
  const habit = nudge.habit ?? null
  const count = tip && !habit ? tipCount(nudge.recipeId, tip.shown, tip.perDay) : null
  const [why, setWhy] = useState(false)
  const whyId = useId()
  const no = (how: NudgeNo) => void window.kirogo.dismissNudge(nudge.id, how)
  return (
    <div
      className="nudge"
      data-below={below || undefined}
      data-habit={habit ? '' : undefined}
      data-hit
      role="status"
      aria-live="polite"
      // A press inside the bubble belongs to the bubble: it never reaches the ghost under it.
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        e.preventDefault()
        no('later')
      }}
    >
      <p className="nudge__text">{nudge.text}</p>
      {habit && (
        <button type="button" className="nudge__whytoggle" aria-expanded={why} aria-controls={whyId} onClick={() => setWhy((w) => !w)}>
          Why am I seeing this?
        </button>
      )}
      {habit && why && (
        <p id={whyId} className="nudge__why">
          {whySentence(habit)}
        </p>
      )}
      {!habit && why && <p className="nudge__why">{nudge.why}</p>}
      <div className="nudge__actions">
        {nudge.choices.map((label, i) => (
          <button key={label} type="button" className="nudge__choice" data-quiet={(habit && i > 0) || undefined} onClick={() => void window.kirogo.chooseNudge(nudge.id, i)}>
            {label}
          </button>
        ))}
        {/* A habit offer has Not now as a button already. */}
        {!habit && (
          <button type="button" className="nudge__dismiss" aria-label="Not now" title="Not now" onClick={() => no('later')}>
            <CloseIcon />
          </button>
        )}
      </div>
      {!habit && nudge.why && (
        <div className="nudge__more">
          <button type="button" onClick={() => no('less')}>
            Less often
          </button>
          <button type="button" onClick={() => no('never')}>
            Never show this
          </button>
          <button type="button" aria-expanded={why} onClick={() => setWhy((w) => !w)}>
            Why this?
          </button>
        </div>
      )}
      {count && <span className="nudge__count">{count}</span>}
      {reducedMotion() ? (
        <span className="nudge__hint">Hides in {Math.ceil(leftMs / 1000)} s</span>
      ) : (
        <span key={nudge.id} className="nudge__timer" style={{ animationDuration: `${leftMs}ms` }} aria-hidden="true" />
      )}
    </div>
  )
}
