/**
 * Settings, laid out like Claude's: a short list of sections on the left, and the chosen
 * section on the right as plain rows (what it is, one line on what it does, the control).
 */

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { PEEK_EDGES, type PeekEdge } from '@shared/ghosts'
import type { AppSnapshot, BackendId, Permissions, SessionView } from '@shared/ipc'
import { APPROVAL_MODES } from '@shared/policy'
import { REMOTE_NOTICE_ROWS, remoteStopLine } from '@shared/remote-notice'
import { formatAccelerator } from '../shared/describe'
import { capitalizeLabel, describeUse, energyFor, liveUse, whenFull } from '@shared/usage'
import { relativeTime } from '@shared/chats'
import { FACTS, spell } from '@shared/facts'
import { Ghost } from '../ghost/Ghost'
import { ModeIcon } from './ModeIcon'
import { Proactive } from './Proactive'
import { Routines } from './Routines'
import { UI_NAMES } from '@shared/ui-names'
import { VoicePage } from './VoicePage'
import { GetLocalModelLink, LocalModelsPage } from './LocalModelsPage'
import { localAgentFor, pickModel, suitability } from '@shared/local-models'
import { Connections } from './Connections'
import { BoltIcon, ChevronIcon, ChipIcon, CrewIcon, FileIcon, LockIcon, MicIcon, ExternalIcon, GearIcon, PlugIcon, RefreshIcon, ShieldCheckIcon, SparkleIcon } from '../shared/icons'
import { AboutYou } from './AboutYou'
import { KlipLogo } from '../shared/KlipLogo'
import { DISCLOSURE } from '@shared/privacy'

const BLOCKED = FACTS.blockedApps
const ASK_APPS = ['Mail', 'Messages', 'Slack', 'Teams', 'Discord']

export type SettingsPage = 'agent' | 'app' | 'approvals' | 'connections' | 'proactive' | 'aboutyou' | 'voice' | 'local' | 'mac' | 'labs'

export const PAGES: Record<SettingsPage, { title: string; about: string; Icon: () => ReactNode }> = {
  agent: { title: 'General', about: 'Switches that apply to every agent.', Icon: GearIcon },
  app: { title: 'AI app', about: 'The AI app your agents think with, and how much of each app’s limit is left.', Icon: BoltIcon },
  approvals: { title: 'Approvals', about: 'When an agent stops and waits for your OK before acting.', Icon: ShieldCheckIcon },
  connections: { title: 'Connections', about: 'Other MCP tools your agents can use. Each starts off and asks before every call unless you choose otherwise.', Icon: PlugIcon },
  proactive: { title: 'Assistant', about: `Klip offers a hand at a good moment, and offers your ${UI_NAMES.scheduledMany} at the time you set. It never starts work without a tap.`, Icon: SparkleIcon },
  aboutyou: { title: 'About you', about: 'A few optional details Klip can use to fill in forms. Kept on this Mac, sent only when you ask it to fill one.', Icon: FileIcon },
  voice: { title: 'Voice', about: 'Talk with your agents and hear them answer while you work. Your voice is turned into text on this Mac; nothing is recorded or sent anywhere.', Icon: MicIcon },
  local: { title: 'Local models', about: 'Run private work on a model on this Mac, so what it reads never leaves it. Optional: Klip works without one.', Icon: ChipIcon },
  mac: { title: 'This Mac', about: 'What macOS lets agents do, what Klip keeps on this Mac, and how to clear it. Chat works without the permissions; Remote control and About my screen need both.', Icon: LockIcon },
  labs: { title: 'Labs', about: 'Features that work but are still rough. Off until you turn them on.', Icon: CrewIcon },
}

export const GROUPS: { label: string; pages: SettingsPage[] }[] = [
  { label: 'Agent settings', pages: ['agent', 'app', 'approvals', 'connections'] },
  { label: 'App', pages: ['proactive', 'aboutyou', 'voice', 'local', 'mac', 'labs'] },
]

export function Settings({ snap, session, page, onPage, onEditRoutine, onEditHabits, onOpenProfile, onOpenShortcuts }: { snap: AppSnapshot | null; session: SessionView | null; page: SettingsPage | null; onPage: (p: SettingsPage | null) => void; onEditRoutine: (id: string | null) => void; onEditHabits: () => void; onOpenProfile: () => void; onOpenShortcuts: () => void }) {
  const top = useRef<HTMLDivElement>(null)
  useEffect(() => {
    top.current?.scrollTo(0, 0)
  }, [page])

  if (!snap) {
    return (
      <div className="prefs" aria-busy="true">
        <span className="skeleton skeleton--block" />
      </div>
    )
  }
  // Two levels in one column: the list of sections, then one section with Back (the panel's back
  // arrow) returning to the list. Nothing sits beside the page, so it has the whole width.
  if (page === null) {
    return (
      <div className="prefs">
        <div className="prefs__page" ref={top}>
          <SettingsIndex snap={snap} onPage={onPage} />
        </div>
      </div>
    )
  }
  const info = PAGES[page]
  return (
    <div className="prefs">
      <div className="prefs__page" ref={top}>
        <h2 className="prefs__title">{info.title}</h2>
        <p className="prefs__lede">{info.about}</p>
        <PageBody page={page} snap={snap} session={session} onEditRoutine={onEditRoutine} onEditHabits={onEditHabits} onOpenProfile={onOpenProfile} onOpenShortcuts={onOpenShortcuts} onPage={onPage} />
      </div>
    </div>
  )
}

/** The Settings home: every section as one large row, grouped. Click one to open it. */
function SettingsIndex({ snap, onPage }: { snap: AppSnapshot; onPage: (p: SettingsPage) => void }) {
  return (
    <>
      <h2 className="prefs__title">Settings</h2>
      {GROUPS.map((g) => (
        <section key={g.label} className="sindex" aria-label={g.label}>
          <h3 className="ihead sindex__label">{g.label}</h3>
          <ul className="ilist">
            {g.pages.map((id) => {
              const P = PAGES[id]
              return (
                <li key={id}>
                  <button type="button" className="irow irow--nav sindex__row" onClick={() => onPage(id)}>
                    <span className="sindex__icon" aria-hidden="true">
                      <P.Icon />
                    </span>
                    <span className="irow__text">
                      <span className="irow__label">{P.title}</span>
                      <span className="irow__help sindex__about">{P.about}</span>
                    </span>
                    {needsAttention(id, snap) && <span className="prefs__dot" role="img" aria-label="needs attention" />}
                    <ChevronIcon />
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
      <p className="prefs__about">
        <KlipLogo size={18} />
        <span>0.1.0 · MIT</span>
      </p>
    </>
  )
}

/** A dot in the section list: something there needs the user. */
function needsAttention(id: SettingsPage, snap: AppSnapshot): boolean {
  const s = snap.setup
  if (id === 'app') return Boolean(s.backends.find((b) => b.id === s.selected)?.problem)
  if (id === 'approvals') return snap.approvalMode === 'run_free'
  if (id === 'proactive') return snap.proactive.recipes.some((r) => r.recipe.enabled && r.problem)
  return false
}

function PageBody({ page, snap, session, onEditRoutine, onEditHabits, onOpenProfile, onOpenShortcuts, onPage }: { page: SettingsPage; snap: AppSnapshot; session: SessionView | null; onEditRoutine: (id: string | null) => void; onEditHabits: () => void; onOpenProfile: () => void; onOpenShortcuts: () => void; onPage: (p: SettingsPage | null) => void }) {
  switch (page) {
    case 'agent':
      return (
        <>
          {/* One agent's name, look and role are edited in one place: its profile. */}
          <ul className="ilist">
            {snap.sessions.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  className="irow irow--nav"
                  onClick={() => {
                    if (s.id !== session?.id) void window.kirogo.selectGhost(s.id)
                    onOpenProfile()
                  }}
                >
                  <Ghost look={s.look} status={s.ghost.status} costume={s.costume} hair={s.hair} size={28} badge={false} />
                  <span className="irow__text">
                    <span className="irow__label">{s.name}’s profile</span>
                    <span className="irow__help">Name, color, role, AI app and model, and when it asks you.</span>
                  </span>
                  <ChevronIcon />
                </button>
              </li>
            ))}
            <li>
              <button type="button" className="irow irow--nav" onClick={onOpenShortcuts}>
                <span className="irow__text">
                  <span className="irow__label">Keyboard shortcuts</span>
                  <span className="irow__help">
                    {snap.shortcuts.quickBar ? `${formatAccelerator(snap.shortcuts.quickBar)} opens Klip from any app. ` : ''}Every shortcut, and which ones work. Also ⌘/.
                  </span>
                </span>
                <ChevronIcon />
              </button>
            </li>
          </ul>
          <h3 className="ihead ihead--section ihead--scope">All agents</h3>
          <ul className="ilist">
            <li className="irow">
              <span className="irow__text">
                <span className="irow__label">Practice task</span>
                <span className="irow__help">Watch an agent fill in a practice expense form from a practice receipt. Made-up files, and it asks before the last step.</span>
              </span>
              <button type="button" className="btn btn--secondary btn--small" disabled={snap.setup.practice === null} onClick={() => void window.kirogo.startPractice()}>
                {snap.setup.practice === 'done' ? 'Run it again' : 'Run it'}
              </button>
            </li>
            <SkillsRow snap={snap} />
            <PeekRow edge={snap.peekEdge} />
            <li>
              <label className="irow irow--switch">
                <span className="irow__text">
                  <span className="irow__label">Chime when an agent needs you</span>
                  <span className="irow__help">A soft sound when an agent asks for approval and Klip isn’t in front.</span>
                </span>
                <input type="checkbox" role="switch" checked={snap.notify.sound} onChange={(e) => void window.kirogo.setNotify(e.target.checked, snap.notify.banner)} />
              </label>
            </li>
            <li>
              <label className="irow irow--switch">
                <span className="irow__text">
                  <span className="irow__label">Notification when an agent needs you</span>
                  <span className="irow__help">A macOS notification that says what the agent wants to do. Click it to open the chat.</span>
                </span>
                <input type="checkbox" role="switch" checked={snap.notify.banner} onChange={(e) => void window.kirogo.setNotify(snap.notify.sound, e.target.checked)} />
              </label>
            </li>
          </ul>
        </>
      )
    case 'app':
      return (
        <>
          <AppPage snap={snap} onOpenLocal={() => onPage('local')} />
          <h3 className="ihead ihead--section ihead--scope">Usage</h3>
          <p className="scope-note">What’s left on each app you’re signed in to, whichever one is the default.</p>
          <UsagePage snap={snap} />
        </>
      )
    case 'approvals':
      return <ApprovalsPage snap={snap} />
    case 'connections':
      return <Connections snap={snap} />
    case 'proactive':
      return <TipsPage snap={snap} onEditRoutine={onEditRoutine} onEditHabits={onEditHabits} onOpenLocal={() => onPage('local')} />
    case 'aboutyou':
      return <AboutYou />
    case 'voice':
      return <VoicePage snap={snap} />
    case 'local':
      return <LocalModelsPage snap={snap} />
    case 'mac':
      return (
        <>
          <PermissionsPage snap={snap} />
          <h3 className="ihead ihead--section">Privacy</h3>
          <ul className="ilist">
            <li>
              <label className="irow irow--switch">
                <span className="irow__text">
                  <span className="irow__label">Hide Klip from screenshots and screen sharing</span>
                  <span className="irow__help">
                    {snap.hideFromCapture
                      ? 'Klip stays out of screenshots, screen recordings and shared screens, and out of what your agents see.'
                      : 'Klip shows up in recordings and screen shares, which is handy for demos. Agents may see Klip when they look at your screen.'}
                  </span>
                </span>
                <input type="checkbox" role="switch" checked={snap.hideFromCapture} onChange={(e) => void window.kirogo.setHideFromCapture(e.target.checked)} />
              </label>
            </li>
            <li>
              <label className="irow irow--switch">
                <span className="irow__text">
                  <span className="irow__label">Look at my screen when I don’t say what I mean</span>
                  <span className="irow__help">
                    {snap.lookWhenVague
                      ? 'For a vague message like “how do I do this?”, Klip reads the front window’s text first so it can answer. On a cloud agent that text goes to the model; on a model on this Mac it stays here.'
                      : 'Klip won’t read the screen on its own for a vague message; it will ask what you mean.'}
                  </span>
                </span>
                <input type="checkbox" role="switch" checked={snap.lookWhenVague} onChange={(e) => void window.kirogo.setLookWhenVague(e.target.checked)} />
              </label>
            </li>
          </ul>
          <DataPage session={session} snap={snap} onOpenLocal={() => onPage('local')} />
        </>
      )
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

const PEEK_WORDS: Record<PeekEdge, string> = { bottom: 'Bottom', left: 'Left', right: 'Right', top: 'Top' }

/** Resting agents tuck into a screen edge with just their head showing; this picks the edge. */
function PeekRow({ edge }: { edge: PeekEdge }) {
  const label = useId()
  return (
    <li className="irow irow--stack">
      <span className="irow__label" id={label}>
        Where agents rest
      </span>
      <fieldset className="segmented" aria-labelledby={label}>
        {PEEK_EDGES.map((id) => (
          <label key={id} className="segmented__opt">
            <input type="radio" name="peek-edge" checked={edge === id} onChange={() => void window.kirogo.setPeekEdge(id)} />
            <span>{PEEK_WORDS[id]}</span>
          </label>
        ))}
      </fieldset>
      <span className="irow__help">They peek out of this edge of the screen and come fully out for work, a question or a tip. Hover to see more, or drag one to another edge.</span>
    </li>
  )
}

/**
 * The skills the user installed in their agent CLIs (shared/skills.ts). Each CLI finds its
 * own; this shows what Klip found, so "/name" in the chat is something the user can see.
 */
function SkillsRow({ snap }: { snap: AppSnapshot }) {
  useEffect(() => void window.kirogo.checkSkills(), [])
  // Lists are long, so each starts closed: one line per agent with how many skills it has.
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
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
            const isOpen = open.has(b.id)
            const listId = `skills-${b.id}`
            return (
              <div key={b.id} className="skills__agent">
                {list.length === 0 ? (
                  <>
                    <span className="skills__who">{b.name}</span>
                    <span className="skills__none">No skills found</span>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="skills__toggle"
                      aria-expanded={isOpen}
                      aria-controls={listId}
                      onClick={() => setOpen((o) => (o.has(b.id) ? new Set([...o].filter((x) => x !== b.id)) : new Set(o).add(b.id)))}
                    >
                      <ChevronIcon />
                      <span className="skills__who">{b.name}</span>
                      <span className="skills__count">{list.length === 1 ? '1 skill' : `${list.length} skills`}</span>
                    </button>
                    {isOpen && (
                      <span id={listId} className="skills__list">
                        {list.map((k) => (
                          <span key={k.name} className="chip" title={k.description}>
                            /{k.name}
                          </span>
                        ))}
                      </span>
                    )}
                  </>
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

/** The assistant: Suggestions (what Klip offers, as choices), then Scheduled (routine files, and the rules behind the suggestions). */
// Coming back from the routine editor lands on Scheduled again, not on Suggestions.
let lastTab: 'tips' | 'routines' = 'tips'

/** Open the Assistant page on Scheduled next time, as after Schedule it on a Routine. */
export function openScheduledTab(): void {
  lastTab = 'routines'
}

function TipsPage({ snap, onEditRoutine, onEditHabits, onOpenLocal }: { snap: AppSnapshot; onEditRoutine: (id: string | null) => void; onEditHabits: () => void; onOpenLocal: () => void }) {
  const [tab, setTabState] = useState<'tips' | 'routines'>(lastTab)
  const setTab = (t: 'tips' | 'routines') => {
    lastTab = t
    setTabState(t)
  }
  return (
    <>
      <div
        className="tabs"
        role="tablist"
        aria-label="Assistant"
        onKeyDown={(e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
          e.preventDefault()
          const next = tab === 'tips' ? 'routines' : 'tips'
          setTab(next)
          document.getElementById(`tips-tab-${next}`)?.focus()
        }}
      >
        {(['tips', 'routines'] as const).map((id) => (
          <button key={id} type="button" role="tab" id={`tips-tab-${id}`} aria-selected={tab === id} aria-controls="tips-panel" tabIndex={tab === id ? 0 : -1} className="tabs__tab" onClick={() => setTab(id)}>
            {id === 'tips' ? 'Suggestions' : UI_NAMES.scheduled}
          </button>
        ))}
      </div>
      <div id="tips-panel" role="tabpanel" aria-labelledby={`tips-tab-${tab}`}>
        {tab === 'tips' ? <Proactive snap={snap} onOpenRoutines={() => setTab('routines')} onOpenLocal={onOpenLocal} onEditHabits={onEditHabits} /> : <Routines snap={snap} onEdit={onEditRoutine} />}
      </div>
    </>
  )
}

/** "Gregory", "Gregory and Katie", "Gregory, Katie and David". */
function listNames(names: string[]): string {
  return names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
}

/** Local as the default AI app: a model on this Mac (Ollama), through Claude Code or Codex. */
function LocalDefaultRow({ snap, onOpenLocal }: { snap: AppSnapshot; onOpenLocal: () => void }) {
  const [error, setError] = useState<string | null>(null)
  const via = localAgentFor(snap.setup.backends)
  const model = snap.local.available.running ? (pickModel(snap.local.available.models, snap.local.model, { tools: true, vision: false })?.name ?? null) : null
  const help = error ?? (!via ? 'Needs Claude Code or Codex installed.' : model ? `Runs on ${model}, on this Mac. Nothing leaves it.` : 'No local model is ready yet.')
  return (
    <label className="irow irow--radio" data-off={via ? undefined : true}>
      <input
        type="radio"
        name="backend"
        value="local"
        checked={snap.local.isDefault}
        disabled={!via}
        onChange={async () => {
          const r = await window.kirogo.setDefaultLocal(true)
          setError(r.ok ? null : r.error)
        }}
      />
      <span className="irow__text">
        <span className="irow__label">Local</span>
        <span className="irow__help" data-warn={(!model && snap.local.isDefault) || Boolean(error) || undefined}>
          {help}{' '}
          {(!model || snap.local.isDefault) && (
            <GetLocalModelLink onOpen={onOpenLocal}>{model ? 'Local model settings' : 'Set up a local model'}</GetLocalModelLink>
          )}
        </span>
      </span>
    </label>
  )
}

function AppPage({ snap, onOpenLocal }: { snap: AppSnapshot; onOpenLocal: () => void }) {
  const s = snap.setup
  const [rechecking, setRechecking] = useState(false)
  const checking = s.checking || rechecking
  const busy = snap.sessions.some((g) => g.taskRunning)
  const own = snap.sessions.filter((g) => g.backend !== null).map((g) => g.name)
  return (
    <>
      <h3 className="ihead ihead--scope">Default for all agents</h3>
      <p className="scope-note">
        {own.length === 0
          ? 'Every agent uses this one. To give one agent a different app, pick it in that agent’s profile.'
          : `Agents set to Default use this one. ${listNames(own)} ${own.length === 1 ? 'has' : 'have'} its own pick in ${own.length === 1 ? 'its' : 'their'} profile.`}
      </p>
      <fieldset className="ilist" disabled={busy}>
        <legend className="sr-only">Default AI app for all agents</legend>
        {s.backends.length === 0 && <span className="skeleton skeleton--block" />}
        {s.backends.map((b) => (
          <label key={b.id} className="irow irow--radio">
            <input type="radio" name="backend" value={b.id} checked={!snap.local.isDefault && s.selected === b.id} onChange={() => void window.kirogo.selectBackend(b.id as BackendId)} />
            <span className="irow__text">
              <span className="irow__label">{b.name}</span>
              <span className="irow__help" data-warn={Boolean(b.problem) || undefined}>
                {b.problem ?? 'Ready'}
              </span>
            </span>
          </label>
        ))}
        {s.backends.length > 0 && <LocalDefaultRow snap={snap} onOpenLocal={onOpenLocal} />}
      </fieldset>
      <div className="pagefoot">
        <p className="pagefoot__note">
          {busy ? 'You can switch once your agents finish their tasks.' : 'Your other MCP servers stay off unless you add them in Connections.'}{' '}
          <GetLocalModelLink onOpen={onOpenLocal}>Run on a model on this Mac (Ollama)</GetLocalModelLink>
        </p>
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
      {s.permissions && !(s.permissions.accessibility && s.permissions.screenRecording) && (
        <div className="fineprint">
          <p>Allow opens System Settings with Klip already in the list. Turn the switch on and Klip will notice. If it is on but still says off, or Klip isn’t in the list, reset and try again.</p>
          <button type="button" className="btn btn--secondary btn--small" onClick={() => void window.kirogo.resetPermissions()}>
            <RefreshIcon /> Reset and try again
          </button>
        </div>
      )}
      <h3 className="ihead ihead--section">Before you let an agent use your Mac</h3>
      <div className="fineprint">
        {/* The three points as headlines; each one's detail is a click away. */}
        <ul className="fineprint__points">
          {REMOTE_NOTICE_ROWS.map((r) => (
            <li key={r.id} data-warn={r.warn || undefined}>
              <details className="learnmore learnmore--title">
                <summary>{r.title}</summary>
                <p>{r.body}</p>
              </details>
            </li>
          ))}
        </ul>
        <p>{remoteStopLine(snap.shortcuts.stopAll ? formatAccelerator(snap.shortcuts.stopAll) : null)}</p>
        {snap.remoteNoticeSeen && (
          <button type="button" className="btn btn--secondary btn--small" onClick={() => void window.kirogo.setRemoteNoticeSeen(false)}>
            Show the notice again
          </button>
        )}
      </div>
    </>
  )
}

/** The choice made before Full access went on, so the page still shows what applies once it is off. */
let modeBeforeFree: 'ask_every' | 'ask_risky' | null = null

function ApprovalsPage({ snap }: { snap: AppSnapshot }) {
  const [confirmFree, setConfirmFree] = useState(false)
  const free = snap.approvalMode === 'run_free'
  const chosen = free ? (modeBeforeFree ?? 'ask_risky') : snap.approvalMode
  return (
    <>
      <fieldset className="ilist" disabled={free} data-paused={free || undefined}>
        <legend className="sr-only">When agents ask before acting</legend>
        {APPROVAL_MODES.filter((m) => m.id !== 'run_free').map((m) => (
          <label key={m.id} className="irow irow--radio">
            <input type="radio" name="approval-mode" value={m.id} checked={chosen === m.id} onChange={() => void window.kirogo.setApprovalMode(m.id)} />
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
      {free ? (
        <p className="pagefoot__note" role="status">
          Paused while Full access is on.
        </p>
      ) : (
        <p className="pagefoot__note">For every agent set to “Default”. An agent can ask more in its own profile.</p>
      )}

      <h3 className="ihead">Skip approvals</h3>
      <ul className="ilist">
        <li>
          <label className="irow irow--switch" data-danger={free || undefined}>
            <span className="irow__text">
              <span className="irow__label">Full access</span>
              <span className="irow__help" data-danger={free || undefined}>
                {free ? 'On: agents send, submit, pay and delete without asking.' : 'Agents do important steps without asking you. Leave off unless you trust the task.'}
              </span>
            </span>
            <input
              type="checkbox"
              role="switch"
              checked={free}
              onChange={(e) => {
                if (e.target.checked) setConfirmFree(true)
                else void window.kirogo.setApprovalMode(modeBeforeFree ?? 'ask_risky')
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
              if (snap.approvalMode === 'ask_every' || snap.approvalMode === 'ask_risky') modeBeforeFree = snap.approvalMode
              void window.kirogo.setApprovalMode('run_free')
            }}
          >
            Turn on Full access
          </button>
        </div>
      )}
      <p className="pagefoot__note">Blocked apps, terminals, password fields and task limits stay on. Esc or Stop always stops an agent.</p>
      <details className="rules">
        <summary>Rules that always apply</summary>
        <SafetyPage abortMs={snap.abortMs ?? []} doodleCalls={snap.doodleCalls} />
      </details>
    </>
  )
}

function UsagePage({ snap }: { snap: AppSnapshot }) {
  const [checking, setChecking] = useState(false)
  const apps = snap.setup.backends.filter((b) => b.installed && !b.problem)
  // One "Checked …" for the page: the oldest reading, so it never claims to be fresher than any group.
  const times = apps.flatMap((b) => {
    const r = snap.usage?.[b.id]
    return r && !r.error ? [r.fetchedAt] : []
  })
  const checkedAt = times.length ? Math.min(...times) : null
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
                        <span className="irow__label">{capitalizeLabel(w.label)}</span>
                        {when && used > 0 && <span className="irow__help">Back to full {when}</span>}
                      </span>
                      <span className="usage__bar" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(100 - used)} aria-label={describeUse(w, now)} title={describeUse(w, now)}>
                        <span style={{ width: `${Math.max(0, Math.min(100, 100 - used))}%` }} />
                      </span>
                      <span className="irow__value usage__pct">{Math.round(100 - used)}% left</span>
                    </li>
                  )
                })
              )}
            </ul>
          </section>
        )
      })}
      <div className="pagefoot">
        <p className="pagefoot__note">
          {checkedAt !== null && `Checked ${relativeTime(checkedAt, Date.now())}. `}It refreshes every 10 minutes and after each task, with the app’s own status command.
        </p>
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

function SafetyPage({ abortMs, doodleCalls }: { abortMs: number[]; doodleCalls: boolean }) {
  const [timing, setTiming] = useState(false)
  const sorted = [...abortMs].sort((a, b) => a - b)
  const median = sorted.length ? sorted[Math.floor(sorted.length / 2)]! : null
  const facts: [string, string][] = [
    ['Always off-limits', `${BLOCKED.join(', ')}, terminals inside code editors, password fields, and Klip itself.`],
    ['In code editors', 'Return and paste need your OK whenever Klip can’t tell what has focus, even with Full access.'],
    ['Important steps', `Send, Submit, Pay, Delete, pressing Return, ⌘Q and ⌘W, and anything in ${ASK_APPS.join(', ')}.`],
    ['Limits per task', `${FACTS.limits.actions} steps, ${FACTS.limits.minutes} minutes, ${FACTS.limits.failuresInARow} failures in a row, or ${FACTS.limits.sends} sends.`],
    ['One at a time', `Up to ${spell(FACTS.maxGhosts)} agents can chat. Only one uses your mouse and keyboard at a time.`],
    ['Take back control', 'Press Esc or Stop in the top right corner. ⌥⌘. stops every agent. Moving the mouse does not stop one, so you can approve a card.'],
  ]
  return (
    <ul className="ilist">
      {facts.map(([k, v]) => (
        <li key={k} className="irow irow--fact">
          <span className="irow__label">{k}</span>
          <span className="irow__help">{v}</span>
        </li>
      ))}
      <li>
        <label className="irow irow--switch">
          <span className="irow__text">
            <span className="irow__label">Sticky notes during calls</span>
            <span className="irow__help">When a microphone or camera is on, Klip keeps notes off your screen and writes them in the chat, in case you are sharing it.</span>
          </span>
          <input type="checkbox" role="switch" checked={doodleCalls} onChange={(e) => void window.kirogo.setDoodleCalls(e.target.checked)} />
        </label>
      </li>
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

function DataPage({ session, snap, onOpenLocal }: { session: SessionView | null; snap: AppSnapshot; onOpenLocal: () => void }) {
  const usable = snap.local.available.models.filter((m) => suitability(m, { tools: true, vision: false }).ok)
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
          <span className="irow__help">{DISCLOSURE.staysHere}</span>
        </li>
        <li className="irow irow--fact">
          <span className="irow__label">Sent to your AI app</span>
          <span className="irow__help">{DISCLOSURE.sent} Pages and documents an agent reads go too. {DISCLOSURE.sentAfterYes} Your AI app sends it on to its company.{' '}
            {usable.length > 0 ? `Private work runs on ${usable[0]!.name}, on this Mac, and never leaves it.` : <GetLocalModelLink onOpen={onOpenLocal}>Get a local model, so it never leaves your Mac</GetLocalModelLink>}
          </span>
        </li>
        <li className="irow irow--fact">
          <span className="irow__label">Never read or saved</span>
          <span className="irow__help">{DISCLOSURE.neverRead} Screenshots, and anything proactive mode notices, are never saved.</span>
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
