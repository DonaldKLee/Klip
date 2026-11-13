/**
 * The routine editor (docs/16-routine-files.md): a plain-text editor for one routine file, in
 * Klip, so nobody has to find the folder. It tints the header and the section titles, tells
 * you at once what is wrong and on which line, and has three buttons: Save, Test, and
 * Turn on. Test and Turn on approve the text you are looking at. Save keeps an approved routine
 * approved and leaves a new one to review. A file you only read here (new, or changed outside
 * Klip) is approved as shown: main refuses if the file on disk is no longer that text.
 */

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import type { AppSnapshot } from '@shared/ipc'
import { UI_NAMES } from '@shared/ui-names'
import { SECTIONS, describeSchedule, formatRoutineFile, parseRoutineFile, routineCard, templateFile } from '@shared/routine-file'
import { BackIcon } from '../shared/icons'
import { classifyLines, errorLineOf, lineRange } from '../shared/mdHighlight'

type Kind = 'daily' | 'weekly'
type Then = 'save' | 'turn_on' | 'test'

const startText = (k: Kind) => formatRoutineFile(templateFile('new', k))

/** Text typed but not saved, kept while you look at something else in Klip. Memory only; gone when Klip quits. */
const drafts = new Map<string, { text: string; base: string | null }>()

export function RoutineEditor({ snap, id, onClose }: { snap: AppSnapshot; id: string | null; onClose: () => void }) {
  const [fileId, setFileId] = useState(id)
  const key = id ?? 'new'
  const [text, setText] = useState(id === null ? (drafts.get('new')?.text ?? startText('daily')) : '')
  const [saved, setSaved] = useState<string | null>(id === null ? null : '')
  const [kind, setKind] = useState<Kind>('daily')
  const [loading, setLoading] = useState(id !== null)
  const [busy, setBusy] = useState<Then | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [leaving, setLeaving] = useState(false)
  const [removing, setRemoving] = useState(false)
  const input = useRef<HTMLTextAreaElement>(null)

  const load = (target: string) =>
    window.kirogo.readRoutineFile(target).then((r) => {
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

  const parsed = useMemo(() => parseRoutineFile(fileId ?? 'draft', text), [fileId, text])
  const problem = parsed.ok ? null : parsed.error
  const dirty = saved === null || text !== saved
  // Remember what is typed, so leaving by another door (the sidebar, the Back arrow) doesn't lose it.
  useEffect(() => {
    if (loading) return
    if (dirty) drafts.set(key, { text, base: saved })
    else drafts.delete(key)
  }, [loading, dirty, text, saved, key])
  const file = snap.proactive.routineFiles.find((f) => f.id === fileId)
  const on = file?.status === 'ready' && !dirty
  // Opened to read, not edited: Test and Turn on approve the text on screen without writing the file again.
  const review = !dirty && fileId !== null && (file?.status === 'new' || file?.status === 'changed')
  const name = parsed.ok ? parsed.file.name : (file?.name ?? UI_NAMES.newScheduled)

  const changeKind = (k: Kind) => {
    // The example changes with the choice while it is still the example.
    if (fileId === null && saved === null && text === startText(kind)) setText(startText(k))
    setKind(k)
  }

  const run = async (then: Then) => {
    setBusy(then)
    setError(null)
    if (review && fileId !== null && then !== 'save') {
      const a = await window.kirogo.approveRoutineFile(fileId, text, then === 'turn_on' ? true : null)
      const r = a.ok && then === 'test' ? await window.kirogo.runRoutineFile(fileId, '') : a
      setBusy(null)
      if (!a.ok) {
        setError(a.error)
        // The file moved under us: show what is on disk now, so the next approval is for what is seen.
        void load(fileId)
        return
      }
      if (!r.ok) return setError(r.error)
      if (then === 'turn_on') onClose()
      return
    }
    const r = await window.kirogo.saveRoutineFile(fileId, text, then)
    setBusy(null)
    if (!r.ok) return setError(r.error)
    setFileId(r.id)
    setSaved(text)
    if (then === 'turn_on') onClose()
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

  // An example you haven't touched isn't worth asking about.
  const untouched = saved === null && text === startText(kind)
  const back = () => (dirty && !untouched ? setLeaving(true) : onClose())
  const can = parsed.ok && busy === null && !loading
  const onKeyDown = (e: KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault()
      if (can && dirty) void run('save')
    }
  }

  const missing = SECTIONS.filter((s) => !new RegExp(`^##\\s+${s}\\s*$`, 'im').test(text))
  const errLine = errorLineOf(problem)

  return (
    <section className="reditor" aria-label={`Edit ${name}`} onKeyDown={onKeyDown}>
      <header className="reditor__head">
        <button type="button" className="linkbtn reditor__back" onClick={back}>
          <BackIcon /> {UI_NAMES.scheduled}
        </button>
        <h2 className="reditor__title">{name}</h2>
        {fileId === null && saved === null && (
          <div className="segmented" role="radiogroup" aria-label="Start from">
            {(['daily', 'weekly'] as const).map((k) => (
              <label key={k} className="segmented__opt">
                <input type="radio" name="start" checked={kind === k} onChange={() => changeKind(k)} />
                <span>{k === 'daily' ? 'Daily' : 'Weekly'}</span>
              </label>
            ))}
          </div>
        )}
        <select className="reditor__add" aria-label="Add a section" value="" disabled={missing.length === 0} onChange={(e) => e.target.value && addSection(e.target.value)}>
          <option value="">Add section</option>
          {missing.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </header>

      {review && (
        <p className="areview" role="status">
          <strong>{file?.status === 'changed' ? 'Changed outside Klip.' : 'Not approved yet.'}</strong> Read it through. Test or Turn on approves this exact text.
        </p>
      )}

      {loading ? (
        <div className="reditor__loading" aria-busy="true">
          <span className="skeleton skeleton--block" />
        </div>
      ) : (
        <MdEditor value={text} onChange={setText} errorLine={errLine} inputRef={input} />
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
          `${describeSchedule(parsed.file.schedule)}. ${parsed.file.desktop === 'act' ? 'May click and type.' : 'Only looks at your screen.'}`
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
            {routineCard(parsed.file).map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </details>
      )}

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
              <strong>Delete this scheduled routine?</strong> It goes to the Trash. If you put it back, you approve it again.
            </span>
            <button type="button" className="btn btn--secondary btn--small" onClick={() => setRemoving(false)} autoFocus>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn--danger btn--small"
              onClick={async () => {
                const r = await window.kirogo.deleteRoutineFile(fileId!)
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
            <button type="button" className="btn btn--secondary btn--small" disabled={!can || !dirty} onClick={() => void run('save')}>
              {busy === 'save' ? 'Saving…' : saved !== null && !dirty ? 'Saved' : 'Save'}
            </button>
            <button type="button" className="btn btn--secondary btn--small" disabled={!can} onClick={() => void run('test')} title={review ? 'Approve this text, and run it once now. It stays off unless it already was on.' : 'Save, and run it once now. It stays off unless it already was on.'}>
              {busy === 'test' ? 'Starting…' : 'Test'}
            </button>
            {!on && (
              <button type="button" className="btn btn--primary btn--small" disabled={!can} onClick={() => void run('turn_on')}>
                {busy === 'turn_on' ? (review ? 'Approving…' : 'Saving…') : review ? 'Approve and turn on' : 'Save and turn on'}
              </button>
            )}
            {fileId !== null && (
              <button type="button" className="linkbtn reditor__delete" onClick={() => setRemoving(true)}>
                Delete
              </button>
            )}
          </>
        )}
      </footer>
    </section>
  )
}

/**
 * A text box with the header and section titles tinted. The colors are drawn on a copy of the
 * text behind a see-through textarea; both wrap the same way, so a line is where it looks.
 */
export function MdEditor({ value, onChange, errorLine, inputRef, label = 'Scheduled routine text' }: { value: string; onChange: (v: string) => void; errorLine: number | null; inputRef: React.RefObject<HTMLTextAreaElement | null>; label?: string }) {
  const behind = useRef<HTMLDivElement>(null)
  const lines = useMemo(() => classifyLines(value), [value])
  return (
    <div className="mded">
      <div className="mded__behind" ref={behind} aria-hidden="true">
        {lines.map((l, i) => (
          <div key={i} className="mded__line" data-k={l.kind} data-bad={errorLine === i + 1 || undefined}>
            {l.kind === 'key' ? (
              <>
                <span className="mded__key">{l.key}</span>
                {l.value}
              </>
            ) : (
              l.text || '\u200b'
            )}
          </div>
        ))}
      </div>
      <textarea
        ref={inputRef}
        className="mded__input"
        aria-label={label}
        value={value}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        maxLength={20_000}
        onChange={(e) => onChange(e.target.value)}
        onScroll={(e) => {
          if (behind.current) behind.current.scrollTop = e.currentTarget.scrollTop
        }}
      />
    </div>
  )
}
