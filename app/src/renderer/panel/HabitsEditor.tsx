/**
 * habits.md in Klip's editor (D68, docs/20-habit-memory.md section 3.2): the same tinted text box
 * as the routine editor. It says at once what is wrong and on which line, saves with Save or ⌘S,
 * and asks before throwing away unsaved text. Saving keeps Rules byte for byte; Klip writes its
 * own two sections again from the log and shows the file as it saved it. A line deleted from
 * What Klip noticed is forgotten for good (until Forget the forgotten).
 */

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { parseHabits } from '@shared/habits-file'
import { BackIcon } from '../shared/icons'
import { errorLineOf, lineRange } from '../shared/mdHighlight'
import { MdEditor } from './RoutineEditor'

/** Text typed but not saved, kept while you look at something else in Klip. Memory only. */
let draft: { text: string; base: string } | null = null

export function HabitsEditor({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState('')
  const [saved, setSaved] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ text: string; line: number | null } | null>(null)
  const [done, setDone] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const input = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    void window.kirogo.readHabits().then((r) => {
      if (r.ok) {
        // A draft from before is kept only if the file hasn't changed under it.
        setText(draft && draft.base === r.text ? draft.text : r.text)
        setSaved(r.text)
      } else setError({ text: r.error, line: r.line })
      setLoading(false)
    })
  }, [])

  const parsed = useMemo(() => parseHabits(text), [text])
  const problem = parsed.ok ? null : parsed.error
  const dirty = saved !== null && text !== saved
  useEffect(() => {
    if (loading || saved === null) return
    draft = dirty ? { text, base: saved } : null
  }, [loading, dirty, text, saved])

  const save = async () => {
    setBusy(true)
    setError(null)
    const r = await window.kirogo.saveHabits(text)
    setBusy(false)
    if (!r.ok) return setError({ text: r.error, line: r.line })
    // What Klip wrote back: its own sections from the log, Rules as typed.
    setText(r.text)
    setSaved(r.text)
    draft = null
    setDone(true)
  }

  const goToLine = (line: number) => {
    const el = input.current
    if (!el) return
    const r = lineRange(text, line)
    el.focus()
    el.setSelectionRange(r.start, r.end)
  }

  const can = parsed.ok && !busy && !loading && saved !== null
  const back = () => (dirty ? setLeaving(true) : onClose())
  const onKeyDown = (e: KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault()
      if (can && dirty) void save()
    }
  }
  const errLine = errorLineOf(problem) ?? (error?.line ?? null)

  return (
    <section className="reditor" aria-label="Edit habits.md" onKeyDown={onKeyDown}>
      <header className="reditor__head">
        <button type="button" className="linkbtn reditor__back" onClick={back}>
          <BackIcon /> Settings
        </button>
        <h2 className="reditor__title">habits.md</h2>
      </header>
      <p className="reditor__status">Rules are yours, and Klip never changes them. Delete a line under What Klip noticed to make Klip forget it.</p>

      {loading ? (
        <div className="reditor__loading" aria-busy="true">
          <span className="skeleton skeleton--block" />
        </div>
      ) : (
        <MdEditor
          value={text}
          onChange={(v) => {
            setText(v)
            setDone(false)
          }}
          errorLine={errLine}
          inputRef={input}
          label="habits.md text"
        />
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
        ) : done && !dirty ? (
          'Saved. Klip wrote its own sections again from what it logged.'
        ) : parsed.ok ? (
          `${parsed.doc.noticed.length} ${parsed.doc.noticed.length === 1 ? 'thing' : 'things'} noticed. ${rulesWords(parsed.rules.never.length + parsed.rules.quiet.length + (parsed.rules.maxPerDay === null ? 0 : 1))}`
        ) : null}
      </p>
      {error && (
        <p className="reditor__status" data-bad role="alert">
          {error.text}
          {error.line !== null && errorLineOf(problem) === null && (
            <button type="button" className="linkbtn" onClick={() => goToLine(error.line!)}>
              Go to line {error.line}
            </button>
          )}
        </p>
      )}

      <footer className="reditor__foot">
        {leaving ? (
          <>
            <span>Leave without saving?</span>
            <button type="button" className="btn btn--secondary btn--small" autoFocus onClick={() => setLeaving(false)}>
              Keep editing
            </button>
            <button
              type="button"
              className="btn btn--danger btn--small"
              onClick={() => {
                draft = null
                onClose()
              }}
            >
              Discard
            </button>
          </>
        ) : (
          <>
            <button type="button" className="linkbtn aeditor__delete" onClick={() => void window.kirogo.openHabitsFolder()}>
              Show the folder
            </button>
            <button type="button" className="btn btn--primary btn--small" disabled={!can || !dirty} onClick={() => void save()} title="Save (⌘S)">
              {busy ? 'Saving…' : dirty ? 'Save' : 'Saved'}
            </button>
          </>
        )}
      </footer>
    </section>
  )
}

function rulesWords(n: number): string {
  return n === 0 ? 'No rules of your own yet.' : `${n} ${n === 1 ? 'rule' : 'rules'} of your own.`
}
