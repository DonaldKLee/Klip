/**
 * The action editor (docs/17-actions.md): one action file as text, in Klip, with the same tinted
 * editor as routines. Save (⌘S) saves and approves what you see: you wrote or read all of it
 * here. A file that is new or was changed outside Klip shows Approve until you approve that exact
 * text; main refuses if the file on disk is not the text on screen. Run now opens the run box.
 *
 * Make a Routine on a habit offer (D68) opens this with Klip's draft: built without a model,
 * saved only when the user presses Save. Write it for me asks one agent to write it out (the only
 * model call habit memory makes, and only on that tap); its reply comes back here to use or not.
 */

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { actionCard, actionStarterText, parseActionFile, planFor, sendWording, type StarterKind } from '@shared/action-file'
import { formFromFile, formProblem, formText, type ActionForm } from '@shared/action-form'
import type { AppSnapshot, HabitDraft } from '@shared/ipc'
import { routineFromReply } from '@shared/habits-view'
import { UI_NAMES } from '@shared/ui-names'
import { ActionRunForm, defaultActionAgent } from '../shared/ActionRunForm'
import { BackIcon, PlayIcon } from '../shared/icons'
import { errorLineOf, lineRange } from '../shared/mdHighlight'
import { MdEditor } from './RoutineEditor'
import { ActionFormFields } from './ActionForm'

/** A new action starts from a generic starter with every section in it. */
const startText = (k: StarterKind | null) => actionStarterText('new', k ?? 'task')

/** A blank new action as the form writes it, so leaving one untouched doesn't ask about unsaved changes. */
const blankText = (k: StarterKind | null): string | null => {
  if ((k ?? 'task') !== 'task') return null
  const r = parseActionFile('draft', startText(k))
  return r.ok ? formText('draft', { ...formFromFile(r.file), name: '', goal: '', steps: '' }) : null
}

/** Text typed but not saved, kept while you look at something else in Klip. Memory only; gone when Klip quits. */
const drafts = new Map<string, { text: string; base: string | null }>()

export function ActionEditor({ snap, id, starter, draft = null, onClose, onStarted }: { snap: AppSnapshot; id: string | null; starter: StarterKind | null; draft?: HabitDraft | null; onClose: () => void; onStarted: () => void }) {
  const [fileId, setFileId] = useState(id)
  const key = id ?? (draft ? `habit:${draft.offerId}` : `new:${starter ?? 'blank'}`)
  const [text, setText] = useState(id === null ? (drafts.get(key)?.text ?? draft?.text ?? startText(starter)) : '')
  const [saved, setSaved] = useState<string | null>(id === null ? null : '')
  const [loading, setLoading] = useState(id !== null)
  const [busy, setBusy] = useState<'save' | 'approve' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [leaving, setLeaving] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [running, setRunning] = useState(false)
  const input = useRef<HTMLTextAreaElement>(null)
  // The form is the way in for everyone; the file is there for people who want the text itself.
  const [mode, setMode] = useState<'form' | 'file'>('form')
  // Read from the text when the form opens, then kept here so typing isn't re-parsed under the cursor.
  const [form, setForm] = useState<ActionForm | null>(null)
  const [modeNote, setModeNote] = useState<string | null>(null)

  const load = (target: string) =>
    window.kirogo.readActionFile(target).then((r) => {
      if (r.ok) {
        const d = drafts.get(target)
        // A draft from before is kept only if the file hasn't changed under it.
        setText(d && d.base === r.text ? d.text : r.text)
        setSaved(r.text)
        setForm(null)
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

  // Open the form once there is text to read it from. A file the form can't read opens as text.
  useEffect(() => {
    if (loading || mode !== 'form' || form !== null) return
    if (parsed.ok) {
      const f = formFromFile(parsed.file)
      // A blank new action: the starter's sample words are hints, so the fields start empty and show them as placeholders.
      if (id === null && !draft && (starter ?? 'task') === 'task' && text === startText(starter)) {
        const blank = { ...f, name: '', goal: '', steps: '' }
        setForm(blank)
        setText(formText('draft', blank))
      } else setForm(f)
    } else {
      setMode('file')
      setModeNote('This file has a problem the form can’t show, so it’s open as text. Fix it here, then switch back.')
    }
    // Runs when the form is still to be read; id, starter and text only matter at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, mode, form, parsed])
  const editForm = (f: ActionForm) => {
    setForm(f)
    setText(formText(fileId ?? 'draft', f))
  }
  const switchMode = () => {
    setModeNote(null)
    if (mode === 'form') return setMode('file')
    if (!parsed.ok) return setModeNote('Fix the problem below first, then switch to the form.')
    setForm(formFromFile(parsed.file))
    setMode('form')
  }

  const view = snap.actions.files.find((f) => f.id === fileId)
  const status = view?.status ?? null
  const needsReview = !dirty && (status === 'new' || status === 'changed')
  const name = parsed.ok ? parsed.file.name : (view?.name ?? UI_NAMES.newRoutine)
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

  const goToLine = (line: number) => {
    const el = input.current
    if (!el) return
    const r = lineRange(text, line)
    el.focus()
    el.setSelectionRange(r.start, r.end)
  }

  // Klip's draft from a habit offer is gone once left, so leaving it always asks.
  const untouched = saved === null && !draft && (text === startText(starter) || text === blankText(starter))
  const back = () => (dirty && !untouched ? setLeaving(true) : onClose())
  const can = parsed.ok && busy === null && !loading
  const onKeyDown = (e: KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault()
      if (can && dirty) void save(false)
    }
  }
  const errLine = errorLineOf(problem)
  const ready = !dirty && status === 'ready'

  return (
    <section className="reditor" aria-label={`Edit ${name}`} onKeyDown={onKeyDown}>
      <header className="reditor__head">
        <button type="button" className="linkbtn reditor__back" onClick={back}>
          <BackIcon /> {UI_NAMES.routines}
        </button>
        <h2 className="reditor__title">{name}</h2>
        <button type="button" className="linkbtn aeditor__mode" onClick={switchMode} disabled={loading}>
          {mode === 'form' ? 'Edit as file' : 'Edit as form'}
        </button>
      </header>
      {modeNote && (
        <p className="reditor__status" role="status">
          {modeNote}
        </p>
      )}

      {draft && saved === null && (
        <HabitDraftNote
          snap={snap}
          draft={draft}
          onUse={(t) => {
            setText(t)
            // The form reads the new text again.
            setForm(null)
            setModeNote(null)
          }}
        />
      )}

      {needsReview && (
        <p className="areview" role="status">
          <strong>{status === 'changed' ? 'Changed outside Klip.' : 'Not approved yet.'}</strong> Read it through. It runs only after you approve this exact text.
        </p>
      )}

      {loading ? (
        <div className="reditor__loading" aria-busy="true">
          <span className="skeleton skeleton--block" />
        </div>
      ) : mode === 'form' ? (
        form && <ActionFormFields form={form} onChange={editForm} />
      ) : (
        <MdEditor value={text} onChange={setText} errorLine={errLine} inputRef={input} label="Routine text" />
      )}

      <p className="reditor__status" data-bad={(problem && !untouched) || undefined} role="status">
        {/* Nothing typed yet: a hint, not an error. */}
        {problem && untouched && mode === 'form' ? (
          'Give it a name, say what it should do, and list the steps.'
        ) : problem ? (
          <>
            {mode === 'form' ? formProblem(problem) : problem}
            {mode === 'file' && errLine !== null && (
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
              <strong>Delete this routine?</strong> It goes to the Trash. If you put it back, you approve it again.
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

type Writing =
  | { stage: 'idle'; error: string | null }
  | { stage: 'asking' }
  | { stage: 'writing'; sessionId: string; chatBefore: string; since: number; saw: boolean }
  | { stage: 'ready'; text: string; sessionId: string }
  | { stage: 'unusable'; why: string; sessionId: string }
  | { stage: 'used' }
  /** The agent's version was skipped. Write it for me works once per draft, so it doesn't come back. */
  | { stage: 'kept' }

/** Where each draft's Write it for me stands, so it survives a look at another screen. Memory only. */
const writings = new Map<string, Writing>()

/**
 * Above Klip's draft: what it is, and Write it for me. After the tap the agent's progress shows
 * here, and its version is offered with Use it; nothing replaces the text without that, and
 * nothing is saved until Save.
 */
function HabitDraftNote({ snap, draft, onUse }: { snap: AppSnapshot; draft: HabitDraft; onUse: (text: string) => void }) {
  const [w, setW] = useState<Writing>(() => writings.get(draft.offerId) ?? { stage: 'idle', error: null })
  const set = (next: Writing) => {
    writings.set(draft.offerId, next)
    setW(next)
  }
  // The same agent main picks: the one that nudges, else the selected one.
  const writer = snap.sessions.find((s) => s.id === snap.proactive.settings.helperId) ?? snap.sessions.find((s) => s.id === snap.selectedId) ?? null
  const who = (id: string) => snap.sessions.find((s) => s.id === id)?.name ?? 'The agent'

  // Watch the agent's fresh chat until its task ends, then take the file out of its reply.
  useEffect(() => {
    if (w.stage !== 'writing') return
    const s = snap.sessions.find((x) => x.id === w.sessionId)
    if (!s) return set({ stage: 'unusable', why: 'That agent was closed before it finished.', sessionId: w.sessionId })
    if (s.taskRunning) {
      if (!w.saw) set({ ...w, saw: true })
      return
    }
    if (!w.saw && s.chatId === w.chatBefore) return
    const reply = [...s.messages].reverse().find((m) => m.role === 'ghost' && m.at >= w.since && !m.streaming)
    const file = reply ? routineFromReply(reply.text) : null
    if (!file) return set({ stage: 'unusable', why: reply ? 'Its reply has no Routine in it.' : 'It stopped before it wrote anything.', sessionId: s.id })
    const p = parseActionFile('draft', file)
    if (!p.ok) return set({ stage: 'unusable', why: `Klip can’t use what it wrote: ${p.error}`, sessionId: s.id })
    set({ stage: 'ready', text: file, sessionId: s.id })
    // Runs on every snapshot while writing; `w` is read fresh each time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap, w])

  const write = async () => {
    if (!writer) return set({ stage: 'idle', error: 'Make an agent first.' })
    const before = { sessionId: writer.id, chatBefore: writer.chatId, since: Date.now() - 1000 }
    set({ stage: 'asking' })
    const r = await window.kirogo.writeRoutineForMe(draft.offerId)
    if (!r.ok) return set({ stage: 'idle', error: r.error })
    set({ stage: 'writing', ...before, saw: false })
  }

  const busy = w.stage === 'asking' || w.stage === 'writing'
  return (
    <div className="hdraft" role="group" aria-label="Klip’s draft">
      <p className="hdraft__text" role="status">
        {w.stage === 'writing' ? (
          <>
            <strong>{who(w.sessionId)} is writing it…</strong> Change anything meanwhile. Its version shows here to use or skip.
          </>
        ) : w.stage === 'ready' ? (
          <>
            <strong>{who(w.sessionId)}’s version is ready.</strong> Use it to replace the text below. Nothing is saved until you press Save.
          </>
        ) : w.stage === 'unusable' ? (
          <>
            <strong>{who(w.sessionId)} didn’t write a Routine Klip can use.</strong> {w.why} Its reply is in {who(w.sessionId)}’s chat.
          </>
        ) : w.stage === 'used' ? (
          <>
            <strong>This is the agent’s version.</strong> Change anything, then Save.
          </>
        ) : (
          <>
            <strong>Klip drafted this from what you keep doing.</strong> Change anything, then Save. Nothing is saved until you do.
          </>
        )}
      </p>
      {w.stage === 'idle' && w.error && (
        <p className="hdraft__error" role="alert">
          {w.error}
        </p>
      )}
      <div className="hdraft__actions">
        {w.stage === 'ready' ? (
          <>
            <button type="button" className="btn btn--secondary btn--small" onClick={() => set({ stage: 'kept' })}>
              Keep mine
            </button>
            <button
              type="button"
              className="btn btn--primary btn--small"
              onClick={() => {
                onUse(w.text)
                set({ stage: 'used' })
              }}
            >
              Use it
            </button>
          </>
        ) : draft.canWrite && (w.stage === 'idle' || busy) ? (
          <>
            <span className="hdraft__cost">{writer ? `${writer.name} writes it out in full. Uses your AI app.` : 'An agent writes it out in full. Uses your AI app.'}</span>
            <button type="button" className="btn btn--secondary btn--small" disabled={busy || !writer} aria-busy={busy || undefined} onClick={() => void write()}>
              {w.stage === 'asking' ? 'Asking…' : w.stage === 'writing' ? 'Writing…' : 'Write it for me'}
            </button>
          </>
        ) : null}
      </div>
    </div>
  )
}
