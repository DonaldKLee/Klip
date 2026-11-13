/**
 * Actions (docs/17-actions.md): saved instructions you run with one click. One row each: the
 * name, one line about it, and Run now, Edit and Delete. A file that is new or was changed
 * outside Klip shows Review instead of Run now. Main checks everything; nothing here is trusted.
 */

import { useEffect, useState } from 'react'
import { ACTION_STARTERS, type StarterKind } from '@shared/action-file'
import type { ActionFileView, AppSnapshot } from '@shared/ipc'
import { ActionRunForm, actionAgents, defaultActionAgent, needsRunBox } from '../shared/ActionRunForm'
import { PlayIcon, PlusIcon } from '../shared/icons'

export function Actions({ snap, onEdit, onStarted, runFirst }: { snap: AppSnapshot | null; onEdit: (id: string | null, starter?: StarterKind | null) => void; onStarted: () => void; runFirst?: string | null }) {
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
  if (!snap) return <div className="actions" aria-busy="true" />
  const files = snap.actions.files
  const empty = files.length === 0
  const noAgent = !empty && files.some((f) => f.status === 'ready') && actionAgents(snap).length === 0
  return (
    <div className="actions">
      <div className="routines__top">
        <p className="routines__lede">Saved tasks you run with one click. Sends go through your usual approvals.</p>
        {!empty && (
          <button type="button" className="btn btn--primary btn--small" aria-expanded={picking} onClick={() => setPicking((p) => !p)}>
            <PlusIcon /> New action
          </button>
        )}
      </div>
      {noAgent && (
        <p className="section__note" role="status">
          <strong>No agent can run these yet.</strong> {snap.sessions.length === 0 ? 'Make an agent first.' : 'Their AI app saves every chat, and actions run off the record. Pick another AI app in an agent’s profile.'}
        </p>
      )}
      {(empty || picking) && <Starters empty={empty} onPick={(k) => onEdit(null, k)} />}
      {!empty && (
        <ul className="rlist">
          {files.map((f) => (
            <ActionRow key={f.id} snap={snap} f={f} onEdit={onEdit} onStarted={onStarted} openRun={runFirst === f.id} />
          ))}
        </ul>
      )}
      {snap.actions.dir && (
        <button type="button" className="linkbtn routines__folder" onClick={() => void window.kirogo.openActionsFolder()}>
          Show the folder
        </button>
      )}
    </div>
  )
}

/** The examples to start from, and a blank one. */
function Starters({ empty, onPick }: { empty: boolean; onPick: (kind: StarterKind | null) => void }) {
  return (
    <div className="astart" role="group" aria-label="Start from">
      {empty && (
        <p className="astart__lede">
          <strong>No actions yet.</strong> Pick an example, change it to fit you, and save it.
        </p>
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
        <li>
          <button type="button" className="astart__item" onClick={() => onPick(null)}>
            <span className="astart__title">Blank</span>
            <span className="astart__line">Write your own from scratch.</span>
          </button>
        </li>
      </ul>
    </div>
  )
}

function ActionRow({ snap, f, onEdit, onStarted, openRun }: { snap: AppSnapshot; f: ActionFileView; onEdit: (id: string) => void; onStarted: () => void; openRun: boolean }) {
  const [error, setError] = useState<string | null>(null)
  const [running, setRunning] = useState(openRun)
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
    if (needsRunBox(f)) return setRunning((r) => !r)
    const agent = defaultActionAgent(snap)
    if (!agent) return setError(snap.sessions.length === 0 ? 'Make an agent first.' : 'None of your agents can run an action. Pick another AI app in an agent’s profile.')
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
