/**
 * First run, one step at a time. `setupView` (shared, pure) decides which step is open and what
 * each done step says; this file only draws it. Klip never runs a command for the user: sign-in
 * commands are copied. At the end, the finale offers the practice task on this same screen.
 */

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { CLI_HELP } from '@shared/cli-help'
import type { AppSnapshot, BackendInfo } from '@shared/ipc'
import { DISCLOSURE, disclosureTo } from '@shared/privacy'
import { PHASE_WORDS, recommended, setupView, SLOW_PREPARE_MS, type SetupStepView, type StepId } from '@shared/setup-view'
import { Ghost } from '../ghost/Ghost'
import { missingPermissions } from '../shared/RemoteToggle'
import { CheckIcon, CopyIcon, RefreshIcon, WarnIcon } from '../shared/icons'
import appIcon from '../assets/klip/app-icon.png'

/** A command to paste into Terminal, with a button to copy it. Klip never runs it. */
function CopyCommand({ command }: { command: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(command)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // The clipboard can be unavailable; the command is still selectable.
    }
  }
  return (
    <span className="cmd">
      <code className="cmd__text">{command}</code>
      <button type="button" className="btn btn--secondary btn--small" onClick={() => void copy()} aria-label={`Copy ${command}`}>
        {copied ? <CheckIcon /> : <CopyIcon />}
        {copied ? 'Copied' : 'Copy'}
      </button>
    </span>
  )
}

function Mark({ step, n }: { step: SetupStepView; n: number }) {
  if (step.state === 'done') return <CheckIcon />
  if (step.state === 'failed') return <WarnIcon />
  if (step.state === 'active') return <span className="spinner" />
  return <>{n}</>
}

const STATE_WORDS: Record<SetupStepView['state'], string> = { done: 'done', active: 'in progress', todo: 'to do', failed: 'needs attention' }

/** One row of the card: the header, and the body while it is open. */
function SetupStep({ n, step, open, action, headingRef, children }: { n: number; step: SetupStepView; open: boolean; action?: ReactNode; headingRef: (el: HTMLHeadingElement | null) => void; children?: ReactNode }) {
  const title = step.state === 'done' ? (step.summary ?? step.title) : step.title
  return (
    <li className="sstep" data-step={step.id} data-state={step.state} data-open={open || undefined}>
      <div className="sstep__head">
        <span className="sstep__mark" aria-hidden="true">
          <Mark step={step} n={n} />
        </span>
        <h3 className="sstep__title" tabIndex={-1} ref={headingRef}>
          {title}
          <span className="sr-only"> ({STATE_WORDS[step.state]})</span>
        </h3>
        {action}
      </div>
      {open && children && <div className="sstep__body">{children}</div>}
    </li>
  )
}

/** The box for one AI app: install link (when it is not installed) and the sign-in command to copy. */
function AiAppBox({ app, pill }: { app: BackendInfo; pill?: boolean }) {
  const help = CLI_HELP[app.id]
  return (
    <div className="aibox">
      <p className="aibox__name">
        {app.name}
        {pill && <span className="aibox__pill">Recommended</span>}
      </p>
      {!app.installed && (
        <p className="aibox__row">
          1.{' '}
          <a className="btn btn--secondary btn--small" href={help.installUrl} target="_blank" rel="noreferrer">
            Open the install page
          </a>
        </p>
      )}
      <p className="aibox__row">
        {app.installed ? 'Sign in:' : '2. Sign in:'} <CopyCommand command={help.signIn} />
      </p>
      <p className="aibox__help">Paste it in Terminal, sign in, then come back. Klip checks by itself.</p>
    </div>
  )
}

function AiStep({ snap, others, changing }: { snap: AppSnapshot; others: BackendInfo[]; changing: boolean }) {
  const s = snap.setup
  const first = s.backends.find((b) => b.id === recommended(s.backends)) ?? s.backends[0]
  const broken = s.backends.find((b) => b.id === s.selected && b.installed && b.problem) ?? s.backends.find((b) => b.installed && b.problem)
  const ready = s.backends.filter((b) => b.installed && !b.problem)
  if (changing) {
    return (
      <fieldset className="sstep__radios">
        <legend className="sr-only">AI app</legend>
        {ready.map((b) => (
          <label key={b.id} className="sstep__radio">
            <input type="radio" name="ai-app" checked={s.selected === b.id} onChange={() => void window.kirogo.selectBackend(b.id)} />
            {b.name}
          </label>
        ))}
        <p className="sstep__note">Each agent can use a different one later, in its profile.</p>
      </fieldset>
    )
  }
  if (broken) {
    // A heading that reads as a sentence is the problem itself; otherwise name the app and show the problem under it.
    const sentence = /[.!]$/.test(broken.problem ?? '') && (broken.problem ?? '').length < 70
    return (
      <>
        <p className="sstep__text">{sentence ? broken.problem : `${broken.name} isn’t ready.${broken.problem ? ` ${broken.problem}` : ''}`}</p>
        <AiAppBox app={broken} />
        {others.length > 0 && (
          <details className="sstep__more">
            <summary>Use another AI app</summary>
            {others.map((b) => (
              <AiAppBox key={b.id} app={b} />
            ))}
          </details>
        )}
        <p className="sstep__looking">
          <span className="spinner" aria-hidden="true" /> Looking for an AI app…
        </p>
      </>
    )
  }
  return (
    <>
      <p className="sstep__text">Klip uses an AI app you sign in to. It has no AI of its own.</p>
      {first && <AiAppBox app={first} pill />}
      {others.length > 0 && (
        <details className="sstep__more">
          <summary>Use another ({others.map((b) => b.name).join(', ')})</summary>
          {others.map((b) => (
            <AiAppBox key={b.id} app={b} />
          ))}
        </details>
      )}
      <p className="sstep__looking">
        <span className="spinner" aria-hidden="true" /> Looking for an AI app…
      </p>
    </>
  )
}

function ToolsStep({ snap, onTryAgain }: { snap: AppSnapshot; onTryAgain: () => void }) {
  const s = snap.setup
  const p = s.ghostHandsProgress
  const [tick, setTick] = useState(() => Date.now())
  const [details, setDetails] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!p) return
    const t = setInterval(() => setTick(Date.now()), 1000)
    return () => clearInterval(t)
  }, [p])

  if (s.ghostHandsProblem) {
    const showDetails = async () => {
      if (details !== null) return setDetails(null)
      try {
        setDetails((await window.kirogo.getSetupLog()) || 'No details available.')
      } catch {
        setDetails('No details available.')
      }
    }
    return (
      <>
        <p className="sstep__text" role="alert">
          {s.ghostHandsProblem}
        </p>
        <div className="sstep__actions">
          <button type="button" className="btn btn--secondary btn--small" onClick={onTryAgain}>
            Try again
          </button>
          <button type="button" className="linkbtn" aria-expanded={details !== null} onClick={() => void showDetails()}>
            {details !== null ? 'Hide details' : 'Show details'}
          </button>
        </div>
        {details !== null && (
          <>
            <pre className="sstep__log" tabIndex={0} aria-label="Details of the failure">
              {details}
            </pre>
            <button
              type="button"
              className="btn btn--secondary btn--small"
              onClick={() => {
                void navigator.clipboard.writeText(details).then(() => setCopied(true)).catch(() => undefined)
                setTimeout(() => setCopied(false), 2000)
              }}
            >
              {copied ? 'Copied' : 'Copy details'}
            </button>
          </>
        )}
      </>
    )
  }
  if (!p) return <p className="sstep__text">Checking…</p>
  const determinate = p.done !== null && p.total !== null && p.total > 0
  return (
    <div className="sstep__block" aria-busy={!determinate || undefined}>
      <p className="sstep__text">
        {PHASE_WORDS[p.phase]}
        {determinate && <span className="sstep__count"> {p.done} of {p.total}</span>}
      </p>
      <div
        className="sbar"
        data-indeterminate={!determinate || undefined}
        role="progressbar"
        aria-label="Setting up the desktop tools"
        {...(determinate ? { 'aria-valuemin': 0, 'aria-valuemax': p.total!, 'aria-valuenow': p.done! } : {})}
      >
        <span className="sbar__fill" style={determinate ? { width: `${Math.round((p.done! / p.total!) * 100)}%` } : undefined} />
      </div>
      {tick - p.startedAt > SLOW_PREPARE_MS && <p className="sstep__note">This happens once. It needs the internet the first time.</p>}
    </div>
  )
}

function DataStep({ snap }: { snap: AppSnapshot }) {
  const backend = snap.setup.backends.find((b) => b.id === snap.setup.selected)
  return (
    <>
      <p className="sstep__group">Leaves this Mac</p>
      <p className="sstep__note">{disclosureTo(backend?.name ?? 'your AI app')}</p>
      <ul className="sstep__list">
        <li>{DISCLOSURE.sent}</li>
        <li>{DISCLOSURE.sentAfterYes}</li>
      </ul>
      <p className="sstep__group">Stays on this Mac</p>
      <ul className="sstep__list">
        <li>{DISCLOSURE.staysHere}</li>
      </ul>
      <p className="sstep__group">Never</p>
      <ul className="sstep__list">
        <li>{DISCLOSURE.neverRead}</li>
      </ul>
      <details className="sstep__more">
        <summary>Learn more</summary>
        <p className="sstep__note">
          The picture needs a yes unless you started the look yourself (About my screen, Break this down, Hey Klip), or the agent runs on a model on this Mac. Settings → Privacy shows the same list after setup.
        </p>
      </details>
      <div className="sstep__actions sstep__actions--end">
        <button type="button" className="btn btn--primary btn--small" onClick={() => void window.kirogo.acceptDisclosure()}>
          I understand
        </button>
      </div>
    </>
  )
}

/** "You're set." Offered once, at the end of setup: a practice task, or straight to the chat. */
function Finale({ snap, out, onDone }: { snap: AppSnapshot; out: boolean; onDone: () => void }) {
  const primary = useRef<HTMLButtonElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const agent = snap.setup.backends.find((b) => b.id === snap.setup.selected)
  const look = snap.sessions[0]?.look ?? 'mist'
  // Only mention the permissions macOS hasn't granted yet; if both are on, say nothing (audit #2 B8).
  const missing = missingPermissions(snap)
  // Focus goes to the main button if it was on this screen (or nowhere), never pulled from elsewhere.
  useEffect(() => {
    const a = document.activeElement
    if (!a || a === document.body || root.current?.contains(a)) primary.current?.focus()
  }, [])
  return (
    <div className="setup setup--finale" ref={root}>
      <Ghost look={look} status="done" costume={null} size={88} badge={false} wave />
      <h2 className="setup__title">You’re set.</h2>
      {out ? (
        <>
          <p className="setup__sub">{agent?.name ?? 'Your AI app'} has used all of its limit, so the practice task can’t run right now.</p>
          <div className="setup__buttons">
            <button ref={primary} type="button" className="btn btn--primary" onClick={onDone}>
              Go to chat
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="setup__sub">Watch an agent work first?</p>
          <p className="setup__intro">It opens a practice form and a practice receipt, fills in the form, and asks before the last step. Nothing of yours is touched.</p>
          {missing.length > 0 && (
            <div className="setup__intro">
              <p>macOS will ask for {missing.length === 2 ? 'two permissions' : 'one permission'} when it starts:</p>
              <ul className="sstep__list">
                {missing.includes('accessibility') && <li>Accessibility, to read button names and move the mouse</li>}
                {missing.includes('screenRecording') && <li>Screen Recording, to see the screen</li>}
              </ul>
            </div>
          )}
          <div className="setup__buttons">
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => {
                void window.kirogo.skipPractice()
                onDone()
              }}
            >
              Skip to chat
            </button>
            <button
              ref={primary}
              type="button"
              className="btn btn--primary"
              onClick={() => {
                void window.kirogo.startPractice()
                onDone()
              }}
            >
              Try a practice task
            </button>
          </div>
        </>
      )}
      <p className="setup__record" aria-label="Set up">
        <span>✓ {agent?.name ?? 'AI app'}</span> <span>✓ Desktop tools</span> <span>✓ Data</span>
      </p>
    </div>
  )
}

export function SetupSteps({ snap, out, onFinaleDone }: { snap: AppSnapshot; out: boolean; onFinaleDone: () => void }) {
  const s = snap.setup
  const view = setupView(snap, out)
  const [rechecking, setRechecking] = useState(false)
  const [changing, setChanging] = useState(false)
  const [announce, setAnnounce] = useState('')
  const checking = s.checking || rechecking
  const headings = useRef<Partial<Record<StepId, HTMLHeadingElement | null>>>({})
  const prevOpen = useRef<StepId | null>(view.open)
  const focusIn = useRef<StepId | null>(null)

  const recheck = async () => {
    setRechecking(true)
    try {
      await window.kirogo.recheckSetup()
    } finally {
      setRechecking(false)
    }
  }

  // While the AI app step is open and the panel is showing, look again every 3 seconds.
  useEffect(() => {
    if (view.open !== 'ai') return
    const t = setInterval(() => {
      if (document.visibilityState === 'visible' && !snap.setup.checking) void window.kirogo.recheckSetup()
    }, 3000)
    return () => clearInterval(t)
  }, [view.open, snap.setup.checking])

  // A step finished: say so once, and move focus on only when it was in the step that closed.
  useLayoutEffect(() => {
    const before = prevOpen.current
    if (before === view.open) return
    prevOpen.current = view.open
    const done = before ? view.steps.find((x) => x.id === before) : null
    const now = view.open ? view.steps.find((x) => x.id === view.open) : null
    if (done?.state === 'done' && now) setAnnounce(`${done.summary}. Step ${view.position} of 3: ${now.title}`)
    else if (done?.state === 'done' && !now) setAnnounce('Everything is set up.')
    const active = document.activeElement
    if (focusIn.current === before && before && (!active || active === document.body) && view.open) headings.current[view.open]?.focus()
  }, [view.open, view.position, view.steps])

  if (view.finale) return <Finale snap={snap} out={view.finale === 'out_of_limit'} onDone={onFinaleDone} />

  const aiStep = view.steps[0]!
  const ready = s.backends.filter((b) => b.installed && !b.problem)
  const brokenId = s.backends.find((b) => b.id === s.selected && b.installed && b.problem)?.id ?? s.backends.find((b) => b.installed && b.problem)?.id
  const shownId = brokenId ?? recommended(s.backends)
  const others = s.backends.filter((b) => b.id !== shownId)
  // The data step is readable while the tools are still being built (Requirement 3.6).
  const dataOpen = view.open === 'data' || (view.open === 'tools' && view.steps[1]!.state === 'active' && view.steps[2]!.state === 'todo')

  return (
    <div className="setup">
      <img className="setup__icon" src={appIcon} width={64} height={64} alt="" draggable={false} />
      <h2 className="setup__title">Wake up Klip</h2>
      <p className="setup__intro">Three things to set up, once.</p>
      <p className="setup__position">Step {view.position} of 3</p>
      <ol
        className="sstepper"
        onFocusCapture={(e) => {
          const li = (e.target as HTMLElement).closest('li.sstep')
          focusIn.current = (li && li.getAttribute('data-step')) as StepId | null
        }}
      >
        <SetupStep
          n={1}
          step={aiStep}
          open={view.open === 'ai' || changing}
          headingRef={(el) => (headings.current.ai = el)}
          action={aiStep.state === 'done' && ready.length > 1 ? (
            <button type="button" className="linkbtn sstep__action" aria-expanded={changing} onClick={() => setChanging((c) => !c)}>
              {changing ? 'Done' : 'Change'}
            </button>
          ) : undefined}
        >
          <AiStep snap={snap} others={others} changing={changing} />
        </SetupStep>
        <SetupStep n={2} step={view.steps[1]!} open={view.open === 'tools'} headingRef={(el) => (headings.current.tools = el)}>
          <ToolsStep snap={snap} onTryAgain={() => void recheck()} />
        </SetupStep>
        <SetupStep n={3} step={view.steps[2]!} open={dataOpen} headingRef={(el) => (headings.current.data = el)}>
          <DataStep snap={snap} />
        </SetupStep>
      </ol>
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announce}
      </div>
      <button type="button" className="btn btn--secondary setup__recheck" onClick={() => void recheck()} disabled={checking}>
        {checking ? <span className="spinner" aria-hidden="true" /> : <RefreshIcon />}
        {checking ? 'Checking…' : 'Check again'}
      </button>
    </div>
  )
}
