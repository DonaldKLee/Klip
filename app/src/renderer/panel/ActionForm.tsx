/**
 * The action editor's form: the action file as fields. Every change writes the file text back
 * (shared/action-form.ts), so saving and approving work on exactly the text "Edit as file" shows.
 */

import { useId, useState } from 'react'
import { ACTION_FILE_LIMITS } from '@shared/action-file'
import { UI_NAMES } from '@shared/ui-names'
import { hasMore, type ActionForm, type FormQuestion } from '@shared/action-form'
import { CloseIcon, PlusIcon } from '../shared/icons'

export function ActionFormFields({ form, onChange }: { form: ActionForm; onChange: (f: ActionForm) => void }) {
  const id = useId()
  const [more, setMore] = useState(() => hasMore(form))
  const set = <K extends keyof ActionForm>(k: K, v: ActionForm[K]) => onChange({ ...form, [k]: v })
  const setQ = (i: number, q: Partial<FormQuestion>) => set('questions', form.questions.map((x, k) => (k === i ? { ...x, ...q } : x)))
  const full = form.questions.length >= ACTION_FILE_LIMITS.inputs

  return (
    <div className="aform">
      <Field id={`${id}-name`} label="Name">
        <input id={`${id}-name`} className="aform__input" value={form.name} maxLength={ACTION_FILE_LIMITS.name} placeholder="For example: Weekly report" onChange={(e) => set('name', e.target.value)} />
      </Field>

      <Field id={`${id}-goal`} label="What should it do?" note="Say what “done” looks like.">
        <textarea id={`${id}-goal`} className="aform__input" rows={2} value={form.goal} placeholder="For example: Copy this week’s sales totals from my sheet into the team update." onChange={(e) => set('goal', e.target.value)} />
      </Field>

      <Field id={`${id}-steps`} label="Steps" note="One step per line. They’re numbered for you.">
        <textarea id={`${id}-steps`} className="aform__input aform__input--lines" rows={4} value={form.steps} placeholder={'Open the sales sheet\nCopy the total for this week\nPaste it into the team update'} onChange={(e) => set('steps', e.target.value)} />
      </Field>

      <fieldset className="aform__field">
        <legend className="aform__label">Questions to ask each run</legend>
        <p className="aform__note">Klip asks these when you press Run, so one routine works for different weeks, people or files.</p>
        {form.questions.length > 0 && (
          <ul className="aform__questions">
            {form.questions.map((q, i) => (
              <li key={i} className="aform__question">
                <input className="aform__input" aria-label={`Question ${i + 1}`} value={q.question} placeholder="For example: Which week?" onChange={(e) => setQ(i, { question: e.target.value })} />
                <input className="aform__input aform__input--default" aria-label={`Default answer for question ${i + 1}`} value={q.default} placeholder="Default (optional)" onChange={(e) => setQ(i, { default: e.target.value })} />
                <button type="button" className="aform__remove" aria-label={`Remove question ${i + 1}`} title="Remove" onClick={() => set('questions', form.questions.filter((_, k) => k !== i))}>
                  <CloseIcon />
                </button>
              </li>
            ))}
          </ul>
        )}
        <button type="button" className="btn btn--secondary btn--small aform__add" disabled={full} onClick={() => set('questions', [...form.questions, { name: '', question: '', default: '' }])}>
          <PlusIcon /> {full ? `Up to ${ACTION_FILE_LIMITS.inputs} questions` : 'Add question'}
        </button>
      </fieldset>

      <Field id={`${id}-sources`} label="Where to look" note="Websites, folders or apps. One per line. Optional.">
        <textarea id={`${id}-sources`} className="aform__input aform__input--lines" rows={2} value={form.sources} placeholder={'Google Sheets\n~/Documents/Reports'} onChange={(e) => set('sources', e.target.value)} />
      </Field>

      <Field id={`${id}-context`} label="Facts it can use" note="Your name, what you prefer, anything it should know. One per line. Optional.">
        <textarea id={`${id}-context`} className="aform__input aform__input--lines" rows={2} value={form.context} placeholder="My team is called Growth" onChange={(e) => set('context', e.target.value)} />
      </Field>

      <label className="aform__switch irow irow--switch">
        <span className="irow__text">
          <span className="irow__label">Can click and type</span>
          <span className="irow__help">{form.canAct ? 'Uses your apps while you watch. Sends and submits ask you first.' : 'Only looks at your screen and answers. It can’t click, type or send.'}</span>
        </span>
        <input type="checkbox" role="switch" checked={form.canAct} onChange={(e) => set('canAct', e.target.checked)} />
      </label>

      <details className="aform__more" open={more} onToggle={(e) => setMore(e.currentTarget.open)}>
        <summary>More options</summary>
        <div className="aform__more-body">
          <Field id={`${id}-about`} label="Short description" note={`Shown in the ${UI_NAMES.routines} list.`}>
            <input id={`${id}-about`} className="aform__input" value={form.about} maxLength={ACTION_FILE_LIMITS.about} onChange={(e) => set('about', e.target.value)} />
          </Field>
          <Field id={`${id}-messages`} label="Messages to send" note="Where, to whom and what to say. Each send asks you first.">
            <textarea id={`${id}-messages`} className="aform__input" rows={2} value={form.messages} placeholder="Slack #growth: this week’s total, one line" onChange={(e) => set('messages', e.target.value)} />
          </Field>
          <Field id={`${id}-checks`} label="How to tell it worked">
            <textarea id={`${id}-checks`} className="aform__input" rows={2} value={form.checks} onChange={(e) => set('checks', e.target.value)} />
          </Field>
          <Field id={`${id}-output`} label="What to report back">
            <textarea id={`${id}-output`} className="aform__input" rows={2} value={form.output} onChange={(e) => set('output', e.target.value)} />
          </Field>
          <Field id={`${id}-stop`} label="Stop and ask me if">
            <textarea id={`${id}-stop`} className="aform__input" rows={2} value={form.stopIf} onChange={(e) => set('stopIf', e.target.value)} />
          </Field>
          <Field id={`${id}-never`} label="Never">
            <textarea id={`${id}-never`} className="aform__input" rows={2} value={form.never} placeholder="Pay for anything" onChange={(e) => set('never', e.target.value)} />
          </Field>
        </div>
      </details>
    </div>
  )
}

function Field({ id, label, note, children }: { id: string; label: string; note?: string; children: React.ReactNode }) {
  return (
    <div className="aform__field">
      <label className="aform__label" htmlFor={id}>
        {label}
      </label>
      {children}
      {note && <p className="aform__note">{note}</p>}
    </div>
  )
}
