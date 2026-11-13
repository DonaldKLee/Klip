/**
 * The action editor (docs/17-actions.md): one action file as text, in Klip, with the same tinted
 * editor as routines. Save (⌘S) saves and approves what you see: you wrote or read all of it
 * here. A file that is new or was changed outside Klip shows Approve until you approve that exact
 * text; main refuses if the file on disk is not the text on screen. Run now opens the run box.
 */

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { ACTION_SECTIONS, actionCard, actionStarterText, formatActionFile, parseActionFile, planFor, sendWording, type StarterKind } from '@shared/action-file'
import type { AppSnapshot } from '@shared/ipc'
import { ActionRunForm, defaultActionAgent } from '../shared/ActionRunForm'
import { BackIcon, PlayIcon } from '../shared/icons'
import { errorLineOf, lineRange } from '../shared/mdHighlight'
import { MdEditor } from './RoutineEditor'

const BLANK = formatActionFile({
  id: 'new',
  name: 'New action',
  about: null,
  desktop: 'look',
  sections: { Goal: 'What this is for, and what “done” means.', Steps: '1. The first thing to do.\n2. The next thing.' },
})

const startText = (k: StarterKind | null) => (k ? actionStarterText('new', k) : BLANK)

/** Text typed but not saved, kept while you look at something else in Klip. Memory only; gone when Klip quits. */
const drafts = new Map<string, { text: string; base: string | null }>()

export function ActionEditor({ snap, id, starter, onClose, onStarted }: { snap: AppSnapshot; id: string | null; starter: StarterKind | null; onClose: () => void; onStarted: () => void }) {
  const [fileId, setFileId] = useState(id)
  const key = id ?? `new:${starter ?? 'blank'}`
  const [text, setText] = useState(id === null ? (drafts.get(key)?.text ?? startText(starter)) : '')
  const [saved, setSaved] = useState<string | null>(id === null ? null : '')
  const [loading, setLoading] = useState(id !== null)
  const [busy, setBusy] = useState<'save' | 'approve' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [leaving, setLeaving] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [running, setRunning] = useState(false)
  const input = useRef<HTMLTextAreaElement>(null)

  const load = (target: string) =>
    window.kirogo.readActionFile(target).then((r) => {
      if (r.ok) {
        const d = drafts.get(target)
        // A draft from before is kept only if the file hasn't changed under it.
        setText(d && d.base === r.text ? d.text : r.text)
        setSaved(r.text)
      } else setError(r.error)
      setLoading(false)
    })
  useEffect(() => {
    if (id !== null) void load(id)
  }, [id])

  const parsed = useMemo(() => parseActionFile(fileId ?? 'draft', text), [fileId, text])
  const problem = parsed.ok ? null : parsed.error
  const dirty = saved === null || text !== saved
  useEffect(() => {
    if (loading) return
    if (dirty) drafts.set(key, { text, base: saved })
    else drafts.delete(key)
  }, [loading, dirty, text, saved, key])

  const view = snap.actions.files.find((f) => f.id === fileId)
  const status = view?.status ?? null
  const needsReview = !dirty && (status === 'new' || status === 'changed')
  const name = parsed.ok ? parsed.file.name : (view?.name ?? 'New action')
  const agent = defaultActionAgent(snap)

  const save = async (thenRun: boolean) => {
    setBusy('save')
    setError(null)
    const r = await window.kirogo.saveActionFile(fileId, text)
    setBusy(null)
    if (!r.ok) return setError(r.error)
    setFileId(r.id)
    setSaved(text)
    drafts.delete(key)
    if (thenRun) setRunning(true)
  }
  const approve = async () => {
    if (!fileId) return
    setBusy('approve')
    setError(null)
    const r = await window.kirogo.approveActionFile(fileId, text)
    setBusy(null)
    if (!r.ok) {
      setError(r.error)
      // The file moved under us: show what is on disk now, so the next Approve is for what is seen.
      void load(fileId)
    }
  }

  const addSection = (section: string) => {
    const next = `${text.replace(/\s+$/, '')}\n\n## ${section}\n- \n`
    setText(next)
    requestAnimationFrame(() => {
      const el = input.current
      if (!el) return
      el.focus()
      el.setSelectionRange(next.length - 1, next.length - 1)
      el.scrollTop = el.scrollHeight
    })
  }
  const goToLine = (line: number) => {
    const el = input.current
    if (!el) return
    const r = lineRange(text, line)
    el.focus()
    el.setSelectionRange(r.start, r.end)
  }

  const untouched = saved === null && text === startText(starter)
  const back = () => (dirty && !untouched ? setLeaving(true) : onClose())
  const can = parsed.ok && busy === null && !loading
  const onKeyDown = (e: KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault()
      if (can && dirty) void save(false)
    }
  }
  const missing = ACTION_SECTIONS.filter((s) => !new RegExp(`^##\\s+${s}\\s*$`, 'im').test(text))
  const errLine = errorLineOf(problem)
  const ready = !dirty && status === 'ready'

  return (
    <section className="reditor" aria-label={`Edit ${name}`} onKeyDown={onKeyDown}>
      <header className="reditor__head">
        <button type="button" className="linkbtn reditor__back" onClick={back}>
          <BackIcon /> Actions
        </button>
        <h2 className="reditor__title">{name}</h2>
        <select className="reditor__add" aria-label="Add a section" value="" disabled={missing.length === 0} onChange={(e) => e.target.value && addSection(e.target.value)}>
          <option value="">Add section</option>
          {missing.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </header>

      {needsReview && (
        <p className="areview" role="status">
          <strong>{status === 'changed' ? 'Changed outside Klip.' : 'Not approved yet.'}</strong> Read it through. It runs only after you approve this exact text.
        </p>
      )}

      {loading ? (
        <div className="reditor__loading" aria-busy="true">
          <span className="skeleton skeleton--block" />
        </div>
      ) : (
        <MdEditor value={text} onChange={setText} errorLine={errLine} inputRef={input} label="Action text" />
      )}

      <p className="reditor__status" data-bad={problem ? true : undefined} role="status">
        {problem ? (
          <>
            {problem}
            {errLine !== null && (
              <button type="button" className="linkbtn" onClick={() => goToLine(errLine)}>
                Go to line {errLine}
              </button>
            )}
          </>
        ) : parsed.ok ? (
          sendWording(planFor(parsed.file, {}), agent?.mode ?? snap.approvalMode)
        ) : null}
      </p>
      {error && (
        <p className="reditor__status" data-bad role="alert">
          {error}
        </p>
      )}

      {parsed.ok && (
        <details className="reditor__what">
          <summary>What it will do</summary>
          <ul>
            {actionCard(parsed.file).map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </details>
      )}

      {running && ready && view && <ActionRunForm snap={snap} action={view} onCancel={() => setRunning(false)} onStarted={onStarted} />}

      <footer className="reditor__foot">
        {leaving ? (
          <>
            <span>Leave without saving?</span>
            <button type="button" className="btn btn--secondary btn--small" onClick={() => setLeaving(false)}>
              Keep editing
            </button>
            <button
              type="button"
              className="btn btn--danger btn--small"
              onClick={() => {
                drafts.delete(key)
                onClose()
              }}
            >
              Discard
            </button>
          </>
        ) : removing ? (
          <>
            <span>
              <strong>Delete this action?</strong> It goes to the Trash. If you put it back, you approve it again.
            </span>
            <button type="button" className="btn btn--secondary btn--small" onClick={() => setRemoving(false)} autoFocus>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn--danger btn--small"
              onClick={async () => {
                const r = await window.kirogo.deleteActionFile(fileId!)
                if (r.ok) {
                  drafts.delete(key)
                  onClose()
                } else {
                  setRemoving(false)
                  setError(r.error)
                }
              }}
            >
              Move to Trash
            </button>
          </>
        ) : (
          <>
            {fileId !== null && (
              <button type="button" className="linkbtn aeditor__delete" onClick={() => setRemoving(true)}>
                Delete
              </button>
            )}
            <button type="button" className="btn btn--secondary btn--small" disabled={!can || !dirty} onClick={() => void save(false)} title="Save (⌘S). Saving here approves what you saved.">
              {busy === 'save' ? 'Saving…' : saved !== null && !dirty ? 'Saved' : 'Save'}
            </button>
            {dirty ? (
              <button type="button" className="btn btn--primary btn--small" disabled={!can} onClick={() => void save(true)}>
                Save and run
              </button>
            ) : needsReview ? (
              <button type="button" className="btn btn--primary btn--small" disabled={!can} onClick={() => void approve()}>
                {busy === 'approve' ? 'Approving…' : 'Approve'}
              </button>
            ) : ready && !running ? (
              <button type="button" className="btn btn--primary btn--small" onClick={() => setRunning(true)}>
                <PlayIcon /> Run now
              </button>
            ) : null}
          </>
        )}
      </footer>
    </section>
  )
}
