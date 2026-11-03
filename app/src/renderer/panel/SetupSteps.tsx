import { useState, type ReactNode } from 'react'
import type { AppSnapshot, Permissions } from '@shared/ipc'
import { CheckIcon, ExternalIcon, RefreshIcon } from '../shared/icons'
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

export function SetupSteps({ snap, onOpenSettings }: { snap: AppSnapshot; onOpenSettings: () => void }) {
  const s = snap.setup
  const [rechecking, setRechecking] = useState(false)
  const checking = s.checking || rechecking
  const backend = s.backends.find((b) => b.id === s.selected)
  const backendOk = Boolean(backend?.installed && !backend.problem)
  const perm = (k: keyof Permissions): StepState => (s.permissions?.[k] ? 'done' : checking && !s.permissions ? 'checking' : 'todo')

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
      <h2 className="setup__title">Wake up the ghost</h2>
      <p className="setup__intro">A few things to set up once. Klip checks each one for you.</p>
      <ol className="steps">
        <Step n={1} state={checking && !backend ? 'checking' : backendOk ? 'done' : 'todo'} title={backendOk ? `${backend!.name} is ready` : 'Connect an agent CLI'}>
          {!backendOk && (
            <>
              <p className="step__text">{backend?.problem ?? 'Install Kiro CLI, Claude Code or Codex CLI and sign in.'}</p>
              <button type="button" className="btn btn--secondary btn--small" onClick={onOpenSettings}>
                Choose a different CLI
              </button>
            </>
          )}
        </Step>
        <Step n={2} state={s.ghostHandsProblem ? 'todo' : checking && !s.permissions ? 'checking' : 'done'} title="Desktop tools">
          {s.ghostHandsProblem && <p className="step__text">{s.ghostHandsProblem}</p>}
        </Step>
        <Step n={3} state={perm('accessibility')} title="Accessibility">
          {perm('accessibility') === 'todo' && (
            <>
              <p className="step__text">Lets the ghost read button names and move the mouse.</p>
              <button type="button" className="btn btn--secondary btn--small" onClick={() => void window.kirogo.openPermissionSettings('accessibility')}>
                <ExternalIcon /> Open System Settings
              </button>
            </>
          )}
        </Step>
        <Step n={4} state={perm('screenRecording')} title="Screen Recording">
          {perm('screenRecording') === 'todo' && (
            <>
              <p className="step__text">Lets the ghost see the screen. macOS may ask you to reopen Klip after you turn it on.</p>
              <button type="button" className="btn btn--secondary btn--small" onClick={() => void window.kirogo.openPermissionSettings('screenRecording')}>
                <ExternalIcon /> Open System Settings
              </button>
            </>
          )}
        </Step>
        <Step n={5} state={s.disclosureAccepted ? 'done' : 'todo'} title="Where your data goes">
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
