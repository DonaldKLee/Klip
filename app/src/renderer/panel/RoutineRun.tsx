/**
 * A Scheduled or a Routine run (D68 names; routine and action files in code), on a screen of its own. It is a new incognito chat every time
 * (main starts a fresh conversation for each run), so it shows only this run's work, never an
 * earlier answer, and it is not part of the agent's ordinary chat. While it works: what it is
 * doing now, the steps so far, Pause (holds every agent, D63) and Stop. Esc stops it too.
 */

import { useEffect, useRef, type ReactNode } from 'react'
import type { SessionView } from '@shared/ipc'
import { runKindLabel } from '@shared/ui-names'
import type { RoutineRun as Run, RunKind } from '@shared/routine-run'
import { BackIcon, PauseIcon, PlayIcon, StopIcon } from '../shared/icons'
import { ToolIcon } from '../shared/ToolIcon'
import { Markdown } from './Markdown'

export function RoutineRun({ run, session, onClose, approval, kind = 'routine', paused = false, offer }: { run: Run; session: SessionView; onClose: () => void; approval?: ReactNode; kind?: RunKind; paused?: boolean; offer?: { text: string; onAccept: () => void } }) {
  const working = session.taskRunning
  const body = useRef<HTMLDivElement>(null)
  const last = run.messages.at(-1)
  // Follow the answer as it is written.
  // Scroll only this box. scrollIntoView would also scroll the window around it and push the screen out of view.
  useEffect(() => {
    const el = body.current
    if (el) el.scrollTop = el.scrollHeight
  }, [run.messages.length, last?.text, session.steps.length])
  const label = runKindLabel(kind)

  return (
    <section className="rrun" aria-label={`${label}: ${run.title}`} data-paused={(working && paused) || undefined}>
      <header className="rrun__head">
        <button type="button" className="linkbtn rrun__back" onClick={onClose}>
          <BackIcon /> Back to chat
        </button>
        <div className="rrun__who">
          <h2 className="rrun__title">{run.title}</h2>
          <p className="rrun__sub">
            {label} · {session.name} · Incognito, forgotten when you close the lid
          </p>
        </div>
        {working && (
          <div className="rrun__controls">
            <button type="button" className="btn btn--secondary btn--small" aria-pressed={paused} onClick={() => void window.kirogo.setPaused(!paused)} title={paused ? 'Let every agent carry on' : 'Hold every agent’s next step'}>
              {paused ? <PlayIcon /> : <PauseIcon />} {paused ? 'Resume' : 'Pause'}
            </button>
            <button type="button" className="btn btn--danger btn--small" onClick={() => void window.kirogo.stop(session.id)} title="Stop (Esc)">
              <StopIcon /> Stop
            </button>
          </div>
        )}
      </header>
      <div ref={body} className="rrun__body" aria-live="polite">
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
          <p className="rrun__wait" role="status">
            {paused ? (
              <>
                <PauseIcon /> Paused. Nothing happens until you press Resume. Esc stops it.
              </>
            ) : (
              <>
                <span className="spinner" aria-hidden="true" /> {session.ghost.message || 'Working…'}
              </>
            )}
          </p>
        )}
        {working && session.steps.length > 0 && (
          <ol className="steplist rrun__steps" aria-label="What it has done so far">
            {session.stepsMore && (
              <li className="steplist__more" aria-hidden="true">
                …
              </li>
            )}
            {session.steps.map((st) => (
              <li key={st.id} className="steplist__step" data-state={st.state}>
                {st.text}
              </li>
            ))}
          </ol>
        )}
        {!working && run.messages.length === 0 && <p className="rrun__note">This run ended before it wrote a report. Press Back to chat to see what happened, or run it again.</p>}
        {!working && offer && last?.role === 'ghost' && last.offerRemote === true && (
          <div className="message__offer rrun__offer">
            <button type="button" className="btn btn--primary btn--small" onClick={offer.onAccept}>
              <ToolIcon id="remote" /> {offer.text}
            </button>
          </div>
        )}
      </div>
      {approval}
    </section>
  )
}
