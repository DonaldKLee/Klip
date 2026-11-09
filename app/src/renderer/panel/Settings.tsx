/**
 * Settings, laid out like Claude's: a short list of sections on the left, and the chosen
 * section on the right as plain rows (what it is, one line on what it does, the control).
 */

import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { AppSnapshot, BackendId, Permissions, SessionView } from '@shared/ipc'
import { APPROVAL_MODES } from '@shared/policy'
import { describeUse, energyFor, liveUse, whenFull } from '@shared/usage'
import { relativeTime } from '@shared/chats'
import { FACTS, spell } from '@shared/facts'
import { Ghost } from '../ghost/Ghost'
import { ModeIcon } from './ModeIcon'
import { Proactive } from './Proactive'
import { Profile } from './Profile'
import { Routines } from './Routines'
import { BoltIcon, CrewIcon, ExternalIcon, EyeOffIcon, ListIcon, LockIcon, PencilIcon, RefreshIcon, ShieldCheckIcon, ShieldIcon, SparkleIcon, TokenIcon } from '../shared/icons'
import { KlipLogo } from '../shared/KlipLogo'

const BLOCKED = FACTS.blockedApps
const ASK_APPS = ['Mail', 'Messages', 'Slack', 'Teams', 'Discord']

export type SettingsPage = 'agent' | 'app' | 'permissions' | 'approvals' | 'proactive' | 'routines' | 'usage' | 'safety' | 'data' | 'labs'

const PAGES: Record<SettingsPage, { title: string; about: string; Icon: () => ReactNode }> = {
  agent: { title: 'Agent', about: 'Name, color, role and how each agent works. Pick one to edit it.', Icon: PencilIcon },
  app: { title: 'AI app', about: 'The AI app on this Mac that your agents think with.', Icon: BoltIcon },
  approvals: { title: 'Approvals', about: 'When an agent stops and waits for your OK before acting.', Icon: ShieldCheckIcon },
  usage: { title: 'Usage', about: 'How much of your AI app’s limit is left. An agent’s battery shows the same.', Icon: TokenIcon },
  proactive: { title: 'Tips', about: 'Klip offers a hand when it can help: once, at a good moment, and less often each time you say no.', Icon: SparkleIcon },
  routines: { title: 'Routines', about: 'Every tip, and the ones you make yourself. Each runs when something happens.', Icon: ListIcon },
  permissions: { title: 'Permissions', about: 'What macOS lets agents do. Chat works without these; Remote control and About my screen need both.', Icon: LockIcon },
  data: { title: 'Privacy', about: 'What Klip keeps on this Mac, and how to clear it.', Icon: EyeOffIcon },
  safety: { title: 'Safety', about: 'Rules every agent follows, whatever its settings.', Icon: ShieldIcon },
  labs: { title: 'Labs', about: 'Features that work but are still rough. Off until you turn them on.', Icon: CrewIcon },
}

const GROUPS: { label: string; pages: SettingsPage[] }[] = [
  { label: 'Agents', pages: ['agent', 'app', 'approvals', 'usage'] },
  { label: 'Tips', pages: ['proactive', 'routines'] },
  { label: 'This Mac', pages: ['permissions', 'data', 'safety'] },
  { label: 'More', pages: ['labs'] },
]

export function Settings({ snap, session, page, onPage }: { snap: AppSnapshot | null; session: SessionView | null; page: SettingsPage | null; onPage: (p: SettingsPage | null) => void }) {
  const top = useRef<HTMLDivElement>(null)
  const current = page ?? 'agent'
  useEffect(() => {
    top.current?.scrollTo(0, 0)
  }, [current])

  if (!snap) {
    return (
      <div className="prefs" aria-busy="true">
        <span className="skeleton skeleton--block" />
      </div>
    )
  }
  const info = PAGES[current]
  return (
    <div className="prefs">
      <nav className="prefs__nav" aria-label="Settings sections">
        {GROUPS.map((g) => (
          <div key={g.label} className="prefs__group">
            <p className="prefs__group-label">{g.label}</p>
            {g.pages.map((id) => {
              const P = PAGES[id]
              return (
                <button key={id} type="button" className="prefs__item" aria-current={current === id ? 'page' : undefined} onClick={() => onPage(id)}>
                  <P.Icon />
                  <span>{P.title}</span>
                  {needsAttention(id, snap) && <span className="prefs__dot" aria-label="needs attention" />}
                </button>
              )
            })}
          </div>
        ))}
        <p className="prefs__about">
          <KlipLogo size={18} />
          <span>0.1.0 · MIT</span>
        </p>
      </nav>
      <div className="prefs__page" ref={top}>
        <h2 className="prefs__title">{info.title}</h2>
        <p className="prefs__lede">{info.about}</p>
        <PageBody page={current} snap={snap} session={session} onPage={onPage} />
      </div>
    </div>
  )
}

/** A dot in the section list: something there needs the user. */
function needsAttention(id: SettingsPage, snap: AppSnapshot): boolean {
  const s = snap.setup
  if (id === 'app') return Boolean(s.backends.find((b) => b.id === s.selected)?.problem)
  if (id === 'approvals') return snap.approvalMode === 'run_free'
  if (id === 'routines') return snap.proactive.recipes.some((r) => r.recipe.enabled && r.problem)
  return false
}

function PageBody({ page, snap, session, onPage }: { page: SettingsPage; snap: AppSnapshot; session: SessionView | null; onPage: (p: SettingsPage | null) => void }) {
  switch (page) {
    case 'agent':
      return (
        <>
          {snap.sessions.length > 1 && (
            <div className="prefs__agents" role="radiogroup" aria-label="Agent to edit">
              {snap.sessions.map((s) => (
                <button key={s.id} type="button" role="radio" aria-checked={s.id === session?.id} className="prefs__agent" onClick={() => void window.kirogo.selectGhost(s.id)}>
                  <Ghost look={s.look} status={s.ghost.status} costume={null} size={22} badge={false} />
                  {s.name}
                </button>
              ))}
            </div>
          )}
          <Profile snap={snap} session={session} />
          <ul className="ilist">
            <li className="irow">
              <span className="irow__text">
                <span className="irow__label">Practice task</span>
                <span className="irow__help">Watch a ghost fill in a practice expense form from a practice receipt. Made-up files, and it asks before the last step.</span>
              </span>
              <button type="button" className="btn btn--secondary btn--small" disabled={snap.setup.practice === null} onClick={() => void window.kirogo.startPractice()}>
                {snap.setup.practice === 'done' ? 'Run it again' : 'Run it'}
              </button>
            </li>
            <SkillsRow snap={snap} />
          </ul>
        </>
      )
    case 'app':
      return <AppPage snap={snap} />
    case 'permissions':
      return <PermissionsPage snap={snap} />
    case 'approvals':
      return <ApprovalsPage snap={snap} />
    case 'proactive':
      return <Proactive snap={snap} onOpenRoutines={() => onPage('routines')} />
    case 'routines':
      return <Routines snap={snap} />
    case 'usage':
      return <UsagePage snap={snap} />
    case 'safety':
      return <SafetyPage abortMs={snap.abortMs ?? []} />
    case 'data':
      return <DataPage session={session} />
    case 'labs':
      return (
        <ul className="ilist">
          <li>
            <label className="irow irow--switch">
              <span className="irow__text">
                <span className="irow__label">Team up</span>
                <span className="irow__help">An agent can split a task and hand parts to your other agents. Same safety checks and approvals.</span>
              </span>
              <input type="checkbox" role="switch" checked={snap.labs.crew} onChange={(e) => void window.kirogo.setLab('crew', e.target.checked)} />
            </label>
          </li>
        </ul>
      )
  }
}

/**
 * The skills the user installed in their agent CLIs (shared/skills.ts). Each CLI finds its
 * own; this shows what Klip found, so "/name" in the chat is something the user can see.
 */
function SkillsRow({ snap }: { snap: AppSnapshot }) {
  useEffect(() => void window.kirogo.checkSkills(), [])
  const installed = snap.setup.backends.filter((b) => b.installed)
  return (
    <li>
      <label className="irow irow--switch">
        <span className="irow__text">
          <span className="irow__label">Use my skills</span>
          <span className="irow__help">Agents can use the skills you installed in Claude Code, Codex and Kiro CLI, including ones synced from the Claude app. Start a message with /name to call one. Skills add instructions only: agents still can’t run commands or change files.</span>
        </span>
        <input type="checkbox" role="switch" checked={snap.skills.on} onChange={(e) => void window.kirogo.setUseSkills(e.target.checked)} />
      </label>
      {snap.skills.on && installed.length > 0 && (
        <div className="skills">
          {installed.map((b) => {
            const list = snap.skills.byAgent[b.id] ?? []
            return (
              <div key={b.id} className="skills__agent">
                <span className="skills__who">{b.name}</span>
                {list.length === 0 ? (
                  <span className="skills__none">No skills found</span>
                ) : (
                  <span className="skills__list">
                    {list.map((k) => (
                      <span key={k.name} className="chip" title={k.description}>
                        /{k.name}
                      </span>
                    ))}
                  </span>
                )}
              </div>
            )
          })}
        </div>
      )}
      {!snap.skills.on && installed.some((b) => b.id === 'kiro') && <p className="irow__help skills__note">Kiro CLI has no switch for this, so it still uses its own skills.</p>}
    </li>
  )
}

function AppPage({ snap }: { snap: AppSnapshot }) {
  const s = snap.setup
  const [rechecking, setRechecking] = useState(false)
  const checking = s.checking || rechecking
  const busy = snap.sessions.some((g) => g.taskRunning)
  return (
    <>
      <fieldset className="ilist" disabled={busy}>
        <legend className="sr-only">The AI app agents use</legend>
        {s.backends.length === 0 && <span className="skeleton skeleton--block" />}
        {s.backends.map((b) => (
          <label key={b.id} className="irow irow--radio">
            <input type="radio" name="backend" value={b.id} checked={s.selected === b.id} onChange={() => void window.kirogo.selectBackend(b.id as BackendId)} />
            <span className="irow__text">
              <span className="irow__label">{b.name}</span>
              <span className="irow__help" data-warn={Boolean(b.problem) || undefined}>
                {b.problem ?? 'Ready'}
              </span>
            </span>
          </label>
        ))}
      </fieldset>
      <div className="pagefoot">
        <p className="pagefoot__note">{busy ? 'You can switch once your agents finish their tasks.' : 'Each agent can use a different one in its profile. Your other MCP servers stay off during agent tasks.'}</p>
        <button
          type="button"
          className="btn btn--secondary btn--small"
          disabled={checking}
          onClick={async () => {
            setRechecking(true)
            try {
              await window.kirogo.recheckSetup()
            } finally {
              setRechecking(false)
            }
          }}
        >
          {checking ? <span className="spinner" aria-hidden="true" /> : <RefreshIcon />}
          {checking ? 'Checking…' : 'Check again'}
        </button>
      </div>
    </>
  )
}

function PermissionsPage({ snap }: { snap: AppSnapshot }) {
  const s = snap.setup
  const row = (key: keyof Permissions, name: string, why: string) => {
    const granted = s.permissions?.[key] === true
    return (
      <li className="irow">
        <span className="irow__text">
          <span className="irow__label">{name}</span>
          <span className="irow__help">{why}</span>
        </span>
        {s.permissions === null && s.checking ? (
          <span className="skeleton skeleton--chip" />
        ) : granted ? (
          <span className="irow__value">Allowed</span>
        ) : (
          <button type="button" className="btn btn--secondary btn--small" onClick={() => void window.kirogo.openPermissionSettings(key)}>
            <ExternalIcon /> Allow
          </button>
        )}
      </li>
    )
  }
  return (
    <>
      <ul className="ilist">
        {row('accessibility', 'Accessibility', 'Read button names, move the mouse and type.')}
        {row('screenRecording', 'Screen Recording', 'See the screen to decide where to click.')}
      </ul>
      {s.ghostHandsProblem && <p className="section__error">{s.ghostHandsProblem}</p>}
    </>
  )
}

function ApprovalsPage({ snap }: { snap: AppSnapshot }) {
  const [confirmFree, setConfirmFree] = useState(false)
  const free = snap.approvalMode === 'run_free'
  return (
    <>
      <fieldset className="ilist" disabled={free}>
        <legend className="sr-only">When agents ask before acting</legend>
        {APPROVAL_MODES.filter((m) => m.id !== 'run_free').map((m) => (
          <label key={m.id} className="irow irow--radio">
            <input type="radio" name="approval-mode" value={m.id} checked={snap.approvalMode === m.id} onChange={() => void window.kirogo.setApprovalMode(m.id)} />
            <span className="irow__icon" aria-hidden="true">
              <ModeIcon mode={m.id} />
            </span>
            <span className="irow__text">
              <span className="irow__label">{m.name}</span>
              <span className="irow__help">{m.help}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <p className="pagefoot__note">For every agent set to “Same as Settings”. An agent can ask more in its own profile.</p>

      <h3 className="ihead">Skip approvals</h3>
      <ul className="ilist">
        <li>
          <label className="irow irow--switch">
            <span className="irow__text">
              <span className="irow__label">Full access</span>
              <span className="irow__help" data-warn={free || undefined}>
                {free ? 'On: agents send, submit, pay and delete without asking.' : 'Agents do important steps without asking you. Leave off unless you trust the task.'}
              </span>
            </span>
            <input
              type="checkbox"
              role="switch"
              checked={free}
              onChange={(e) => {
                if (e.target.checked) setConfirmFree(true)
                else void window.kirogo.setApprovalMode('ask_risky')
              }}
            />
          </label>
        </li>
      </ul>
      {confirmFree && (
        <div className="confirm" role="alertdialog" aria-label="Confirm Full access">
          <span>Agents will send, submit, pay and delete without asking first. Cards already showing still need your answer.</span>
          <button type="button" className="btn btn--secondary btn--small" onClick={() => setConfirmFree(false)}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn--danger btn--small"
            onClick={() => {
              setConfirmFree(false)
              void window.kirogo.setApprovalMode('run_free')
            }}
          >
            Turn on Full access
          </button>
        </div>
      )}
      <p className="pagefoot__note">Blocked apps, terminals, password fields and task limits stay on. Esc or Stop always stops an agent.</p>
    </>
  )
}

function UsagePage({ snap }: { snap: AppSnapshot }) {
  const [checking, setChecking] = useState(false)
  const apps = snap.setup.backends.filter((b) => b.installed && !b.problem)
  return (
    <>
      {apps.length === 0 && <p className="pagefoot__note">Connect an AI app to see its limits.</p>}
      {apps.map((b) => {
        const r = snap.usage?.[b.id]
        return (
          <section key={b.id} aria-label={b.name}>
            <h3 className="ihead">
              {b.name}
              {r?.plan && <span className="ihead__aside">{r.plan.toLowerCase()}</span>}
            </h3>
            <ul className="ilist">
              {!r ? (
                <li className="irow">
                  <span className="skeleton skeleton--line" style={{ width: '60%' }} />
                </li>
              ) : r.windows.length === 0 ? (
                <li className="irow">
                  <span className="irow__help">{r.error ? `Couldn’t check: ${r.error}` : 'No limit reported.'}</span>
                </li>
              ) : (
                r.windows.map((w) => {
                  const now = Date.now()
                  const used = liveUse(w, now)
                  const when = whenFull(w, now)
                  return (
                    <li key={w.id} className="irow usage__row" data-energy={energyFor(used) ?? undefined}>
                      <span className="irow__text">
                        <span className="irow__label">{w.label}</span>
                        {when && used > 0 && <span className="irow__help">Back to full {when}</span>}
                      </span>
                      <span className="usage__bar" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(used)} aria-label={describeUse(w, now)} title={describeUse(w, now)}>
                        <span style={{ width: `${used}%` }} />
                      </span>
                      <span className="irow__value usage__pct">{Math.round(100 - used)}% left</span>
                    </li>
                  )
                })
              )}
            </ul>
            {r && !r.error && <p className="pagefoot__note">Checked {relativeTime(r.fetchedAt, Date.now())}.</p>}
          </section>
        )
      })}
      <div className="pagefoot">
        <p className="pagefoot__note">Checked every 10 minutes and after each task, with the app’s own status command.</p>
        <button
          type="button"
          className="btn btn--secondary btn--small"
          disabled={checking}
          onClick={async () => {
            setChecking(true)
            try {
              await window.kirogo.refreshUsage()
            } finally {
              setChecking(false)
            }
          }}
        >
          {checking ? <span className="spinner" aria-hidden="true" /> : <RefreshIcon />}
          {checking ? 'Checking…' : 'Check now'}
        </button>
      </div>
    </>
  )
}

function SafetyPage({ abortMs }: { abortMs: number[] }) {
  const [timing, setTiming] = useState(false)
  const sorted = [...abortMs].sort((a, b) => a - b)
  const median = sorted.length ? sorted[Math.floor(sorted.length / 2)]! : null
  const facts: [string, string][] = [
    ['Always off-limits', `${BLOCKED.join(', ')}, terminals inside code editors, password fields, and Klip itself.`],
    ['In code editors', 'Return and paste need your OK whenever Klip can’t tell what has focus, even with Full access.'],
    ['Important steps', `Send, Submit, Pay, Delete, pressing Return, ⌘Q and ⌘W, and anything in ${ASK_APPS.join(', ')}.`],
    ['Limits per task', `${FACTS.limits.actions} steps, ${FACTS.limits.minutes} minutes, ${FACTS.limits.failuresInARow} failures in a row, or ${FACTS.limits.sends} sends.`],
    ['One at a time', `Up to ${spell(FACTS.maxGhosts)} agents can chat. Only one uses your mouse and keyboard at a time.`],
    ['Take back control', 'Press Esc or move the mouse. ⌥⌘. stops every agent.'],
  ]
  return (
    <ul className="ilist">
      {facts.map(([k, v]) => (
        <li key={k} className="irow irow--fact">
          <span className="irow__label">{k}</span>
          <span className="irow__help">{v}</span>
        </li>
      ))}
      <li className="irow irow--stack">
        <label className="irow__check">
          <input type="checkbox" checked={timing} onChange={(e) => setTiming(e.target.checked)} />
          <span className="irow__label">Show takeover speed</span>
        </label>
        {timing && (
          <span className="irow__help">
            {median === null ? 'No takeovers yet this session.' : `Last ${sorted.length}: median ${median} ms, slowest ${sorted.at(-1)} ms. It is measured from when Klip is told to stop until the interrupted action reports back.`}
          </span>
        )}
      </li>
    </ul>
  )
}

function DataPage({ session }: { session: SessionView | null }) {
  const [confirm, setConfirm] = useState(false)
  const [clearing, setClearing] = useState(false)
  const name = session?.name ?? 'this agent'
  const clear = async () => {
    setClearing(true)
    try {
      if (session) await window.kirogo.clearHistory(session.id)
    } finally {
      setClearing(false)
      setConfirm(false)
    }
  }
  return (
    <>
      <ul className="ilist">
        <li className="irow irow--fact">
          <span className="irow__label">Stays on this Mac</span>
          <span className="irow__help">Chats and a log of agents’ actions. Typed text is logged only as a character count.</span>
        </li>
        <li className="irow irow--fact">
          <span className="irow__label">Never saved</span>
          <span className="irow__help">Screenshots, and anything proactive mode notices.</span>
        </li>
      </ul>
      <ul className="ilist">
        <li className="irow">
          <span className="irow__text">
            <span className="irow__label">Clear {name}’s chat</span>
            <span className="irow__help">Deletes the open chat. Can’t be undone.</span>
          </span>
          {confirm ? (
            <span className="irow__actions">
              <button type="button" className="btn btn--secondary btn--small" onClick={() => setConfirm(false)} disabled={clearing}>
                Cancel
              </button>
              <button type="button" className="btn btn--danger btn--small" onClick={() => void clear()} disabled={clearing}>
                {clearing && <span className="spinner" aria-hidden="true" />}
                Delete
              </button>
            </span>
          ) : (
            <button type="button" className="btn btn--danger btn--small" onClick={() => setConfirm(true)} disabled={!session || session.taskRunning}>
              Clear
            </button>
          )}
        </li>
      </ul>
    </>
  )
}
