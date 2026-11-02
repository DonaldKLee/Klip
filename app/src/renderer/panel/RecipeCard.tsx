/**
 * "Save this routine?" (docs/10-proactive-mode-lld.md, section 13.4): a routine a helper
 * proposed, in its chat like an approval card. ⌘Return and ⌘Delete work only while the
 * card has focus (D30). "Do this without asking" shows only for steps that open or run
 * something, and starts unticked.
 */

import { useEffect, useRef, useState } from 'react'
import type { RecipeCardView, SessionView } from '@shared/ipc'
import { Ghost } from '../ghost/Ghost'
import { useCountdown } from '../shared/useSnapshot'

export function RecipeCard({ card, session }: { card: RecipeCardView; session: SessionView }) {
  const seconds = useCountdown(card.expiresAt)
  const ref = useRef<HTMLDivElement>(null)
  const [auto, setAuto] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    setBusy(false)
    setAuto(false)
    ref.current?.focus()
  }, [card.id])

  const answer = (approved: boolean) => {
    setBusy(true)
    void window.kirogo.resolveRecipeCard(card.id, approved, approved && auto)
  }

  return (
    <div
      ref={ref}
      className="approval recipe-card"
      role="alertdialog"
      aria-labelledby={`rc-${card.id}`}
      aria-keyshortcuts="Meta+Enter Meta+Backspace"
      tabIndex={-1}
      onKeyDown={(e) => {
        if (!e.metaKey || e.altKey || e.ctrlKey || busy) return
        if (e.key === 'Enter') {
          e.preventDefault()
          answer(true)
        } else if (e.key === 'Backspace' || e.key === 'Delete') {
          e.preventDefault()
          answer(false)
        }
      }}
    >
      <div className="approval__head">
        <Ghost look={session.look} status="asking" costume={session.costume} hair={session.hair} agent={session.backend} size={40} />
        <div>
          <h2 className="approval__title" id={`rc-${card.id}`}>
            Save this routine? “{card.recipe.name}”
          </h2>
          <ul className="recipe-card__lines">
            {card.lines.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
          {card.costsTokens && <p className="approval__reason">Choices that ask your AI app only run when you tap them, and use tokens then.</p>}
          {card.hasExternal && (
            <label className="day">
              <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Do this without asking
            </label>
          )}
        </div>
      </div>
      <div className="approval__actions">
        <span className="approval__timer" aria-live="off">
          {seconds} s
        </span>
        <button type="button" className="btn btn--secondary" disabled={busy} onClick={() => answer(false)}>
          Decline
        </button>
        <button type="button" className="btn btn--primary" disabled={busy} onClick={() => answer(true)}>
          Save
        </button>
      </div>
    </div>
  )
}
