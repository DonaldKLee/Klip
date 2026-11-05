/**
 * Settings → Proactive (docs/10-proactive-mode-lld.md, section 13.2), as grouped rows like
 * System Settings. The first time it is turned on, the pact says plainly what is watched,
 * what never is, and when it is forgotten.
 */

import { useState } from 'react'
import { BROWSERS } from '@shared/activity'
import { relativeTime } from '@shared/chats'
import type { AppSnapshot } from '@shared/ipc'
import type { ProactiveSettings } from '@shared/nudge'
import { WIPE_WORDS } from '@shared/privacy'
import { ChevronIcon } from '../shared/icons'

const STATE_WORDS: Record<string, string> = {
  unknown: 'Not sure yet',
  away: 'Away',
  meeting: 'In a meeting',
  focused: 'Focused',
  distracted: 'Distracted',
  waiting_on_agent: 'Waiting on an agent',
  idle: 'Idle',
  winding_down: 'Winding down',
  active: 'Active',
}

const DEFAULT_SITES = ['YouTube', 'Reddit', 'Instagram', 'TikTok', 'X']

export function Proactive({ snap, onOpenRoutines }: { snap: AppSnapshot; onOpenRoutines: () => void }) {
  const p = snap.proactive
  const s = p.settings
  const [pact, setPact] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [site, setSite] = useState('')
  const [hook, setHook] = useState<{ agent: 'claude' | 'codex'; diff: string; confirmId: string } | null>(null)
  const helperId = s.helperId ?? snap.selectedId ?? snap.sessions[0]?.id ?? null

  const set = async (patch: Partial<ProactiveSettings>) => {
    const r = await window.kirogo.setProactive(patch)
    setError(r.ok ? null : r.error)
    return r.ok
  }
  const toggle = (on: boolean) => {
    if (!on) return void set({ on: false })
    if (s.pactAcceptedAt === null) return setPact(true)
    void set({ on: true, helperId })
  }
  const accept = async () => {
    await window.kirogo.acceptPact()
    if (await set({ on: true, helperId })) setPact(false)
  }

  const sites = [...new Set(s.rules.filter((r) => r.category === 'distracting' && r.titleContains).map((r) => r.titleContains!))]
  const addSite = () => {
    const word = site.trim().toLowerCase()
    if (word.length < 2 || sites.includes(word)) return
    setSite('')
    void set({ rules: [...s.rules, ...BROWSERS.map((bundleId) => ({ bundleId, titleContains: word, category: 'distracting' as const }))] })
  }
  const removeSite = (word: string) => void set({ rules: s.rules.filter((r) => r.titleContains !== word) })
  const routinesOn = p.recipes.filter((r) => r.recipe.enabled).length
  const attention = p.recipes.filter((r) => r.recipe.enabled && (r.snoozed || r.problem)).length
  const connect = async (agent: 'claude' | 'codex') => {
    const r = await window.kirogo.installAgentHooks(agent)
    if ('error' in r) setError(r.error)
    else {
      setError(null)
      setHook({ agent, ...r })
    }
  }
  const confirmHook = async () => {
    if (!hook) return
    const r = await window.kirogo.confirmAgentHooks(hook.confirmId)
    setError(r.ok ? null : r.error)
    setHook(null)
  }

  return (
    <>
      <ul className="ilist">
        <li>
          <label className="irow irow--switch">
            <span className="irow__text">
              <span className="irow__label">Nudge me</span>
              <span className="irow__help">Up to {s.perDay} a day. Never in full screen, or while an agent is using your Mac.</span>
            </span>
            <input type="checkbox" role="switch" checked={s.on} onChange={(e) => toggle(e.target.checked)} />
          </label>
        </li>
      </ul>

      {pact && (
        <div className="pact" role="group" aria-labelledby="pact-title">
          <h3 id="pact-title" className="pact__title">
            Before you turn this on
          </h3>
          <dl className="pact__list">
            <div>
              <dt>I notice</dt>
              <dd>Which app is in front, browser, Mail and Calendar window titles, how long since you typed, how often you copy, and whether your mic or camera is on.</dd>
            </div>
            <div>
              <dt>I never look at</dt>
              <dd>What you type or copy, page content, your screen, your mic or camera audio and video, or passwords.</dd>
            </div>
            <div>
              <dt>I forget</dt>
              <dd>Everything, when you close the lid, lock, sleep or quit. Nothing is saved to disk.</dd>
            </div>
            <div>
              <dt>Leaves your Mac</dt>
              <dd>Nothing, unless you tap “Look” or “Ask”. Then that question, and for Look a screenshot, goes to your AI app and uses tokens.</dd>
            </div>
          </dl>
          <div className="pact__actions">
            <button type="button" className="btn btn--secondary btn--small" onClick={() => setPact(false)}>
              Not now
            </button>
            <button type="button" className="btn btn--primary btn--small" onClick={() => void accept()}>
              Turn on
            </button>
          </div>
        </div>
      )}

      {error && (
        <p className="section__error" role="alert">
          {error}
        </p>
      )}

      <ul className="ilist">
        <li className="irow">
          <span className="irow__label">Who nudges you</span>
          <select className="select" value={helperId ?? ''} onChange={(e) => void set({ helperId: e.target.value })} aria-label="Agent that nudges you">
            {snap.sessions.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </li>
        <li className="irow">
          <span className="irow__text">
            <span className="irow__label">Nudges a day</span>
            <span className="irow__help">{p.shownToday} so far today</span>
          </span>
          <div className="stepper" role="group" aria-label="Nudges a day">
            <button type="button" className="stepper__btn" aria-label="Fewer" disabled={s.perDay <= 0} onClick={() => void set({ perDay: s.perDay - 1 })}>
              −
            </button>
            <span className="stepper__value" aria-live="polite">
              {s.perDay}
            </span>
            <button type="button" className="stepper__btn" aria-label="More" disabled={s.perDay >= 10} onClick={() => void set({ perDay: s.perDay + 1 })}>
              +
            </button>
          </div>
        </li>
        <li className="irow">
          <label className="irow__text irow__check">
            <input type="checkbox" checked={s.quietHours !== null} onChange={(e) => void set({ quietHours: e.target.checked ? { start: '22:00', end: '08:00' } : null })} />
            <span className="irow__label">Quiet hours</span>
          </label>
          {s.quietHours && (
            <span className="quiet">
              <input type="time" aria-label="Quiet from" value={s.quietHours.start} onChange={(e) => void set({ quietHours: { ...s.quietHours!, start: e.target.value } })} />
              <span aria-hidden="true">to</span>
              <input type="time" aria-label="Quiet until" value={s.quietHours.end} onChange={(e) => void set({ quietHours: { ...s.quietHours!, end: e.target.value } })} />
            </span>
          )}
        </li>
      </ul>

      <h3 className="ihead">Distracting sites</h3>
      <ul className="ilist">
        <li className="irow irow--stack">
          <span className="irow__help">Matched against browser tab titles. Always included: {DEFAULT_SITES.join(', ')}.</span>
          <ul className="sites" aria-label="Your distracting sites">
            {sites.map((w) => (
              <li key={w} className="site">
                {w}
                <button type="button" className="site__remove" aria-label={`Remove ${w}`} onClick={() => removeSite(w)}>
                  ×
                </button>
              </li>
            ))}
          </ul>
          <form
            className="add-site"
            onSubmit={(e) => {
              e.preventDefault()
              addSite()
            }}
          >
            <input value={site} maxLength={64} placeholder="Add a word, like “twitch”" aria-label="Add a distracting site" onChange={(e) => setSite(e.target.value)} />
            <button type="submit" className="btn btn--secondary btn--small" disabled={site.trim().length < 2}>
              Add
            </button>
          </form>
        </li>
      </ul>

      <h3 className="ihead">More</h3>
      <ul className="ilist">
        <li>
          <button type="button" className="irow irow--nav" onClick={onOpenRoutines}>
            <span className="irow__label">Routines</span>
            <span className="irow__value" data-warn={attention > 0 || undefined}>
              {attention > 0 ? `${attention} need a look` : `${routinesOn} on`}
            </span>
            <ChevronIcon />
          </button>
        </li>
        <li>
          <label className="irow irow--switch">
            <span className="irow__text">
              <span className="irow__label">Use my calendar</span>
              <span className="irow__help">For “Meeting soon”. Only event times and video links; titles and notes stay private.</span>
            </span>
            <input type="checkbox" role="switch" checked={s.calendar} onChange={(e) => void set({ calendar: e.target.checked })} />
          </label>
        </li>
        {(['claude', 'codex'] as const).map((a) => (
          <li key={a} className="irow">
            <span className="irow__text">
              <span className="irow__label">{a === 'claude' ? 'Claude Code' : 'Codex'} sessions</span>
              <span className="irow__help">{p.hooks[a] === 'installed' ? 'Connected: “Agent finished” works for your own sessions.' : 'So “Agent finished” works for sessions you run yourself.'}</span>
            </span>
            {p.hooks[a] === 'installed' ? (
              <button type="button" className="btn btn--secondary btn--small" onClick={() => void window.kirogo.removeAgentHooks(a)}>
                Disconnect
              </button>
            ) : (
              <button type="button" className="btn btn--secondary btn--small" onClick={() => void connect(a)}>
                Connect…
              </button>
            )}
          </li>
        ))}
      </ul>
      {hook && (
        <div className="pact" role="group" aria-labelledby="hook-title">
          <h3 id="hook-title" className="pact__title">
            Change {hook.agent === 'claude' ? '~/.claude/settings.json' : '~/.codex/hooks.json'}?
          </h3>
          <p className="irow__help">Klip adds these lines and keeps a backup. They only write “working” or “done”; Klip never reads what the agent does.{hook.agent === 'codex' && ' Codex may ask you to trust the hook once.'}</p>
          <pre className="diff">{hook.diff}</pre>
          <div className="pact__actions">
            <button type="button" className="btn btn--secondary btn--small" onClick={() => setHook(null)}>
              Cancel
            </button>
            <button type="button" className="btn btn--primary btn--small" onClick={() => void confirmHook()}>
              Connect
            </button>
          </div>
        </div>
      )}

      <h3 className="ihead">Memory</h3>
      <ul className="ilist">
        <li className="irow">
          <span className="irow__text">
            <span className="irow__label">Forgotten when you close the lid</span>
            <span className="irow__help">
              {p.lastWipe ? `Last wiped ${relativeTime(p.lastWipe.at, Date.now())} (${WIPE_WORDS[p.lastWipe.reason]}).` : 'Also when you lock, sleep or quit.'}
              {s.on && ` Right now: ${STATE_WORDS[p.state] ?? p.state}.`}
            </span>
          </span>
          <button type="button" className="btn btn--secondary btn--small" onClick={() => void window.kirogo.wipeProactive()}>
            Wipe now
          </button>
        </li>
      </ul>
      {p.problem && <p className="section__error">{p.problem}</p>}
    </>
  )
}
