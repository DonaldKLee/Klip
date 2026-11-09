/**
 * A proactive nudge (docs/10-proactive-mode-lld.md, section 13.1): plain text above the
 * proactive helper, its choices as buttons, then ×. It goes after 20 s. The overlay never
 * takes focus (D6), so tapping a choice leaves the user's app active. It says how many of
 * today's tips this is. × is "Not now"; "Less often", "Never show this" and "Why this?" stay
 * out of sight until the pointer or keyboard reaches the bubble.
 */

import { useState } from 'react'
import type { NudgeNo, NudgeView } from '@shared/ipc'
import { tipCount } from '@shared/nudge'
import { CloseIcon } from '../shared/icons'

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function NudgeBubble({ nudge, tip, below }: { nudge: NudgeView; tip: { shown: number; perDay: number } | null; below: boolean }) {
  const leftMs = Math.max(0, nudge.expiresAt - Date.now())
  const count = tip ? tipCount(nudge.recipeId, tip.shown, tip.perDay) : null
  const [why, setWhy] = useState(false)
  const no = (how: NudgeNo) => void window.kirogo.dismissNudge(nudge.id, how)
  return (
    <div className="nudge" data-below={below || undefined} data-hit role="status" aria-live="polite">
      <p className="nudge__text">{nudge.text}</p>
      {why && <p className="nudge__why">{nudge.why}</p>}
      <div className="nudge__actions">
        {nudge.choices.map((label, i) => (
          <button key={label} type="button" className="nudge__choice" onClick={() => void window.kirogo.chooseNudge(nudge.id, i)}>
            {label}
          </button>
        ))}
        <button type="button" className="nudge__dismiss" aria-label="Not now" title="Not now" onClick={() => no('later')}>
          <CloseIcon />
        </button>
      </div>
      {nudge.why && (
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
