/**
 * Routines (docs/10-proactive-mode-lld.md, section 13.3; docs/16-routine-files.md): what the
 * assistant does at set times and moments. Routine files come first (a document you write, which
 * Klip offers at its time); below them the rules behind Klip's suggestions. Each row says, in plain
 * words, when it fires and what it does. Main checks everything; nothing here is trusted.
 */

import { useEffect, useState } from 'react'
import { relativeTime } from '@shared/chats'
import { GROUPS, groupOf } from '@shared/groups'
import type { AppSnapshot, RoutineFileView, RoutineView } from '@shared/ipc'
import { summarize } from '@shared/routine-summary'

type TriggerKind = 'state' | 'app' | 'title' | 'agent' | 'time' | 'calendar' | 'meeting'
type ActionKind = 'none' | 'glance' | 'task' | 'url' | 'shortcut' | 'timer'

const STATES = [
  ['focused', 'focused'],
  ['distracted', 'distracted'],
  ['idle', 'idle'],
  ['waiting_on_agent', 'waiting on an agent'],
  ['winding_down', 'winding down'],
  ['meeting', 'in a meeting'],
] as const
const ASK_PLACEHOLDER = 'Anything I should know? Return to start'
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const

export function Routines({ snap }: { snap: AppSnapshot | null }) {
  const [adding, setAdding] = useState(false)
  if (!snap) return <div className="routines" aria-busy="true" />
  const p = snap.proactive
  return (
    <div className="routines">
      {!p.settings.on && <p className="section__note">The assistant is off, so routines don’t offer themselves. Turn it on under Suggestions. You can still run a routine yourself.</p>}
      <RoutineFilesSection files={p.routineFiles} dir={p.routineFilesDir} />
      <h3 className="ihead ihead--scope">Suggestions Klip makes by itself</h3>
      <p className="scope-note">The rules behind the suggestions you see. Switch one off to stop it, or add your own in a sentence.</p>
      <ul className="routines__list">
        {p.recipes.map((r) => {
          const g = groupOf(r.recipe.id)
          return <Row key={r.recipe.id} r={r} groupOff={g && !p.settings.groups[g] ? GROUPS.find((x) => x.id === g)!.name : null} />
        })}
      </ul>
      <div className="routines__actions">
        {!adding && (
          <button type="button" className="btn btn--primary btn--small" onClick={() => setAdding(true)}>
            New routine
          </button>
        )}
      </div>
      {adding && <RoutineForm onDone={() => setAdding(false)} />}
      <p className="section__note">You can also ask an agent in plain words, like “when I open Figma, open my design notes”. It shows you the routine to approve first.</p>
    </div>
  )
}

/** Routine files: documents the user writes (docs/16-routine-files.md). */
function RoutineFilesSection({ files, dir }: { files: RoutineFileView[]; dir: string | null }) {
  // The folder changes in another program: look again now, when Klip comes back to the front, and every 2 seconds while this is open.
  useEffect(() => {
    const look = () => void window.kirogo.reloadRoutineFiles()
    look()
    const t = setInterval(look, 2000)
    window.addEventListener('focus', look)
    return () => {
      clearInterval(t)
      window.removeEventListener('focus', look)
    }
  }, [])
  const [error, setError] = useState<string | null>(null)
  const make = async (kind: 'daily' | 'weekly') => {
    const r = await window.kirogo.newRoutineFile(kind)
    setError(r.ok ? null : r.error)
  }
  return (
    <section className="rfiles" aria-labelledby="rfiles-h">
      <h3 id="rfiles-h" className="ihead ihead--scope">
        Routine files
      </h3>
      <p className="scope-note">A routine written like a lab report: what to check and where, what to remember, what to do, and what to send, to whom, in what words. Klip offers it at its time and runs it when you tap Run it. A file can only make an agent more careful, never less: it can’t change your approvals.</p>
      <div className="routines__actions">
        <button type="button" className="btn btn--primary btn--small" onClick={() => void make('daily')}>
          New daily routine
        </button>
        <button type="button" className="btn btn--secondary btn--small" onClick={() => void make('weekly')}>
          New weekly routine
        </button>
        <button type="button" className="btn btn--secondary btn--small" onClick={() => void window.kirogo.openRoutinesFolder()} title={dir ?? undefined}>
          Open folder
        </button>
      </div>
      {error && <p className="routine__flag routine__flag--bad">{error}</p>}
      {files.length === 0 ? (
        <ol className="rfiles__steps">
          <li>
            Click <strong>New daily routine</strong>. It makes an example file.
          </li>
          <li>
            Click <strong>Edit file</strong> on it, change it to what you want, and save.
          </li>
          <li>
            Come back here, read what it will do, and click <strong>Approve and turn on</strong>.
          </li>
        </ol>
      ) : (
        <ul className="routines__list">
          {files.map((f) => (
            <FileRow key={f.id} f={f} />
          ))}
        </ul>
      )}
    </section>
  )
}

const FILE_STATUS: Record<RoutineFileView['status'], string> = { new: 'Needs your review', changed: 'Changed: review again', off: 'Off', ready: 'On', invalid: 'Can’t use' }

function FileRow({ f }: { f: RoutineFileView }) {
  const [error, setError] = useState<string | null>(null)
  const [asking, setAsking] = useState(false)
  const [answer, setAnswer] = useState('')
  const [started, setStarted] = useState(false)
  const run = async (text: string) => {
    const r = await window.kirogo.runRoutineFile(f.id, text)
    setError(r.ok ? null : r.error)
    setStarted(r.ok)
    if (r.ok) setAsking(false)
  }
  const review = f.status === 'new' || f.status === 'changed'
  const toggle = async (on: boolean) => {
    const r = await window.kirogo.setRoutineFileEnabled(f.id, on)
    setError(r.ok ? null : r.error)
  }
  return (
    <li className="routine" data-off={f.status === 'off' || f.status === 'invalid' || undefined}>
      <div className="routine__head">
        <span className="routine__name">{f.name}</span>
        <span className="routine__status" data-status={f.status}>
          {FILE_STATUS[f.status]}
        </span>
        {(f.status === 'ready' || f.status === 'off') && (
          <input type="checkbox" role="switch" checked={f.status === 'ready'} onChange={(e) => void toggle(e.target.checked)} aria-label={`${f.name} on`} />
        )}
      </div>
      {f.status === 'invalid' ? (
        <p className="routine__flag routine__flag--bad">
          {f.fileName}: {f.error}
        </p>
      ) : (
        <>
          <p className="routine__summary">{f.schedule}.</p>
          {review && (
            <>
              <p className="routine__flag">{f.status === 'new' ? 'It won’t run until you review it.' : 'The file is different from the one you approved, so it won’t run until you review it again.'}</p>
              <ul className="routine__lines">
                {f.lines.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
      {error && <p className="routine__flag routine__flag--bad">{error}</p>}
      {started && <p className="routine__meta">Started. The chat opens with the answer when it finishes.</p>}
      {asking && (
        <form
          className="routine__ask"
          onSubmit={(e) => {
            e.preventDefault()
            void run(answer)
          }}
        >
          <label className="sr-only" htmlFor={`rf-${f.id}`}>
            {f.inputs.join(' ')}
          </label>
          <input id={`rf-${f.id}`} className="input" value={answer} maxLength={1000} placeholder={f.inputs.join(' · ')} autoFocus onChange={(e) => setAnswer(e.target.value)} />
          <button type="submit" className="btn btn--primary btn--small">
            Start
          </button>
        </form>
      )}
      <div className="routine__actions">
        {review && (
          <button type="button" className="btn btn--primary btn--small" onClick={async () => setError((await window.kirogo.approveRoutineFile(f.id, true).then((r) => (r.ok ? null : r.error))))}>
            Approve and turn on
          </button>
        )}
        {(f.status === 'ready' || f.status === 'off') && !asking && (
          <button type="button" className="btn btn--secondary btn--small" onClick={() => (f.inputs.length ? setAsking(true) : void run(''))}>
            Run it now
          </button>
        )}
        <button type="button" className="btn btn--secondary btn--small" onClick={() => void window.kirogo.openRoutineFile(f.id)}>
          Edit file
        </button>
        <button type="button" className="linkbtn" onClick={() => void window.kirogo.revealRoutineFile(f.id)}>
          Show in Finder
        </button>
      </div>
    </li>
  )
}

function Row({ r, groupOff }: { r: RoutineView; groupOff: string | null }) {
  const [confirm, setConfirm] = useState(false)
  const builtin = r.recipe.origin === 'builtin'
  const seen = r.sinceWipe.shown + r.sinceWipe.tapped + r.sinceWipe.dismissed > 0
  return (
    <li className="routine" data-off={!r.recipe.enabled || undefined}>
      <label className="routine__head">
        <span className="routine__name">{r.recipe.name}</span>
        <input type="checkbox" role="switch" checked={r.recipe.enabled} onChange={(e) => void window.kirogo.setRecipeEnabled(r.recipe.id, e.target.checked)} aria-label={`${r.recipe.name} on`} />
      </label>
      <p className="routine__summary">{summarize(r.recipe)}</p>
      <details className="routine__details">
        <summary>Details</summary>
        <ul className="routine__lines">
          {r.lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </details>
      <p className="routine__meta">
        {r.lastFired ? `Last ran ${relativeTime(r.lastFired, Date.now())}.` : 'Hasn’t run since you opened the lid.'}
        {seen && ` Since then: shown ${r.sinceWipe.shown}, tapped ${r.sinceWipe.tapped}, dismissed ${r.sinceWipe.dismissed}.`}
        {r.recipe.auto && ' Opens or runs things without asking.'}
      </p>
      {r.rest && (
        <p className="routine__flag">
          {r.rest}{' '}
          <button type="button" className="routine__forget" onClick={() => void window.kirogo.forgetReactions(r.recipe.id)}>
            Forget
          </button>
        </p>
      )}
      {r.problem && <p className="routine__flag routine__flag--bad">{r.problem}</p>}
      {groupOff && r.recipe.enabled && <p className="routine__flag">{groupOff} is off under Suggestions, so this won’t run.</p>}
      <div className="routine__actions">
        {confirm ? (
          <>
            <span>{builtin ? 'Put it back how it shipped?' : 'Delete this routine?'}</span>
            <button type="button" className="linkbtn" onClick={() => setConfirm(false)}>
              Cancel
            </button>
            <button type="button" className="linkbtn linkbtn--danger" onClick={() => void window.kirogo.deleteRecipe(r.recipe.id)}>
              {builtin ? 'Reset' : 'Delete'}
            </button>
          </>
        ) : (
          <button type="button" className="linkbtn" onClick={() => setConfirm(true)}>
            {builtin ? 'Reset' : 'Delete'}
          </button>
        )}
      </div>
    </li>
  )
}

function RoutineForm({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState('')
  const [trigger, setTrigger] = useState<TriggerKind>('state')
  const [state, setState] = useState<string>('focused')
  const [forMin, setForMin] = useState(30)
  const [bundleId, setBundleId] = useState('')
  const [contains, setContains] = useState('')
  const [agent, setAgent] = useState<'any' | 'claude' | 'codex' | 'helper'>('any')
  const [at, setAt] = useState('09:00')
  const [days, setDays] = useState<string[]>(['mon', 'tue', 'wed', 'thu', 'fri'])
  const [before, setBefore] = useState(5)
  const [edge, setEdge] = useState<'start' | 'end'>('start')
  const [say, setSay] = useState('')
  const [mood, setMood] = useState<'' | 'glow' | 'droop' | 'sleepy' | 'cheer'>('')
  const [action, setAction] = useState<ActionKind>('none')
  const [label, setLabel] = useState('')
  const [detail, setDetail] = useState('')
  const [auto, setAuto] = useState(false)
  const [askFirst, setAskFirst] = useState(false)
  const [cooldown, setCooldown] = useState(60)
  const [error, setError] = useState<string | null>(null)

  const when = (): unknown => {
    switch (trigger) {
      case 'state':
        return { on: 'state', state, forMin }
      case 'app':
        return { on: 'app', bundleId: bundleId.trim() }
      case 'title':
        return { on: 'title', bundleId: 'browser', contains }
      case 'agent':
        return { on: 'agent', agent, event: 'stop' }
      case 'time':
        return { on: 'time', at, days }
      case 'calendar':
        return { on: 'calendar', minutesBefore: before }
      case 'meeting':
        return { on: 'meeting', edge }
    }
  }
  const then = (): unknown => {
    switch (action) {
      case 'glance':
        return { do: 'glance', question: detail, ...(askFirst ? { ask: ASK_PLACEHOLDER } : {}) }
      case 'task':
        return { do: 'task', prompt: detail, ...(askFirst ? { ask: ASK_PLACEHOLDER } : {}) }
      case 'url':
        return { do: 'open', target: { kind: 'url', url: detail.trim() } }
      case 'shortcut':
        return { do: 'shortcut', name: detail.trim() }
      case 'timer':
        return { do: 'timer', minutes: Number(detail) || 25 }
      default:
        return null
    }
  }
  const save = async () => {
    const steps: unknown[] = []
    if (mood) steps.push({ do: 'mood', mood })
    const choice = then()
    if (say.trim()) steps.push({ do: 'say', text: say, ...(choice ? { choices: [{ label: label || 'Do it', then: choice }, { label: 'Not now', then: null }] } : {}) })
    else if (choice) steps.push(choice)
    const r = await window.kirogo.saveRecipe({ name, when: when(), conditions: [], steps, cooldownMin: cooldown, auto: auto && (action === 'url' || action === 'shortcut') })
    if (r.ok) onDone()
    else setError(r.error)
  }

  return (
    <form
      className="routine-form"
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      <label className="field">
        <span>Name</span>
        <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Stretch break" required />
      </label>

      <fieldset className="field">
        <legend>When</legend>
        <select className="select" value={trigger} onChange={(e) => setTrigger(e.target.value as TriggerKind)}>
          <option value="state">I’ve been…</option>
          <option value="app">An app comes to the front</option>
          <option value="title">A browser tab title contains…</option>
          <option value="agent">An AI app finishes</option>
          <option value="time">At a time</option>
          <option value="calendar">Before a calendar event</option>
          <option value="meeting">A call starts or ends</option>
        </select>
        {trigger === 'state' && (
          <span className="field__row">
            <select className="select" value={state} onChange={(e) => setState(e.target.value)} aria-label="State">
              {STATES.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
            for <input type="number" min={1} max={240} value={forMin} onChange={(e) => setForMin(Number(e.target.value))} aria-label="Minutes" /> min
          </span>
        )}
        {trigger === 'app' && <input value={bundleId} onChange={(e) => setBundleId(e.target.value)} placeholder="Bundle id, like com.figma.Desktop" aria-label="App bundle id" />}
        {trigger === 'title' && <input value={contains} maxLength={64} onChange={(e) => setContains(e.target.value)} placeholder="Words in the title, like “inbox (”" aria-label="Title contains" />}
        {trigger === 'agent' && (
          <select className="select" value={agent} onChange={(e) => setAgent(e.target.value as typeof agent)} aria-label="Which AI app">
            <option value="any">Any AI app</option>
            <option value="claude">Claude Code</option>
            <option value="codex">Codex</option>
            <option value="helper">One of my agents</option>
          </select>
        )}
        {trigger === 'time' && (
          <span className="field__row">
            <input type="time" value={at} onChange={(e) => setAt(e.target.value)} aria-label="Time" />
            {DAYS.map((d) => (
              <label key={d} className="day">
                <input type="checkbox" checked={days.includes(d)} onChange={(e) => setDays(e.target.checked ? [...days, d] : days.filter((x) => x !== d))} />
                {d}
              </label>
            ))}
          </span>
        )}
        {trigger === 'calendar' && (
          <span className="field__row">
            <input type="number" min={1} max={60} value={before} onChange={(e) => setBefore(Number(e.target.value))} aria-label="Minutes before" /> minutes before (turn on “Use my calendar”)
          </span>
        )}
        {trigger === 'meeting' && (
          <select className="select" value={edge} onChange={(e) => setEdge(e.target.value as 'start' | 'end')} aria-label="Start or end">
            <option value="start">A call starts</option>
            <option value="end">A call ends</option>
          </select>
        )}
      </fieldset>

      <fieldset className="field">
        <legend>Then</legend>
        <input value={say} maxLength={140} onChange={(e) => setSay(e.target.value)} placeholder="Say something (optional)" aria-label="What the agent says" />
        <select className="select" value={mood} onChange={(e) => setMood(e.target.value as typeof mood)} aria-label="Mood">
          <option value="">No mood change</option>
          <option value="glow">Glow</option>
          <option value="cheer">Cheer</option>
          <option value="sleepy">Sleepy</option>
          <option value="droop">Droop</option>
        </select>
        <select className="select" value={action} onChange={(e) => setAction(e.target.value as ActionKind)} aria-label="Action">
          <option value="none">Nothing else</option>
          <option value="glance">Offer to look at my screen</option>
          <option value="task">Offer to ask the agent something</option>
          <option value="url">Open a web page</option>
          <option value="shortcut">Run a Shortcut</option>
          <option value="timer">Start a timer</option>
        </select>
        {action !== 'none' && (
          <input
            value={detail}
            onChange={(e) => setDetail(e.target.value)}
            aria-label="Details"
            placeholder={{ glance: 'Question about the screen', task: 'What to ask the agent', url: 'https://…', shortcut: 'Shortcut name', timer: 'Minutes', none: '' }[action]}
          />
        )}
        {action !== 'none' && say.trim() && <input value={label} maxLength={32} onChange={(e) => setLabel(e.target.value)} placeholder="Button label, like “Look”" aria-label="Button label" />}
        {(action === 'url' || action === 'shortcut') && (
          <label className="day">
            <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Do this without asking
          </label>
        )}
        {(action === 'glance' || action === 'task') && say.trim() && (
          <label className="day">
            <input type="checkbox" checked={askFirst} onChange={(e) => setAskFirst(e.target.checked)} /> Let me add details first
          </label>
        )}
        {(action === 'glance' || action === 'task') && <p className="setting__help">Only runs when you tap. It asks your AI app, so it uses tokens.</p>}
      </fieldset>

      <label className="field field--inline">
        <span>At most once every</span>
        <input type="number" min={5} max={10080} value={cooldown} onChange={(e) => setCooldown(Number(e.target.value))} aria-label="Cooldown minutes" />
        <span>minutes</span>
      </label>

      {error && (
        <p className="section__error" role="alert">
          {error}
        </p>
      )}
      <div className="pact__actions">
        <button type="button" className="btn btn--secondary btn--small" onClick={onDone}>
          Cancel
        </button>
        <button type="submit" className="btn btn--primary btn--small">
          Save routine
        </button>
      </div>
    </form>
  )
}
