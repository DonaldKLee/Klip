/**
 * Settings → Assistant → What Klip knows (D68, docs/20-habit-memory.md section 3.3). One switch,
 * Habit memory, off until the user reads its pact (version 2) in a dialog and turns it on. While
 * on: one status line, what Klip noticed as plain sentences (each with Forget), habits.md to edit
 * or find in Finder, Forget the forgotten, and Forget everything. Below it, how the user answers
 * tips (preference memory), which was "What I've learned".
 *
 * Panel only, and main checks each call again. Nothing here goes to an agent.
 */

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { parseHabits, type NoticedLine } from '@shared/habits-file'
import { forgottenLine, habitsStatusLine, withoutNoticed } from '@shared/habits-view'
import type { AppSnapshot, HabitsPactView, HabitsState } from '@shared/ipc'
import { summarizeLearned } from '@shared/learned-summary'
import { UI_NAMES } from '@shared/ui-names'

/** How long to wait after a snapshot before asking main again: snapshots come in bursts while an agent works. */
const SETTLE_MS = 400

export function WhatKlipKnows({ snap, onEditHabits }: { snap: AppSnapshot; onEditHabits: () => void }) {
  const [state, setState] = useState<HabitsState | null>(null)
  const [noticed, setNoticed] = useState<NoticedLine[] | null>(null)
  const [pact, setPact] = useState(false)
  const [offText, setOffText] = useState<string | null>(null)
  const [forgetting, setForgetting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [rowError, setRowError] = useState<{ id: string; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const switchRef = useRef<HTMLInputElement>(null)
  const fileKey = useRef('')

  const refresh = useCallback(async () => {
    const s = await window.kirogo.habitsState()
    if (!s) return
    setState(s)
    if (!s.on) {
      fileKey.current = ''
      return setNoticed(null)
    }
    // habits.md only changes with these; don't read the file on every snapshot.
    const k = `${s.lastUpdated}|${s.counts.records}|${s.counts.habits}|${s.counts.tombstones}|${s.fileError}`
    if (k === fileKey.current) return
    fileKey.current = k
    const r = await window.kirogo.readHabits()
    const p = r.ok ? parseHabits(r.text) : null
    setNoticed(p?.ok ? p.doc.noticed : [])
  }, [])

  // Again on each snapshot, settled, and at once after each action.
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const loaded = useRef(false)
  useEffect(() => {
    if (timer.current) return
    timer.current = setTimeout(() => {
      timer.current = null
      loaded.current = true
      void refresh()
    }, loaded.current ? SETTLE_MS : 0)
  }, [snap, refresh])
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), [])

  const act = async <T,>(run: () => Promise<T>): Promise<T> => {
    setBusy(true)
    try {
      return await run()
    } finally {
      fileKey.current = ''
      await refresh()
      setBusy(false)
    }
  }

  const turnOn = async () => {
    const r = await act(() => window.kirogo.setHabitsOn(true))
    if (!r.ok) return setError(r.error)
    setError(null)
    setPact(false)
    switchRef.current?.focus()
  }
  const toggle = (on: boolean) => {
    setError(null)
    if (on) {
      if (!state?.pactAccepted) return setPact(true)
      return void turnOn()
    }
    void act(() => window.kirogo.setHabitsOn(false)).then((r) => {
      if (r.ok) return
      if (r.confirm) setOffText(r.error)
      else setError(r.error)
    })
  }
  const turnOff = async () => {
    const r = await act(() => window.kirogo.setHabitsOn(false, true))
    setOffText(null)
    if (!r.ok) setError(r.error)
  }
  const forgetLine = async (id: string) => {
    setRowError(null)
    await act(async () => {
      const r = await window.kirogo.readHabits()
      if (!r.ok) return setRowError({ id, text: r.error })
      const next = withoutNoticed(r.text, id)
      if (next === null) return
      const saved = await window.kirogo.saveHabits(next)
      if (!saved.ok) setRowError({ id, text: saved.error })
    })
  }
  const forgetAll = async () => {
    await act(() => window.kirogo.forgetEverything())
    setForgetting(false)
  }
  const unforget = async () => {
    const r = await act(() => window.kirogo.forgetTheForgotten())
    setError(r.ok ? null : r.error)
  }

  const p = snap.proactive
  const summary = summarizeLearned(p.learned)
  const on = state?.on ?? false
  return (
    <>
      <div className="hknows__head">
        <h3 className="ihead ihead--section ihead--scope">What Klip knows</h3>
        <p className="hknows__scope">For all agents. It all stays on this Mac.</p>
      </div>
      <ul className="ilist">
        <li>
          <label className="irow irow--switch">
            <span className="irow__text">
              <span className="irow__label">Habit memory</span>
              <span className="irow__help" data-warn={(on && state?.paused) || undefined}>
                {!state
                  ? ' '
                  : !on
                    ? `Klip notes when and where you run your ${UI_NAMES.routines}, then offers one when it’s the usual time and place, or offers to save work you keep repeating. Only facts, never what’s on screen.`
                    : habitsStatusLine(state)}
                {on && !p.settings.on && ' Offers wait until the Assistant is on.'}
              </span>
            </span>
            <input ref={switchRef} type="checkbox" role="switch" checked={on} disabled={!state || busy} onChange={(e) => toggle(e.target.checked)} />
          </label>
        </li>
      </ul>

      {offText && (
        <div className="confirm hconfirm" role="alertdialog" aria-label="Turn habit memory off" onKeyDown={escTo(() => setOffText(null))}>
          <span>{offText}</span>
          <button type="button" className="btn btn--secondary btn--small" autoFocus onClick={() => setOffText(null)}>
            Keep it on
          </button>
          <button type="button" className="btn btn--danger btn--small" disabled={busy} onClick={() => void turnOff()}>
            Turn off and delete
          </button>
        </div>
      )}
      {error && (
        <p className="section__error" role="alert">
          {error}
        </p>
      )}

      {pact && state && <PactDialog pact={state.pact} busy={busy} onCancel={() => {
        setPact(false)
        switchRef.current?.focus()
      }} onAccept={() => void turnOn()} />}

      {on && state && (
        <>
          {state.fileError && (
            <div className="hwarn" role="alert">
              <p>
                <strong>Offers are paused until habits.md is fixed.</strong> {state.fileError}
              </p>
              <button type="button" className="btn btn--secondary btn--small" onClick={onEditHabits}>
                Edit habits.md
              </button>
            </div>
          )}

          <h3 className="ihead">What Klip noticed</h3>
          {noticed === null ? (
            <span className="skeleton skeleton--line" aria-busy="true" />
          ) : noticed.length === 0 ? (
            <p className="hempty">{state.fileError ? 'Fix habits.md to see what Klip noticed.' : 'Nothing yet. A habit needs runs on at least 3 different days.'}</p>
          ) : (
            <ul className="ilist" aria-label="What Klip noticed">
              {noticed.map((l) => (
                <li key={l.id} className="irow hline">
                  <span className="irow__text">
                    <span className="hline__text">{l.text}</span>
                    {rowError?.id === l.id && (
                      <span className="irow__help" data-danger role="alert">
                        {rowError.text}
                      </span>
                    )}
                  </span>
                  <button type="button" className="btn btn--secondary btn--small" disabled={busy} aria-label={`Forget: ${l.text}`} onClick={() => void forgetLine(l.id)}>
                    Forget
                  </button>
                </li>
              ))}
            </ul>
          )}

          <ul className="ilist">
            <li className="irow hfile">
              <span className="irow__text">
                <span className="irow__label">habits.md</span>
                <span className="irow__help">Everything Klip knows, in one file. Add your own rules, like “never suggest on: Chase”.</span>
              </span>
              <span className="irow__actions">
                <button type="button" className="btn btn--secondary btn--small" onClick={() => void window.kirogo.openHabitsFolder()}>
                  Show the folder
                </button>
                <button type="button" className="btn btn--secondary btn--small" onClick={onEditHabits}>
                  Edit habits.md
                </button>
              </span>
            </li>
            {state.counts.tombstones > 0 && (
              <li className="irow">
                <span className="irow__text">
                  <span className="irow__label">Forgotten patterns</span>
                  <span className="irow__help">{forgottenLine(state.counts.tombstones)}</span>
                </span>
                <button type="button" className="btn btn--secondary btn--small" disabled={busy} onClick={() => void unforget()}>
                  Forget the forgotten
                </button>
              </li>
            )}
            <li className={forgetting ? 'irow irow--stack' : 'irow'}>
              {forgetting ? (
                <div className="confirm" role="alertdialog" aria-label="Forget everything" onKeyDown={escTo(() => setForgetting(false))}>
                  <span>
                    <strong>Forget everything Klip noticed?</strong> The log, habits.md and your deleted lines go now. Habit memory stays on.
                  </span>
                  <button type="button" className="btn btn--secondary btn--small" autoFocus onClick={() => setForgetting(false)}>
                    Cancel
                  </button>
                  <button type="button" className="btn btn--danger btn--small" disabled={busy} onClick={() => void forgetAll()}>
                    Forget everything
                  </button>
                </div>
              ) : (
                <>
                  <span className="irow__text">
                    <span className="irow__label">Start over</span>
                    <span className="irow__help">Deletes the log, habits.md and your deleted lines at once. Habit memory stays on.</span>
                  </span>
                  <button type="button" className="btn btn--secondary btn--small" onClick={() => setForgetting(true)}>
                    Forget everything
                  </button>
                </>
              )}
            </li>
          </ul>
        </>
      )}

      {p.learned.length > 0 && (
        <>
          {summary.length > 0 && (
            <>
              <h3 className="ihead">What Klip learned</h3>
              <ul className="ilist">
                {summary.map((l) => (
                  <li key={l.id || 'general'} className="irow">
                    <span className="irow__text">
                      <span className="irow__help">{l.text}</span>
                    </span>
                    {l.id !== '' && (
                      <button type="button" className="btn btn--secondary btn--small" onClick={() => void window.kirogo.forgetReactions(l.id)}>
                        Forget
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
          <h3 className="ihead">How you answer tips</h3>
          <ul className="ilist">
            {p.learned.map((l) => (
              <li key={l.id} className="irow">
                <span className="irow__text">
                  <span className="irow__label">{l.name}</span>
                  <span className="irow__help">
                    {l.line}
                    {l.tapRate !== null && ` ${l.tapRate}% tapped.`}
                  </span>
                </span>
                <button type="button" className="btn btn--secondary btn--small" onClick={() => void window.kirogo.forgetReactions(l.id)}>
                  Forget
                </button>
              </li>
            ))}
          </ul>
          <div className="pagefoot">
            <p className="pagefoot__note">Only how you reacted, never what you were doing.</p>
            <button type="button" className="btn btn--secondary btn--small" onClick={() => void window.kirogo.forgetReactions()}>
              Forget all answers
            </button>
          </div>
        </>
      )}
    </>
  )
}

/** Esc closes an inline confirm, and goes no further (the page's own Esc goes back). */
function escTo(close: () => void) {
  return (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return
    e.preventDefault()
    e.stopPropagation()
    close()
  }
}

/**
 * The habit-memory pact, once, before it turns on: exactly what is written down, what never is,
 * the only site names used, and where it lives. A dialog over the panel; Esc and Not now leave it
 * off. Focus starts on the dialog itself, so Return doesn't accept by accident.
 */
function PactDialog({ pact, busy, onCancel, onAccept }: { pact: HabitsPactView; busy: boolean; onCancel: () => void; onAccept: () => void }) {
  const titleId = useId()
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => box.current?.focus(), [])
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      return onCancel()
    }
    if (e.key !== 'Tab' || !box.current) return
    // Keep Tab inside the dialog.
    const all = [...box.current.querySelectorAll<HTMLElement>('button:not(:disabled)')]
    const first = all[0]
    const last = all.at(-1)
    if (!first || !last) return
    if (e.shiftKey && (document.activeElement === first || document.activeElement === box.current)) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first.focus()
    }
  }
  return createPortal(
    <div className="rnotice-scrim">
      <div ref={box} className="rnotice hpact" role="alertdialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} onKeyDown={onKeyDown}>
        <h2 id={titleId} className="rnotice__title">
          {pact.title}
        </h2>
        <p className="hpact__lede">Klip writes down only these facts. It reads them to know when to offer a {UI_NAMES.routine}.</p>
        <section className="hpact__part" aria-label="What Klip writes down">
          <h3 className="hpact__head">Written down</h3>
          <ul className="hpact__list">
            {pact.logged.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </section>
        <section className="hpact__part" aria-label="Never written down">
          <h3 className="hpact__head">Never written down</h3>
          <ul className="hpact__list hpact__list--never">
            {pact.never.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </section>
        <p className="hpact__note">
          <strong>Sites it names:</strong> {pact.sites.join(', ')}. Any other site is written down as just the browser.
        </p>
        <p className="hpact__note">
          <strong>Where:</strong> {pact.where}
        </p>
        <div className="rnotice__actions">
          <button type="button" className="btn btn--secondary" onClick={onCancel}>
            Not now
          </button>
          <button type="button" className="btn btn--primary" disabled={busy} onClick={onAccept}>
            Turn on
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
