/**
 * A proactive nudge (docs/10-proactive-mode-lld.md, section 13.1): plain text above the
 * proactive helper, its choices as buttons, then ×. It goes after 20 s. The overlay never
 * takes focus (D6), so tapping a choice leaves the user's app active. It says how many of
 * today's tips this is.
 */

import type { NudgeView } from '@shared/ipc'
import { tipCount } from '@shared/nudge'
import { CloseIcon } from '../shared/icons'

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function NudgeBubble({ nudge, tip, below }: { nudge: NudgeView; tip: { shown: number; perDay: number } | null; below: boolean }) {
  const leftMs = Math.max(0, nudge.expiresAt - Date.now())
  const count = tip ? tipCount(nudge.recipeId, tip.shown, tip.perDay) : null
  return (
    <div className="nudge" data-below={below || undefined} data-hit role="status" aria-live="polite">
      <p className="nudge__text">{nudge.text}</p>
      <div className="nudge__actions">
        {nudge.choices.map((label, i) => (
          <button key={label} type="button" className="nudge__choice" onClick={() => void window.kirogo.chooseNudge(nudge.id, i)}>
            {label}
          </button>
        ))}
        <button type="button" className="nudge__dismiss" aria-label="Dismiss" title="Dismiss" onClick={() => void window.kirogo.dismissNudge(nudge.id)}>
          <CloseIcon />
        </button>
      </div>
      {count && <span className="nudge__count">{count}</span>}
      {reducedMotion() ? (
        <span className="nudge__hint">Hides in {Math.ceil(leftMs / 1000)} s</span>
      ) : (
        <span key={nudge.id} className="nudge__timer" style={{ animationDuration: `${leftMs}ms` }} aria-hidden="true" />
      )}
    </div>
  )
}
