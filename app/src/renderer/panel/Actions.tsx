/**
 * Routines in the UI (D68); action files in code (docs/17-actions.md): saved instructions you run
 * with one click. One row each: the name, one line about it, and Run now, Edit, Schedule it and
 * Delete. A file that is new or was changed outside Klip shows Review instead of Run now. Schedule
 * it copies the file into Scheduled (routine files) at a time picked here; the copy waits there
 * for the user's review. Main checks everything; nothing here is trusted.
 */

import { useEffect, useState } from 'react'
import { ACTION_STARTERS, type StarterKind } from '@shared/action-file'
import type { ActionFileView, AppSnapshot } from '@shared/ipc'
import { UI_NAMES } from '@shared/ui-names'
import { ActionRunForm, actionAgents, defaultActionAgent, needsRunBox } from '../shared/ActionRunForm'
import { PlayIcon, PlusIcon } from '../shared/icons'
import { runsKey, useLastRuns } from '../shared/useLastRuns'

export function Actions({ snap, onEdit, onStarted, onReviewScheduled, runFirst }: { snap: AppSnapshot | null; onEdit: (id: string | null, starter?: StarterKind | null) => void; onStarted: () => void; onReviewScheduled: (id: string) => void; runFirst?: string | null }) {
  const [picking, setPicking] = useState(false)
  // The folder changes in other programs too: look again now, when Klip comes to the front, and every 2 seconds while this is open.
  useEffect(() => {
    const look = () => void window.kirogo.reloadActionFiles()
    look()
    const t = setInterval(look, 2000)
    window.addEventListener('focus', look)
    return () => {
      clearInterval(t)
      window.removeEventListener('focus', look)
    }
  }, [])
  const lastRuns = useLastRuns(snap?.actions.files.map((f) => f.id) ?? [], snap ? runsKey(snap.sessions) : '')
  if (!snap) return <div className="actions" aria-busy="true" />
  const files = snap.actions.files
  const empty = files.length === 0
  const noAgent = !empty && files.some((f) => f.status === 'ready') && actionAgents(snap).length === 0
  return (
    <div className="actions">
      <div className="routines__top">
        {!empty && <p className="routines__lede">Saved tasks you run with one click. Sends go through your usual approvals.</p>}
        {!empty && (
          <button type="button" className="btn btn--primary btn--small" aria-expanded={picking} onClick={() => setPicking((p) => !p)}>
            <PlusIcon /> {UI_NAMES.newRoutine}
          </button>
        )}
      </div>
      {noAgent && (
        <p className="section__note" role="status">
          <strong>No agent can run these yet.</strong> {snap.sessions.length === 0 ? 'Make an agent first.' : `Their AI app saves every chat, and ${UI_NAMES.routines.toLowerCase()} run off the record. Pick another AI app in an agent’s profile.`}
        </p>
      )}
      {(empty || picking) && <Starters empty={empty} onPick={(k) => onEdit(null, k)} />}
      {!empty && (
        <ul className="rlist">
          {files.map((f) => (
            <ActionRow key={f.id} snap={snap} f={f} lastRun={lastRuns.get(f.id) ?? null} onEdit={onEdit} onStarted={onStarted} onReviewScheduled={onReviewScheduled} openRun={runFirst === f.id} />
          ))}
        </ul>
      )}
      {snap.actions.dir && (
        <button type="button" className="linkbtn routines__folder" onClick={() => void window.kirogo.openActionsFolder()}>
          Open the routines folder in Finder
        </button>
      )}
    </div>
  )
}

/** The starters: generic, with every section in them. */
function Starters({ empty, onPick }: { empty: boolean; onPick: (kind: StarterKind | null) => void }) {
  return (
    <div className="astart" role="group" aria-label="Start from">
      {empty && (
        <div className="astart__empty">
          <h2 className="astart__heading">No {UI_NAMES.routines.toLowerCase()} yet</h2>
          <p className="astart__lede">A routine is a saved task you run with one click. Sends go through your usual approvals. Pick a starter and change it to fit you.</p>
        </div>
      )}
      <ul className="astart__list">
        {ACTION_STARTERS.map((s) => (
          <li key={s.kind}>
            <button type="button" className="astart__item" onClick={() => onPick(s.kind)}>
              <span className="astart__title">{s.title}</span>
              <span className="astart__line">{s.line}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

function ActionRow({ snap, f, lastRun, onEdit, onStarted, onReviewScheduled, openRun }: { snap: AppSnapshot; f: ActionFileView; lastRun: string | null; onEdit: (id: string) => void; onStarted: () => void; onReviewScheduled: (id: string) => void; openRun: boolean }) {
  const [error, setError] = useState<string | null>(null)
  const [running, setRunning] = useState(openRun)
  const [scheduling, setScheduling] = useState(false)
  // The scheduled copy just made: its id, so the row can offer to review it.
  const [copied, setCopied] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const review = f.status === 'new' || f.status === 'changed'
  const line = f.status === 'invalid' ? (f.error ?? 'Klip can’t use this file. Open it to fix it.') : f.status === 'new' ? 'Not approved yet. Review it to run it.' : f.status === 'changed' ? 'Changed outside Klip. Review it to run it.' : f.line
  const remove = async () => {
    const r = await window.kirogo.deleteActionFile(f.id)
    if (!r.ok) {
      setError(r.error)
      setDeleting(false)
    }
  }
  const runNow = async () => {
    if (needsRunBox(f)) {
      setScheduling(false)
      return setRunning((r) => !r)
    }
    const agent = defaultActionAgent(snap)
    if (!agent) return setError(snap.sessions.length === 0 ? 'Make an agent first.' : `None of your agents can run ${UI_NAMES.aRoutine}. Pick another AI app in an agent’s profile.`)
    const r = await window.kirogo.runActionFile(f.id, {}, agent.id)
    setError(r.ok ? null : r.error)
    if (r.ok) onStarted()
  }
  return (
    <li className="rrow" data-status={f.status === 'ready' ? 'ready' : f.status}>
      <div className="rrow__text">
        <p className="rrow__head">
          <span className="rrow__title">{f.name}</span>
          {f.status === 'ready' && f.desktop === 'look' && <span className="rrow__when">Looks only</span>}
        </p>
        <p className="rrow__desc" data-bad={f.status === 'invalid' || undefined} title={line}>
          {line}
        </p>
        {lastRun && <p className="rrow__last">{lastRun}</p>}
      </div>
      <div className="rrow__actions">
        {f.status === 'ready' && (
          <button type="button" className="btn btn--primary btn--small" aria-expanded={needsRunBox(f) ? running : undefined} onClick={() => void runNow()}>
            <PlayIcon /> Run now
          </button>
        )}
        <button type="button" className="btn btn--secondary btn--small" onClick={() => onEdit(f.id)}>
          {review ? 'Review' : f.status === 'invalid' ? 'Fix' : 'Edit'}
        </button>
        {f.status === 'ready' && (
          <button
            type="button"
            className="btn btn--secondary btn--small"
            aria-expanded={scheduling}
            onClick={() => {
              setScheduling((s) => !s)
              setRunning(false)
            }}
          >
            {UI_NAMES.scheduleIt}
          </button>
        )}
        {!deleting && (
          <button type="button" className="linkbtn" onClick={() => setDeleting(true)} aria-label={`Delete ${f.name}`}>
            Delete
          </button>
        )}
      </div>
      {deleting && (
        <p
          className="rrow__confirm"
          role="alert"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation()
              setDeleting(false)
            }
          }}
        >
          <span>
            <strong>Delete “{f.name}”?</strong> It goes to the Trash. If you put it back, you approve it again.
          </span>
          <button type="button" className="linkbtn" onClick={() => setDeleting(false)} autoFocus>
            Cancel
          </button>
          <button type="button" className="linkbtn linkbtn--danger" onClick={() => void remove()}>
            Move to Trash
          </button>
        </p>
      )}
      {scheduling && f.status === 'ready' && (
        <div className="rrow__run">
          <SchedulePicker
            f={f}
            onCancel={() => setScheduling(false)}
            onDone={(id) => {
              setScheduling(false)
              setCopied(id)
            }}
          />
        </div>
      )}
      {copied && (
        <p className="rrow__done" role="status">
          <span>
            Added to {UI_NAMES.scheduled}. It runs only after you review it.
          </span>
          <button type="button" className="linkbtn" onClick={() => onReviewScheduled(copied)} autoFocus>
            Review now
          </button>
          <button type="button" className="linkbtn" onClick={() => setCopied(null)}>
            OK
          </button>
        </p>
      )}
      {running && f.status === 'ready' && (
        <div className="rrow__run">
          <ActionRunForm snap={snap} action={f} onCancel={() => setRunning(false)} onStarted={onStarted} />
        </div>
      )}
      {error && (
        <p className="rrow__error" role="alert">
          {error}
        </p>
      )}
    </li>
  )
}

const OFTEN = [
  ['weekdays', 'Every weekday'],
  ['daily', 'Every day'],
  ['weekly', 'Every week on'],
  ['on-wake', 'When I’m back at my Mac'],
] as const
type Often = (typeof OFTEN)[number][0]
const DAYS = [
  ['mon', 'Monday'],
  ['tue', 'Tuesday'],
  ['wed', 'Wednesday'],
  ['thu', 'Thursday'],
  ['fri', 'Friday'],
  ['sat', 'Saturday'],
  ['sun', 'Sunday'],
] as const

/** The schedule line the picker stands for, in the routine-file format main parses again (`weekdays 09:00`). */
function scheduleLine(often: Often, day: string, at: string): string {
  return often === 'on-wake' ? 'on-wake' : often === 'weekly' ? `weekly ${day} ${at}` : `${often} ${at}`
}

/** Schedule it: when to run the copy. Esc or Cancel closes it; nothing is saved until Add. */
function SchedulePicker({ f, onCancel, onDone }: { f: ActionFileView; onCancel: () => void; onDone: (id: string) => void }) {
  const [often, setOften] = useState<Often>('weekdays')
  const [day, setDay] = useState('mon')
  const [at, setAt] = useState('09:00')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const id = `sched-${f.id}`
  const add = async () => {
    if (busy) return
    setBusy(true)
    const r = await window.kirogo.scheduleActionFile(f.id, scheduleLine(often, day, at))
    setBusy(false)
    if (r.ok) onDone(r.id)
    else setError(r.error)
  }
  return (
    <form
      className="arun rsched"
      aria-label={`Schedule ${f.name}`}
      onSubmit={(e) => {
        e.preventDefault()
        void add()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          onCancel()
        }
      }}
    >
      <p className="arun__lede">Klip adds a copy to {UI_NAMES.scheduled} and offers it then. This one stays here.</p>
      <div className="rsched__row">
        <label className="sr-only" htmlFor={`${id}-often`}>
          How often
        </label>
        <select id={`${id}-often`} className="select" value={often} autoFocus onChange={(e) => setOften(e.target.value as Often)}>
          {OFTEN.map(([v, label]) => (
            <option key={v} value={v}>
              {label}
            </option>
          ))}
        </select>
        {often === 'weekly' && (
          <select className="select" value={day} onChange={(e) => setDay(e.target.value)} aria-label="Day">
            {DAYS.map(([v, label]) => (
              <option key={v} value={v}>
                {label}
              </option>
            ))}
          </select>
        )}
        {often !== 'on-wake' && (
          <>
            <span className="rsched__at" aria-hidden="true">
              at
            </span>
            <input type="time" className="select" value={at} required onChange={(e) => setAt(e.target.value)} aria-label="Time" />
          </>
        )}
      </div>
      {error && (
        <p className="rrow__error" role="alert">
          {error}
        </p>
      )}
      <div className="arun__actions">
        <button type="button" className="btn btn--secondary btn--small" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="btn btn--primary btn--small" disabled={busy || (often !== 'on-wake' && !/^\d{2}:\d{2}$/.test(at))}>
          Add to {UI_NAMES.scheduled}
        </button>
      </div>
    </form>
  )
}
