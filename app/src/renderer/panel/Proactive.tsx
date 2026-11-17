/**
 * Settings → Assistant → Suggestions (docs/12-proactive-settings-and-motion.md, section 3). Six groups of tips,
 * each one switch with its tips and its own settings inside; everything people rarely touch
 * sits under Advanced. The first time it is turned on, a short sheet lets the user pick
 * groups and says plainly what is watched, what never is, and when it is forgotten.
 */

import { useId, useState, type ReactNode } from 'react'
import { BROWSERS } from '@shared/activity'
import { assistantStatus } from '@shared/assistant-status'
import { relativeTime } from '@shared/chats'
import { GROUPS, groupOf, type GroupId, type GroupSwitches } from '@shared/groups'
import type { AppSnapshot, RoutineView } from '@shared/ipc'
import { HEALTH_PER_DAY, PACT_VERSION, UNREAD_FACTS, WEB_FACTS, WEB_FACTS_KEPT, factsSince, type ProactiveSettings } from '@shared/nudge'
import { normaliseHost } from '@shared/domains'
import { WIPE_WORDS } from '@shared/privacy'
import { ChatIcon, ChevronIcon, CircleCheckIcon, ClipboardIcon, HandIcon, HeartIcon, KeyIcon, PencilIcon, TargetIcon } from '../shared/icons'
import { UI_NAMES } from '@shared/ui-names'
import { suitability } from '@shared/local-models'
import { GetLocalModelLink } from './LocalModelsPage'
import { WhatKlipKnows } from './HabitMemory'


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

const DEFAULT_SITES = ['YouTube', 'Reddit', 'Instagram', 'TikTok', 'X', 'Facebook', 'Threads']

const GROUP_ICONS: Record<GroupId, () => ReactNode> = { hand: HandIcon, productivity: CircleCheckIcon, messages: ChatIcon, study: PencilIcon, clipboard: ClipboardIcon, focus: TargetIcon, health: HeartIcon, shortcuts: KeyIcon }

/** How often, in the words people use. `perDay` stays the stored number. */
const FREQUENCY: { label: string; perDay: number }[] = [
  { label: 'Rarely', perDay: 1 },
  { label: 'Sometimes', perDay: 3 },
  { label: 'Often', perDay: 5 },
]

export function Proactive({ snap, onOpenRoutines, onOpenLocal, onEditHabits }: { snap: AppSnapshot; onOpenRoutines: () => void; onOpenLocal?: () => void; onEditHabits: () => void }) {
  const p = snap.proactive
  const s = p.settings
  const [pact, setPact] = useState(false)
  const [update, setUpdate] = useState(false)
  const [picks, setPicks] = useState<GroupSwitches>(s.groups)
  const [open, setOpen] = useState<GroupId | null>(null)
  const [advanced, setAdvanced] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const helperId = s.helperId ?? snap.selectedId ?? snap.sessions[0]?.id ?? null

  const set = async (patch: Partial<ProactiveSettings>) => {
    const r = await window.kirogo.setProactive(patch)
    setError(r.ok ? null : r.error)
    return r.ok
  }
  const toggle = (on: boolean) => {
    if (!on) return void set({ on: false })
    if (s.pactAcceptedAt === null) {
      setPicks(s.groups)
      return setPact(true)
    }
    void set({ on: true, helperId })
  }
  const accept = async () => {
    await window.kirogo.acceptPact()
    if (await set({ on: true, helperId, groups: picks })) setPact(false)
  }
  const paused = s.pausedUntil !== null && s.pausedUntil > Date.now()
  const studying = s.studyUntil !== null && s.studyUntil > Date.now()
  const custom = p.recipes.filter((r) => groupOf(r.recipe.id) === null)
  const customOn = custom.filter((r) => r.recipe.enabled).length
  const attention = p.recipes.filter((r) => r.recipe.enabled && r.problem).length
  // A quiet assistant looks the same working as designed and broken: say which it is.
  const status = assistantStatus({ on: s.on && !paused, sensing: p.sensing, problem: p.problem, lastSampleAt: p.lastSampleAt, now: Date.now(), accessibility: snap.setup.permissions?.accessibility ?? null, state: p.state, heldBack: p.heldBack })

  return (
    <>
      <ul className="ilist">
        <li>
          <label className="irow irow--switch">
            <span className="irow__text">
              <span className="irow__label">Assistant</span>
              <span className="irow__help" data-warn={(!s.on && s.pactAcceptedAt === null && s.pactVersion > 0) || undefined}>
                {/* An update that adds to the pact switches tips off until it's read again. */}
                {!s.on && s.pactAcceptedAt === null && s.pactVersion > 0
                  ? 'Switched off: the pact now covers more. Switch on to read what changed.'
                  : !s.on
                    ? `Off. Klip stays quiet and your ${UI_NAMES.scheduledMany} don’t offer themselves until you turn this on.`
                    : paused
                      ? 'Paused.'
                      : `On. ${p.shownToday} of ${p.dailyCap} suggestions today. Never in full screen, on a call, or while an agent is using your Mac.`}
              </span>
            </span>
            {paused && s.on && (
              <button type="button" className="btn btn--secondary btn--small" onClick={(e) => {
                  e.preventDefault()
                  void set({ pausedUntil: null })
                }}>
                Resume
              </button>
            )}
            <input type="checkbox" role="switch" checked={s.on} onChange={(e) => toggle(e.target.checked)} />
          </label>
        </li>
        {/* An accepted pact that predates the site's name and scroll timing keeps working without them (D76). */}
        {s.on && s.pactAcceptedAt !== null && s.pactVersion < PACT_VERSION && update && (
          <li>
            <PactUpdate since={s.pactVersion} onCancel={() => setUpdate(false)} onAccept={() => void window.kirogo.acceptPact().then(() => setUpdate(false))} />
          </li>
        )}
        {s.on && s.pactAcceptedAt !== null && s.pactVersion < PACT_VERSION && !update && (
          <li className="irow">
            <span className="irow__text">
              <span className="irow__label">Sites and scrolling</span>
              <span className="irow__help">New for Doomscroll and TL;DR. Off until you allow it.</span>
            </span>
            <button type="button" className="btn btn--secondary btn--small" onClick={() => setUpdate(true)}>
              Review
            </button>
          </li>
        )}
        <li>
          <label className="irow irow--switch">
            <span className="irow__text">
              <span className="irow__label">Study mode</span>
              <span className="irow__help">
                {studying
                  ? s.studyUntil === Number.MAX_SAFE_INTEGER
                    ? 'On until you turn it off. No tips of any kind, and Klip takes no look at your screen.'
                    : `On until ${new Date(s.studyUntil!).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}. No tips of any kind, and Klip takes no look at your screen.`
                  : `For tests and exams. Also on by itself while a window title says ${s.studyTerms.map((t) => `“${t}”`).join(', ')}.`}
              </span>
            </span>
            {!studying && (
              <button type="button" className="btn btn--secondary btn--small" onClick={(e) => {
                  e.preventDefault()
                  void set({ studyUntil: Date.now() + 60 * 60_000 })
                }}>
                For an hour
              </button>
            )}
            <input type="checkbox" role="switch" aria-label="Study mode" checked={studying} onChange={(e) => void set({ studyUntil: e.target.checked ? Number.MAX_SAFE_INTEGER : null })} />
          </label>
        </li>
        {status && (
          <li className="irow irow--fact" role="status">
            <span className="irow__text">
              <span className="irow__label">Status</span>
              <span className="irow__help" data-warn={status.tone === 'warn' || undefined}>
                {status.line}
                {status.held && <> {status.held}</>}
              </span>
            </span>
          </li>
        )}
        {onOpenLocal && s.on && !snap.local.available.models.some((m) => suitability(m, { tools: true, vision: false }).ok) && (
          <li className="irow irow--fact">
            <span className="irow__help">
              What Klip notices stays on your Mac. When you tap an offer, the task goes to your AI app. A local model would keep that on your Mac too.{' '}
              <GetLocalModelLink onOpen={onOpenLocal}>Get a local model</GetLocalModelLink>
            </span>
          </li>
        )}
      </ul>

      {pact && <PactSheet picks={picks} onPicks={setPicks} onCancel={() => setPact(false)} onAccept={() => void accept()} />}

      {error && (
        <p className="section__error" role="alert">
          {error}
        </p>
      )}

      {/* Everything below only matters while the Assistant is on. Still editable, so it can be set up first, but it must not look live. */}
      <div className="dependent" data-off={!s.on || undefined}>
      {!s.on && <p className="dependent__note">These take effect once Assistant is on.</p>}
      <ul className="ilist">
        <li className="irow irow--stack">
          <span className="irow__label" id="freq-label">
            How often
          </span>
          <Frequency perDay={s.perDay} onChange={(n) => void set({ perDay: n })} />
          {p.capDrop > 0 && p.dailyCap < s.perDay && <span className="irow__help">Fewer lately, {p.dailyCap} a day, because you turned most of them down.</span>}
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

      <h3 className="ihead">
        What Klip helps with<span className="ihead__aside">for all agents</span>
      </h3>
      <ul className="ilist groups">
        {GROUPS.map((g) => {
          const tips = p.recipes.filter((r) => groupOf(r.recipe.id) === g.id)
          // A group with no tips yet has nothing to switch.
          if (tips.length === 0) return null
          return (
            <GroupRow key={g.id} id={g.id} name={g.name} blurb={g.blurb} on={s.groups[g.id]} open={open === g.id} tips={tips} onOpen={() => setOpen(open === g.id ? null : g.id)} onSwitch={(on) => void set({ groups: { ...s.groups, [g.id]: on } })}>
              <GroupExtras id={g.id} snap={snap} set={set} setError={setError} />
            </GroupRow>
          )
        })}
      </ul>
      </div>

      {/* Its own switch and pact: habit memory is not part of the Assistant switch above. */}
      <WhatKlipKnows snap={snap} onEditHabits={onEditHabits} />

      <ul className="ilist">
        <li>
          <button type="button" className="irow irow--nav" onClick={onOpenRoutines}>
            <span className="irow__text">
              <span className="irow__label">{UI_NAMES.scheduled}</span>
              <span className="irow__help">What Klip offers at a time you set, or when something happens.</span>
            </span>
            <span className="irow__value" data-warn={attention > 0 || undefined}>
              {attention > 0 ? `${attention} need a look` : custom.length === 0 ? 'None yet' : `${customOn} on`}
            </span>
            <ChevronIcon />
          </button>
        </li>
        <li>
          <button type="button" className="irow irow--nav" aria-expanded={advanced} onClick={() => setAdvanced(!advanced)}>
            <span className="irow__label">Advanced</span>
            <span className="irow__chev" data-open={advanced || undefined}>
              <ChevronIcon />
            </span>
          </button>
        </li>
      </ul>

      {advanced && <Advanced snap={snap} set={set} />}
    </>
  )
}

/** One row of three choices, like the approvals control. A value set some other way shows as Custom. */
function Frequency({ perDay, onChange }: { perDay: number; onChange: (n: number) => void }) {
  const name = useId()
  const known = FREQUENCY.some((f) => f.perDay === perDay)
  const options = known ? FREQUENCY : [...FREQUENCY, { label: `Custom (${perDay})`, perDay }]
  return (
    <fieldset className="segmented" aria-labelledby="freq-label">
      {options.map((o) => (
        <label key={o.label} className="segmented__opt">
          <input type="radio" name={name} checked={o.perDay === perDay} onChange={() => onChange(o.perDay)} />
          <span>{o.label}</span>
        </label>
      ))}
    </fieldset>
  )
}

/** What a group shows when opened: its tips, then the settings that belong only to it. */
function GroupRow({ id, name, blurb, on, open, tips, onOpen, onSwitch, children }: { id: GroupId; name: string; blurb: string; on: boolean; open: boolean; tips: RoutineView[]; onOpen: () => void; onSwitch: (on: boolean) => void; children: ReactNode }) {
  const Icon = GROUP_ICONS[id]
  const body = `group-${id}`
  const tipsOn = tips.filter((t) => t.recipe.enabled).length
  return (
    <li className="group" data-off={!on || undefined} data-open={open || undefined}>
      <div className="group__head">
        <button type="button" className="group__main" aria-expanded={open} aria-controls={body} onClick={onOpen}>
          <span className="group__icon">
            <Icon />
          </span>
          <span className="irow__text">
            <span className="irow__label">{name}</span>
            <span className="irow__help">{open || !on ? blurb : tipsOn === 0 ? blurb : `${blurb} ${tipsOn} of ${tips.length} on.`}</span>
          </span>
          <span className="irow__chev" data-open={open || undefined}>
            <ChevronIcon />
          </span>
        </button>
        <label className="irow--switch group__switch">
          <input type="checkbox" role="switch" checked={on} onChange={(e) => onSwitch(e.target.checked)} aria-label={`${name} on`} />
        </label>
      </div>
      {open && (
        <div className="group__body" id={body}>
          {!on && <p className="irow__help">{name} is off, so none of these run. Switch it on to use them.</p>}
          <ul className="ilist group__tips">
            {tips.map((t) => (
              <TipRow key={t.recipe.id} t={t} groupOn={on} />
            ))}
          </ul>
          {children}
        </div>
      )}
    </li>
  )
}

function TipRow({ t, groupOn }: { t: RoutineView; groupOn: boolean }) {
  return (
    <li>
      <label className="irow irow--switch irow--tip" data-off={!groupOn || undefined}>
        <span className="irow__text">
          <span className="irow__label">{t.recipe.name}</span>
          <span className="irow__help">{t.lines[0]}</span>
          {t.rest && <span className="irow__help">{t.rest}</span>}
          {t.problem && <span className="irow__help" data-warn>{t.problem}</span>}
        </span>
        <input type="checkbox" role="switch" checked={t.recipe.enabled} onChange={(e) => void window.kirogo.setRecipeEnabled(t.recipe.id, e.target.checked)} aria-label={`${t.recipe.name} on`} />
      </label>
    </li>
  )
}

/** Settings that only make sense inside one group. */
function GroupExtras({ id, snap, set, setError }: { id: GroupId; snap: AppSnapshot; set: (patch: Partial<ProactiveSettings>) => Promise<boolean>; setError: (e: string | null) => void }) {
  const p = snap.proactive
  const s = p.settings
  const [site, setSite] = useState('')
  const [hook, setHook] = useState<{ agent: 'claude' | 'codex'; diff: string; confirmId: string } | null>(null)

  if (id === 'hand') {
    return (
      <ul className="ilist">
        <li>
          <label className="irow irow--switch">
            <span className="irow__text">
              <span className="irow__label">Ask me first</span>
              <span className="irow__help">Before “Take over” starts, Klip asks in the quick bar if there’s anything it should know. Off, it starts right away and asks you only if it needs to.</span>
            </span>
            <input type="checkbox" role="switch" checked={s.askDetails} onChange={(e) => void set({ askDetails: e.target.checked })} />
          </label>
        </li>
      </ul>
    )
  }

  if (id === 'productivity') {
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
                <span className="irow__help">
                  {p.hooks[a] === 'installed' ? 'Connected: “An AI app finishes” works for your own sessions.' : 'So “An AI app finishes” works for sessions you run yourself.'}{' '}
                  {a === 'claude' ? 'Klip also hears when it is waiting for you.' : 'Codex only reports working and done, so Klip can’t tell when it is waiting for you.'}
                </span>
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
      </>
    )
  }

  if (id === 'health') {
    // Health tips have their own small daily limit (D74).
    return <p className="irow__help">{s.perDay === 0 ? 'None while How often is set to none.' : `Up to ${HEALTH_PER_DAY} a day, apart from How often.`}</p>
  }

  if (id === 'focus') {
    // A word is matched in tab titles; a site's name (news.ycombinator.com) against the tab's site (D76).
    const sites = [...new Set(s.rules.flatMap((r) => (r.category !== 'distracting' ? [] : r.domain ? [r.domain] : r.titleContains ? [r.titleContains] : [])))]
    const addSite = () => {
      const word = site.trim().toLowerCase()
      if (word.length < 2 || sites.includes(word)) return
      setSite('')
      const host = word.includes('.') && !word.includes(' ') ? normaliseHost(word) : null
      void set({ rules: [...s.rules, ...BROWSERS.map((bundleId) => (host ? { bundleId, domain: host, category: 'distracting' as const } : { bundleId, titleContains: word, category: 'distracting' as const }))] })
    }
    const start = async (minutes: number) => {
      const r = await window.kirogo.startFocus(minutes)
      setError(r && !r.ok ? r.error : null)
    }
    const until = p.focus ? new Date(p.focus.endsAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : null
    return (
      <ul className="ilist">
        <li className="irow">
          <span className="irow__text">
            <span className="irow__label">Focus session</span>
            <span className="irow__help">{p.focus ? `Running until ${until}. Other tips wait, and Klip nudges you sooner if you drift.` : 'Other tips wait, and Klip nudges you sooner if you drift to a distracting site.'}</span>
          </span>
          {p.focus ? (
            <button type="button" className="btn btn--secondary btn--small" onClick={() => void window.kirogo.endFocus()}>
              End
            </button>
          ) : (
            <span className="irow__actions">
              {[25, 50].map((m) => (
                <button key={m} type="button" className="btn btn--secondary btn--small" disabled={!s.on} title={s.on ? undefined : 'Turn the assistant on first'} onClick={() => void start(m)}>
                  {m} min
                </button>
              ))}
            </span>
          )}
        </li>
        <li className="irow irow--stack">
          <span className="irow__label">Distracting sites</span>
          <span className="irow__help">A word in the tab’s title, or a site like news.ycombinator.com. Always included: {DEFAULT_SITES.join(', ')}.</span>
          <ul className="sites" aria-label="Your distracting sites">
            {sites.map((w) => (
              <li key={w} className="site">
                {w}
                <button type="button" className="site__remove" aria-label={`Remove ${w}`} onClick={() => void set({ rules: s.rules.filter((r) => r.titleContains !== w && r.domain !== w) })}>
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
            <input value={site} maxLength={64} placeholder="Add a word or site, like “twitch”" aria-label="Add a distracting site" onChange={(e) => setSite(e.target.value)} />
            <button type="submit" className="btn btn--secondary btn--small" disabled={site.trim().length < 2}>
              Add
            </button>
          </form>
        </li>
      </ul>
    )
  }

  return null
}

/** The first-run sheet: pick groups, read the pact once, turn on. */
function PactSheet({ picks, onPicks, onCancel, onAccept }: { picks: GroupSwitches; onPicks: (g: GroupSwitches) => void; onCancel: () => void; onAccept: () => void }) {
  return (
    <div className="pact" role="group" aria-labelledby="pact-title">
      <h3 id="pact-title" className="pact__title">
        What should Klip help with?
      </h3>
      <ul className="ilist pact__groups">
        {GROUPS.map((g) => (
          <li key={g.id}>
            <label className="irow irow--switch">
              <span className="irow__text">
                <span className="irow__label">{g.name}</span>
                <span className="irow__help">{g.blurb} It notices {g.notices}</span>
              </span>
              <input type="checkbox" role="switch" checked={picks[g.id]} onChange={(e) => onPicks({ ...picks, [g.id]: e.target.checked })} aria-label={`${g.name} on`} />
            </label>
          </li>
        ))}
      </ul>
      <dl className="pact__list">
        <div>
          <dt>I never look at</dt>
          <dd>What you type or copy, page text, your screen, your mic or camera audio and video, or passwords.</dd>
        </div>
        <div>
          <dt>Sites and scrolling</dt>
          <dd>
            {WEB_FACTS.join(' ')} {WEB_FACTS_KEPT}
          </dd>
        </div>
        <div>
          <dt>Unread messages</dt>
          <dd>
            {UNREAD_FACTS.join(' ')} {WEB_FACTS_KEPT}
          </dd>
        </div>
        <div>
          <dt>I forget</dt>
          <dd>What you were doing, when you close the lid, lock, sleep or quit. None of it is saved to disk.</dd>
        </div>
        <div>
          <dt>I remember</dt>
          <dd>Only how you react to each kind of tip, so a no stays a no. You can see and clear it under What Klip knows.</dd>
        </div>
        <div>
          <dt>Leaves your Mac</dt>
          <dd>Nothing, unless you tap an offer like “Look” or “TL;DR”. Then the question, with a screenshot or the page if it needs one, goes to the AI app set for offers.</dd>
        </div>
      </dl>
      <div className="pact__actions">
        <button type="button" className="btn btn--secondary btn--small" onClick={onCancel}>
          Not now
        </button>
        <button type="button" className="btn btn--primary btn--small" onClick={onAccept}>
          Turn on
        </button>
      </div>
    </div>
  )
}

/** The pact grew (D76, D83): the facts added since the version the user accepted, asked once. Proactive mode keeps working without them until Allow. */
function PactUpdate({ since, onCancel, onAccept }: { since: number; onCancel: () => void; onAccept: () => void }) {
  const added = factsSince(since)
  const uses = [...new Set(added.map((a) => a.forWhat))]
  return (
    <div className="pact" role="group" aria-labelledby="pact-update-title">
      <h3 id="pact-update-title" className="pact__title">
        Let Klip notice {added.length === 1 ? 'one more thing' : `${added.length === 2 ? 'two' : added.length} more things`}?
      </h3>
      <dl className="pact__list">
        <div>
          <dt>Now also</dt>
          <dd>
            {added.map((a) => (
              <span key={a.fact} className="pact__fact">
                {a.fact}
              </span>
            ))}
          </dd>
        </div>
        <div>
          <dt>For</dt>
          <dd>{uses.join(', ')}. {WEB_FACTS_KEPT}</dd>
        </div>
      </dl>
      <div className="pact__actions">
        <button type="button" className="btn btn--secondary btn--small" onClick={onCancel}>
          Not now
        </button>
        <button type="button" className="btn btn--primary btn--small" onClick={onAccept}>
          Allow
        </button>
      </div>
    </div>
  )
}

/** What people rarely touch: who nudges, login, and what Klip forgets when the lid closes. */
function Advanced({ snap, set }: { snap: AppSnapshot; set: (patch: Partial<ProactiveSettings>) => Promise<boolean> }) {
  const p = snap.proactive
  const s = p.settings
  const helperId = s.helperId ?? snap.selectedId ?? snap.sessions[0]?.id ?? null
  return (
    <>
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
        <li>
          <label className="irow irow--switch">
            <span className="irow__text">
              <span className="irow__label">Open at login</span>
              <span className="irow__help" data-warn={snap.login.approval || undefined}>
                {snap.login.approval ? 'Allow Klip in System Settings → General → Login Items, or it won’t open by itself.' : 'Klip starts quietly in the corner when you log in, so it’s there when you need it.'}
              </span>
            </span>
            <input type="checkbox" role="switch" checked={snap.login.on} onChange={(e) => void window.kirogo.setOpenAtLogin(e.target.checked)} />
          </label>
        </li>
      </ul>

      {p.recent.length > 0 && <h3 className="ihead">Lately</h3>}
      {p.recent.length > 0 && (
        <ul className="ilist" aria-label="Recent tips">
          {p.recent.map((n) => (
            <li key={n.id} className="irow">
              <span className="irow__text">
                <span className="irow__help">{n.text}</span>
              </span>
              <span className="irow__value">{relativeTime(n.at, Date.now())}</span>
            </li>
          ))}
        </ul>
      )}

      {/* How you answer tips ("What I've learned") now sits under What Klip knows. */}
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
