import { useState } from 'react'
import type { AppSnapshot, BackendId, Permissions } from '@shared/ipc'
import { ExternalIcon, RefreshIcon } from '../shared/icons'

const BLOCKED = ['Terminal', 'iTerm', 'Warp', 'Ghostty', 'Keychain Access', 'System Settings', 'Passwords', '1Password', 'Bitwarden']
const ASK_APPS = ['Mail', 'Messages', 'Slack', 'Teams', 'Discord']

export function Settings({ snap }: { snap: AppSnapshot | null }) {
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
      await window.kirogo.clearHistory()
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
        <fieldset className="choices" disabled={snap.taskRunning}>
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
            <dt>Asks you first</dt>
            <dd>Buttons like Send, Submit, Pay and Delete; pressing Return; ⌘Q and ⌘W; anything in {ASK_APPS.join(', ')}.</dd>
          </div>
          <div>
            <dt>Limits per task</dt>
            <dd>120 actions, 10 minutes, or 5 failures in a row.</dd>
          </div>
          <div>
            <dt>Stop the ghost</dt>
            <dd>Press Esc, move the mouse, or click Stop.</dd>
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
            <span>Delete all chat and activity?</span>
            <button type="button" className="btn btn--secondary btn--small" onClick={() => setConfirmClear(false)} disabled={clearing}>
              Cancel
            </button>
            <button type="button" className="btn btn--danger btn--small" onClick={() => void clear()} disabled={clearing}>
              {clearing && <span className="spinner" aria-hidden="true" />}
              Delete
            </button>
          </div>
        ) : (
          <button type="button" className="btn btn--danger btn--small" onClick={() => setConfirmClear(true)} disabled={snap.taskRunning}>
            Clear chat and activity
          </button>
        )}
      </section>

      <footer className="about">KiroGo 0.1.0 · MIT License · Built for Kiroween 2026</footer>
    </div>
  )
}
