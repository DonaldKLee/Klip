import { useState } from 'react'
import type { AppSnapshot, BackendId, Permissions, SessionView } from '@shared/ipc'
import { APPROVAL_MODES } from '@shared/policy'
import { ModeIcon } from './ModePicker'
import { ExternalIcon, RefreshIcon } from '../shared/icons'

const BLOCKED = ['Terminal', 'iTerm', 'Warp', 'Ghostty', 'Keychain Access', 'System Settings', 'Passwords', '1Password', 'Bitwarden']
const ASK_APPS = ['Mail', 'Messages', 'Slack', 'Teams', 'Discord']

export function Settings({ snap, session }: { snap: AppSnapshot | null; session: SessionView | null }) {
  const [rechecking, setRechecking] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  const [clearing, setClearing] = useState(false)

  if (!snap) {
    return (
      <div className="settings" aria-busy="true">
        <span className="skeleton skeleton--block" />
        <span className="skeleton skeleton--block" />
      </div>
    )
  }
  const s = snap.setup
  const checking = s.checking || rechecking

  const recheck = async () => {
    setRechecking(true)
    try {
      await window.kirogo.recheckSetup()
    } finally {
      setRechecking(false)
    }
  }

  const clear = async () => {
    setClearing(true)
    try {
      if (session) await window.kirogo.clearHistory(session.id)
    } finally {
      setClearing(false)
      setConfirmClear(false)
    }
  }

  const permRow = (key: keyof Permissions, name: string, why: string) => {
    const granted = s.permissions?.[key] === true
    return (
      <div className="setting">
        <div className="setting__text">
          <h3 className="setting__label">{name}</h3>
          <p className="setting__help">{why}</p>
        </div>
        {s.permissions === null && checking ? (
          <span className="skeleton skeleton--chip" />
        ) : granted ? (
          <span className="chip chip--ok">Allowed</span>
        ) : (
          <button type="button" className="btn btn--secondary btn--small" onClick={() => void window.kirogo.openPermissionSettings(key)}>
            <ExternalIcon /> Allow
          </button>
        )}
      </div>
    )
  }

  return (
    <div className="settings">
      <section className="section" aria-labelledby="s-agent">
        <div className="section__head">
          <h2 id="s-agent" className="section__title">
            Agent CLI
          </h2>
          <button type="button" className="btn btn--secondary btn--small" onClick={() => void recheck()} disabled={checking}>
            {checking ? <span className="spinner" aria-hidden="true" /> : <RefreshIcon />}
            {checking ? 'Checking…' : 'Check again'}
          </button>
        </div>
        <fieldset className="choices" disabled={snap.sessions.some((g) => g.taskRunning)}>
          <legend className="sr-only">Agent CLI the ghost uses</legend>
          {s.backends.length === 0 && <span className="skeleton skeleton--block" />}
          {s.backends.map((b) => (
            <label key={b.id} className="choice" data-selected={s.selected === b.id || undefined}>
              <input type="radio" name="backend" value={b.id} checked={s.selected === b.id} onChange={() => void window.kirogo.selectBackend(b.id as BackendId)} />
              <span className="choice__text">
                <span className="choice__name">{b.name}</span>
                <span className="choice__help">{b.problem ?? 'Installed and signed in.'}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <p className="section__note">KiroGo connects only its desktop tools to the agent. Your other MCP servers stay off during ghost tasks, because their tools would skip KiroGo’s safety checks.</p>
      </section>

      <section className="section" aria-labelledby="s-approvals">
        <h2 id="s-approvals" className="section__title">
          Approvals
        </h2>
        <fieldset className="choices">
          <legend className="sr-only">When the ghost asks before acting</legend>
          {APPROVAL_MODES.map((m) => (
            <label key={m.id} className="choice" data-selected={snap.approvalMode === m.id || undefined} data-mode={m.id}>
              <input type="radio" name="approval-mode" value={m.id} checked={snap.approvalMode === m.id} onChange={() => void window.kirogo.setApprovalMode(m.id)} />
              <span className="choice__icon" aria-hidden="true">
                <ModeIcon mode={m.id} />
              </span>
              <span className="choice__text">
                <span className="choice__name">{m.name}</span>
                <span className="choice__help">{m.help}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <p className="section__note">Changes apply from the ghost’s next action. Blocked apps, password fields and the per-task limits apply in every mode.</p>
      </section>

      <section className="section" aria-labelledby="s-perm">
        <h2 id="s-perm" className="section__title">
          macOS permissions
        </h2>
        {permRow('accessibility', 'Accessibility', 'Read button names, move the mouse, type.')}
        {permRow('screenRecording', 'Screen Recording', 'See the screen to decide where to click.')}
        {s.ghostHandsProblem && <p className="section__error">{s.ghostHandsProblem}</p>}
      </section>

      <section className="section" aria-labelledby="s-safety">
        <h2 id="s-safety" className="section__title">
          Safety
        </h2>
        <dl className="facts">
          <div>
            <dt>Always blocked</dt>
            <dd>{BLOCKED.join(', ')}, password fields, and KiroGo itself.</dd>
          </div>
          <div>
            <dt>Asks you first (Ask when risky)</dt>
            <dd>Buttons like Send, Submit, Pay and Delete; pressing Return; ⌘Q and ⌘W; anything in {ASK_APPS.join(', ')}.</dd>
          </div>
          <div>
            <dt>Limits per task</dt>
            <dd>120 actions, 10 minutes, or 5 failures in a row.</dd>
          </div>
          <div>
            <dt>One desktop, many ghosts</dt>
            <dd>Up to five ghosts can chat at once. Only one uses the screen, mouse and keyboard at a time; it hands the desktop back when its task ends.</dd>
          </div>
          <div>
            <dt>Stop the ghost</dt>
            <dd>Press Esc or move the mouse to stop the ghost using the desktop. Click Stop to end any ghost’s task.</dd>
          </div>
          <div>
            <dt>Open this panel</dt>
            <dd>Click the ghost, or press ⌥⌘G.</dd>
          </div>
        </dl>
      </section>

      <section className="section" aria-labelledby="s-data">
        <h2 id="s-data" className="section__title">
          Data on this Mac
        </h2>
        <p className="section__note">Chat and the activity log live in KiroGo’s app data folder. Typed text is logged only as a character count. Screenshots are never saved.</p>
        {confirmClear ? (
          <div className="confirm" role="group" aria-label="Confirm clearing history">
            <span>Delete {session?.name ?? 'this ghost'}’s chat?</span>
            <button type="button" className="btn btn--secondary btn--small" onClick={() => setConfirmClear(false)} disabled={clearing}>
              Cancel
            </button>
            <button type="button" className="btn btn--danger btn--small" onClick={() => void clear()} disabled={clearing}>
              {clearing && <span className="spinner" aria-hidden="true" />}
              Delete
            </button>
          </div>
        ) : (
          <button type="button" className="btn btn--danger btn--small" onClick={() => setConfirmClear(true)} disabled={!session || session.taskRunning}>
            Clear {session?.name ?? 'this ghost'}’s chat
          </button>
        )}
      </section>

      <section className="section" aria-labelledby="s-labs">
        <h2 id="s-labs" className="section__title">
          Labs
        </h2>
        <p className="section__note">Experimental features. They work, but are rough around the edges and off unless you turn them on.</p>
        <label className="switch">
          <span className="switch__text">
            <span className="switch__label">Crew</span>
            <span className="switch__help">A ghost can lead a task and hand parts of it to your other ghosts. Every helper still goes through the same safety checks and approvals.</span>
          </span>
          <input type="checkbox" role="switch" checked={snap.labs.crew} onChange={(e) => void window.kirogo.setLab('crew', e.target.checked)} />
        </label>
      </section>

      <footer className="about">KiroGo 0.1.0 · MIT License · Built for Kiroween 2026</footer>
    </div>
  )
}
