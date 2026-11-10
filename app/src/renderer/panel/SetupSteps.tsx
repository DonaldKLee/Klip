import { useState, type ReactNode } from 'react'
import type { AppSnapshot } from '@shared/ipc'
import { CLI_HELP } from '@shared/cli-help'
import { CheckIcon, CopyIcon, RefreshIcon } from '../shared/icons'
import appIcon from '../assets/klip/app-icon.png'

type StepState = 'done' | 'todo' | 'checking'

function Step({ n, state, title, children }: { n: number; state: StepState; title: string; children?: ReactNode }) {
  return (
    <li className="step" data-state={state}>
      <span className="step__mark" aria-hidden="true">
        {state === 'done' ? <CheckIcon /> : state === 'checking' ? <span className="spinner" /> : n}
      </span>
      <div className="step__body">
        <h3 className="step__title">
          {title}
          <span className="sr-only">{state === 'done' ? ' (done)' : state === 'checking' ? ' (checking)' : ' (to do)'}</span>
        </h3>
        {children}
      </div>
    </li>
  )
}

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

export function SetupSteps({ snap, onOpenSettings }: { snap: AppSnapshot; onOpenSettings: () => void }) {
  const s = snap.setup
  const [rechecking, setRechecking] = useState(false)
  const checking = s.checking || rechecking
  const backend = s.backends.find((b) => b.id === s.selected)
  const backendOk = Boolean(backend?.installed && !backend.problem)

  const recheck = async () => {
    setRechecking(true)
    try {
      await window.kirogo.recheckSetup()
    } finally {
      setRechecking(false)
    }
  }

  return (
    <div className="setup">
      <img className="setup__icon" src={appIcon} width={64} height={64} alt="" draggable={false} />
      <h2 className="setup__title">Wake up Klip</h2>
      <p className="setup__intro">A few things to set up once. macOS permissions can wait until an agent needs your screen.</p>
      <ol className="steps">
        <Step n={1} state={checking && !backend ? 'checking' : backendOk ? 'done' : 'todo'} title={backendOk ? `${backend!.name} is ready` : 'Connect an agent CLI'}>
          {!backendOk && (
            <>
              <p className="step__text">{backend?.problem ?? 'Install Kiro CLI, Claude Code or Codex CLI and sign in.'}</p>
              <ul className="clis" aria-label="Agent CLIs">
                {s.backends.map((b) => (
                  <li key={b.id} className="clis__row">
                    <span className="clis__name">{b.name}</span>
                    <a className="clis__link" href={CLI_HELP[b.id].installUrl} target="_blank" rel="noreferrer">
                      Install page
                    </a>
                    <span className="clis__signin">
                      Then sign in: <CopyCommand command={CLI_HELP[b.id].signIn} />
                    </span>
                  </li>
                ))}
              </ul>
              <button type="button" className="btn btn--secondary btn--small" onClick={onOpenSettings}>
                Choose a different CLI
              </button>
            </>
          )}
        </Step>
        <Step n={2} state={s.ghostHandsProblem ? 'todo' : checking && !s.permissions ? 'checking' : 'done'} title="Desktop tools">
          {s.ghostHandsProblem && <p className="step__text">{s.ghostHandsProblem}</p>}
        </Step>
        <Step n={3} state={s.disclosureAccepted ? 'done' : 'todo'} title="Where your data goes">
          {!s.disclosureAccepted && (
            <>
              <p className="step__text">
                To decide where to click, your agent CLI sends screenshots and your messages to its model provider. Klip keeps the chat and activity log on this Mac, never stores screenshots, and never reads password fields.
              </p>
              <button type="button" className="btn btn--primary btn--small" onClick={() => void window.kirogo.acceptDisclosure()}>
                I understand
              </button>
            </>
          )}
        </Step>
      </ol>
      <button type="button" className="btn btn--secondary setup__recheck" onClick={() => void recheck()} disabled={checking}>
        {checking ? <span className="spinner" aria-hidden="true" /> : <RefreshIcon />}
        {checking ? 'Checking…' : 'Check again'}
      </button>
    </div>
  )
}
