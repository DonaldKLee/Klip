/**
 * A proactive nudge (docs/10-proactive-mode-lld.md, section 13.1): plain text above the
 * proactive helper, its choices as buttons, then ×. It goes after 20 s. The overlay never
 * takes focus (D6), so tapping a choice leaves the user's app active.
 */

import type { NudgeView } from '@shared/ipc'
import { CloseIcon } from '../shared/icons'

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function NudgeBubble({ nudge, below }: { nudge: NudgeView; below: boolean }) {
  const leftMs = Math.max(0, nudge.expiresAt - Date.now())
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
      {reducedMotion() ? (
        <span className="nudge__hint">Hides in {Math.ceil(leftMs / 1000)} s</span>
      ) : (
        <span key={nudge.id} className="nudge__timer" style={{ animationDuration: `${leftMs}ms` }} aria-hidden="true" />
      )}
    </div>
  )
}
