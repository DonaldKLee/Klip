/**
 * The box before an action runs (docs/17-actions.md): one field per input, which agent runs it
 * (a small picker when more than one can), and in plain words how many it will send and whether
 * each send asks. Used in the panel and in the quick bar. Main checks the answers and the agent
 * again; this only collects them.
 */

import { useId, useState, type KeyboardEvent } from 'react'
import { countNote, recipientsIn, sendPlan, sendWording } from '@shared/action-file'
import type { ActionFileView, AppSnapshot, SessionView } from '@shared/ipc'
import { UI_NAMES } from '@shared/ui-names'
import { PlayIcon } from './icons'

/** The agents an action can run on: only those whose AI app can run a chat without saving it. */
export function actionAgents(snap: AppSnapshot): SessionView[] {
  const ok = new Set(snap.actions.agents)
  return snap.sessions.filter((s) => ok.has(s.id))
}

/** The agent a run goes to unless the user picks another: the selected one if it can, else the first that can. */
export function defaultActionAgent(snap: AppSnapshot): SessionView | null {
  const agents = actionAgents(snap)
  return agents.find((s) => s.id === snap.selectedId) ?? agents[0] ?? null
}

export function ActionRunForm({ snap, action, onCancel, onStarted, compact = false }: { snap: AppSnapshot; action: ActionFileView; onCancel: () => void; onStarted?: () => void; compact?: boolean }) {
  const [answers, setAnswers] = useState<Record<string, string>>(() => Object.fromEntries(action.inputs.map((x) => [x.name, x.default ?? ''])))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [picked, setPicked] = useState<string | null>(null)
  const uid = useId()
  const agents = actionAgents(snap)
  // A picked agent that has since closed falls back to the usual one.
  const agent = agents.find((s) => s.id === picked) ?? defaultActionAgent(snap)

  const plan = sendPlan(action.desktop === 'act', [...action.recipients, ...recipientsIn(Object.values(answers).join('\n'))])
  const wording = sendWording(plan, agent?.mode ?? snap.approvalMode)
  const note = countNote(plan)
  const busyAgent = Boolean(agent?.taskRunning)
  const lookOnly = action.desktop === 'act' && agent?.lookOnly === true
  const blocked = busy || !agent || busyAgent

  const run = async () => {
    if (blocked || !agent) return
    setBusy(true)
    setError(null)
    const r = await window.kirogo.runActionFile(action.id, answers, agent.id)
    setBusy(false)
    if (r.ok) onStarted?.()
    else setError(r.error)
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      onCancel()
    } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      void run()
    }
  }

  return (
    <form
      className="arun"
      data-compact={compact || undefined}
      aria-label={`Run ${action.name}`}
      onKeyDown={onKeyDown}
      onSubmit={(e) => {
        e.preventDefault()
        void run()
      }}
    >
      {action.inputs.length > 0 && <p className="arun__lede">Answer what helps. Empty boxes are skipped. Your answers go to the agent for this run only.</p>}
      {action.inputs.map((x, i) => (
        <label key={x.name} className="arun__field" htmlFor={`${uid}-${x.name}`}>
          <span className="arun__q">
            {x.question}
            {x.default === null && <span className="arun__opt"> · optional</span>}
          </span>
          <textarea
            id={`${uid}-${x.name}`}
            className="arun__input"
            rows={/list|one per line|who/i.test(x.question) ? 3 : 1}
            maxLength={2000}
            value={answers[x.name] ?? ''}
            autoFocus={i === 0}
            placeholder={x.default ? `Leave empty for “${x.default}”` : 'Leave empty to skip'}
            onChange={(e) => setAnswers((a) => ({ ...a, [x.name]: e.target.value }))}
          />
        </label>
      ))}
      {agents.length > 1 && agent && (
        <div className="arun__agent">
          <label className="arun__q" htmlFor={`${uid}-agent`}>
            Agent
          </label>
          <select id={`${uid}-agent`} className="arun__select" value={agent.id} onChange={(e) => setPicked(e.target.value)}>
            {agents.map((s) => (
              <option key={s.id} value={s.id}>
                {s.taskRunning ? `${s.name} (working)` : s.name}
              </option>
            ))}
          </select>
        </div>
      )}
      <ul className="arun__facts">
        <li data-kind={plan.canSend ? 'send' : 'look'}>{wording}</li>
        {note && <li>{note}</li>}
        {agent ? (
          <li data-kind={busyAgent ? 'warn' : undefined}>
            {busyAgent
              ? `${agent.name} is working. Wait for it to finish${agents.length > 1 ? ', or pick another agent' : ''}.`
              : `Runs ${agents.length > 1 ? 'in' : `on ${agent.name}, in`} a new incognito chat. Pause or Esc stop it at any time.`}
          </li>
        ) : (
          <li data-kind="warn">{snap.sessions.length === 0 ? 'Make an agent first.' : `None of your agents can run ${UI_NAMES.aRoutine}: their AI app saves every chat. Pick another AI app in an agent’s profile.`}</li>
        )}
        {lookOnly && <li data-kind="warn">Remote control is off for {agent?.name}, so it can only look. Turn it on next to the message box first.</li>}
      </ul>
      {error && (
        <p className="arun__error" role="alert">
          {error}
        </p>
      )}
      <div className="arun__actions">
        <span className="arun__hint" aria-hidden="true">
          <kbd>⌘</kbd>
          <kbd>Return</kbd> run · <kbd>esc</kbd> cancel
        </span>
        <button type="button" className="btn btn--secondary btn--small" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="btn btn--primary btn--small" disabled={blocked} autoFocus={action.inputs.length === 0}>
          {busy ? <span className="spinner" aria-hidden="true" /> : <PlayIcon />} Run now
        </button>
      </div>
    </form>
  )
}

/** Whether Run now should show the box first: there is something to fill in, or it may send. */
export function needsRunBox(action: ActionFileView): boolean {
  return action.inputs.length > 0 || action.desktop === 'act'
}
