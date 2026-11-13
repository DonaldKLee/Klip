/**
 * A routine's run, on a screen of its own. It is a new incognito chat every time (main starts a
 * fresh conversation for each run), so it shows only this run's work, never an earlier answer,
 * and it is not part of the agent's ordinary chat.
 */

import { useEffect, useRef, type ReactNode } from 'react'
import type { SessionView } from '@shared/ipc'
import type { RoutineRun as Run } from '@shared/routine-run'
import { BackIcon, StopIcon } from '../shared/icons'
import { Markdown } from './Markdown'

export function RoutineRun({ run, session, onClose, approval }: { run: Run; session: SessionView; onClose: () => void; approval?: ReactNode }) {
  const working = session.taskRunning
  const end = useRef<HTMLDivElement>(null)
  const last = run.messages.at(-1)
  // Follow the answer as it is written.
  useEffect(() => end.current?.scrollIntoView({ block: 'end' }), [run.messages.length, last?.text])

  return (
    <section className="rrun" aria-label={`Routine: ${run.title}`}>
      <header className="rrun__head">
        <button type="button" className="linkbtn rrun__back" onClick={onClose}>
          <BackIcon /> Back to chat
        </button>
        <div className="rrun__who">
          <h2 className="rrun__title">{run.title}</h2>
          <p className="rrun__sub">Incognito · forgotten when you close the lid</p>
        </div>
        {working && (
          <button type="button" className="btn btn--danger btn--small" onClick={() => void window.kirogo.stop(session.id)} title="Stop (Esc)">
            <StopIcon /> Stop
          </button>
        )}
      </header>
      <div className="rrun__body" aria-live="polite">
        {run.messages.map((m) =>
          m.role === 'ghost' ? (
            <div key={m.id} className="message__prose" data-streaming={m.streaming || undefined}>
              <Markdown text={m.text} />
            </div>
          ) : (
            <p key={m.id} className="rrun__note">
              {m.text}
            </p>
          ),
        )}
        {working && (
          <p className="rrun__wait">
            <span className="spinner" aria-hidden="true" /> {session.ghost.message || 'Working…'}
          </p>
        )}
        {!working && run.messages.length === 0 && <p className="rrun__note">This run stopped before it wrote anything.</p>}
        <div ref={end} />
      </div>
      {approval}
    </section>
  )
}
