import { useEffect, useState, type KeyboardEvent } from 'react'
import { GetLocalModelLink } from './LocalModelsPage'
import { localAgentFor, pickModel } from '@shared/local-models'
import { LOOKS, MAX_NAME_LENGTH, type LookId } from '@shared/ghosts'
import type { AppSnapshot, BackendId, SessionView } from '@shared/ipc'
import { APPROVAL_MODES, type HelperAsk } from '@shared/policy'
import { MAX_ROLE_LENGTH, template } from '@shared/templates'
import { GENERAL, MAX_TRAITS, PACES, TRAITS, isGeneral, toggleTrait, type PaceId } from '@shared/traits'
import { Ghost } from '../ghost/Ghost'
import { ChevronIcon, PencilIcon } from '../shared/icons'
import { ModelPicker } from './ModelPicker'
import { enableRemote } from '../shared/RemoteToggle'
import { moodOf, useNow } from '../shared/useMood'

const MODEL_NAMES = { haiku: 'Haiku', sonnet: 'Sonnet', opus: 'Opus' } as const

/** What a Brain level changes for this helper, in one line. */
function paceNote(pace: PaceId | null, agent: BackendId | null, modelPicked: boolean, name: string): string {
  const p = PACES.find((x) => x.id === pace)
  if (!p) return 'Uses your AI app’s default model.'
  if (modelPicked && agent !== 'codex') return `A model is picked under Advanced, so this only changes how ${name} works.`
  if (agent === 'claude') return `Runs on Claude ${MODEL_NAMES[p.claudeModel]}.${p.id === 'deep' ? ' Smartest uses more of your Claude plan.' : ''}`
  if (agent === 'codex') return p.id === 'deep' ? 'Thinks longer before each step.' : p.id === 'quick' ? 'Thinks briefly before each step.' : 'Thinks a moderate amount before each step.'
  return `Changes how ${name} works. To pick a model, open Advanced.`
}

const ASK_NAMES: Record<HelperAsk, string> = { ask_risky: 'Important steps', ask_every: 'Every step' }
const DEFAULT_ASK_WORDS: Record<string, string> = { ask_risky: 'important steps', ask_every: 'every step', run_free: 'never' }

/** The selected helper: its name and role, Brain level, when it asks, how it works, and Advanced. */
export function Profile({ snap, session, onOpenLocal }: { snap: AppSnapshot | null; session: SessionView | null; onOpenLocal?: () => void }) {
  const [name, setName] = useState(session?.name ?? '')
  const [role, setRole] = useState(session?.role ?? '')
  const [error, setError] = useState<string | null>(null)
  const now = useNow()
  const [localError, setLocalError] = useState<string | null>(null)
  useEffect(() => {
    setName(session?.name ?? '')
    setError(null)
    setLocalError(null)
  }, [session?.id, session?.name])
  useEffect(() => setRole(session?.role ?? ''), [session?.id, session?.role])

  const localVia = snap ? localAgentFor(snap.setup.backends) : null
  const localModel = snap && snap.local.available.running ? (pickModel(snap.local.available.models, snap.local.model, { tools: true, vision: false })?.name ?? null) : null

  if (!snap || !session) {
    return (
      <div className="profile" aria-busy="true">
        <span className="skeleton skeleton--hero" />
      </div>
    )
  }

  const p = session.personality
  const agent = session.backend ?? snap.setup.selected
  const defaultName = snap.local.isDefault ? 'Local' : (snap.setup.backends.find((b) => b.id === snap.setup.selected)?.name ?? 'Default')
  const tpl = template(session.template)
  const globalMode = APPROVAL_MODES.find((m) => m.id === snap.approvalMode)!

  const commitName = async () => {
    if (name.trim() === session.name) return setError(null)
    const r = await window.kirogo.renameGhost(session.id, name)
    if (r.ok) setError(null)
    else setError(r.error)
  }
  const onNameKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') e.currentTarget.blur()
    if (e.key === 'Escape') {
      e.preventDefault()
      setName(session.name)
      setError(null)
    }
  }
  const pickLook = async (look: LookId) => {
    const r = await window.kirogo.setGhostLook(session.id, look)
    setError(r.ok ? null : r.error)
  }
  const commitRole = () => {
    if (role.trim() !== session.role) void window.kirogo.setGhostRole(session.id, role)
  }
  const setPace = (pace: PaceId | null) => void window.kirogo.setPersonality(session.id, { ...p, pace })

  return (
    <div className="profile">
      <section className="profile__hero" aria-label="Name">
        <Ghost look={session.look} status="idle" costume={session.costume} hair={session.hair} size={56} float badge={false} mood={moodOf(snap, session, now)} />
        <div className="profile__who">
        <label className="profile__name">
          <span className="sr-only">Name</span>
          <input
            value={name}
            maxLength={MAX_NAME_LENGTH + 8}
            readOnly={session.primary}
            title={session.primary ? 'Klip keeps its name' : undefined}
            spellCheck={false}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'name-error' : undefined}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => void commitName()}
            onKeyDown={onNameKey}
          />
          {!session.primary && <PencilIcon />}
        </label>
        <p className="profile__summary">
          {session.local ? 'On a local model' : `On ${snap.setup.backends.find((b) => b.id === (session.backend ?? snap.setup.selected))?.name ?? 'its AI app'}`} · {session.lookOnly ? 'Only looks until you turn on Remote control' : session.mode === 'ask_every' ? 'Asks before every step' : session.mode === 'run_free' ? 'Full access' : 'Asks before important steps'}
        </p>
        </div>
        {tpl && tpl.id !== 'blank' && <span className="profile__template">{tpl.name}</span>}
        {error && (
          <p id="name-error" className="profile__error" role="alert">
            {error}
          </p>
        )}
      </section>

      <section className="group" aria-labelledby="p-look">
        <h2 id="p-look" className="group__title">
          Color
        </h2>
        <fieldset className="looks">
          <legend className="sr-only">{session.name}’s color</legend>
          {LOOKS.map((l) => {
            const holder = snap.sessions.find((o) => o.id !== session.id && o.look === l.id)
            return (
              <label key={l.id} className="looks__opt" title={holder ? `${l.name}: ${holder.name} has this color` : l.name}>
                <input type="radio" name="look" checked={session.look === l.id} disabled={Boolean(holder)} onChange={() => void pickLook(l.id)} />
                <Ghost look={l.id} status="idle" costume={null} size={28} badge={false} />
                <span className="looks__name">{l.name}</span>
              </label>
            )
          })}
        </fieldset>
        <p className="group__note">Each open agent has its own color. {session.name} keeps its name and outfit.</p>
      </section>

      <section className="group" aria-labelledby="p-role">
        <h2 id="p-role" className="group__title">
          What {session.name} does
        </h2>
        <label className="sr-only" htmlFor="p-role-input">
          Role
        </label>
        <textarea
          id="p-role-input"
          className="role__input"
          rows={3}
          maxLength={MAX_ROLE_LENGTH}
          value={role}
          placeholder="For example: Keeps my Downloads folder tidy and files receipts into Documents/Receipts."
          onChange={(e) => setRole(e.target.value)}
          onBlur={commitRole}
        />
        <p className="group__note">Said to {session.name} before every task. It shapes the work, never what {session.name} is allowed to do.</p>
        {tpl?.limit && <p className="group__note">{tpl.limit}</p>}
      </section>

      <section className="group" aria-labelledby="p-agent">
        <h2 id="p-agent" className="group__title">
          AI app
        </h2>
        <fieldset className="segmented" disabled={session.taskRunning}>
          <legend className="sr-only">AI app {session.name} uses</legend>
          {[{ id: null, label: 'Default', title: `Follow Settings (${snap.local.isDefault ? 'Local' : defaultName})` }, ...snap.setup.backends.map((b) => ({ id: b.id, label: b.name.replace(/ CLI$/, ''), title: !b.installed ? 'Not installed' : (b.problem ?? b.name) }))].map((o) => (
            <label key={o.id ?? 'default'} className="segmented__opt" title={o.title} data-off={(o.id && (snap.setup.backends.find((b) => b.id === o.id)?.problem || !snap.setup.backends.find((b) => b.id === o.id)?.installed)) || undefined} aria-label={o.title === 'Not installed' ? `${o.label}, not installed` : undefined}>
              <input type="radio" name="agent" checked={!session.local && session.backend === o.id} onChange={() => { setLocalError(null); void window.kirogo.setGhostBackend(session.id, o.id) }} />
              <span>{o.label}</span>
            </label>
          ))}
          <label className="segmented__opt" title={localVia ? 'A model on this Mac, through Ollama' : 'Needs Claude Code or Codex installed'} data-off={localVia ? undefined : true}>
            <input
              type="radio"
              name="agent"
              checked={session.local}
              disabled={!localVia}
              onChange={async () => {
                const r = await window.kirogo.setGhostLocal(session.id, true)
                setLocalError(r.ok ? null : r.error)
              }}
            />
            <span>Local</span>
          </label>
        </fieldset>
        <p className="group__note">
          {session.taskRunning
            ? `You can switch once ${session.name} finishes.`
            : localError
              ? localError
              : session.local
                ? localModel
                  ? `Runs on ${localModel}, on this Mac. Nothing leaves it.`
                  : 'No local model is ready yet.'
                : session.backend === null
              ? `Uses ${defaultName}, the default in Settings. Switching starts a fresh conversation.`
              : (snap.setup.backends.find((b) => b.id === session.backend)?.problem ?? `Switching starts a fresh conversation. Default is ${defaultName.replace(/ CLI$/, '')}.`)}
        </p>
        {onOpenLocal && (session.local || !localModel) && (
          <p className="group__note">
            <GetLocalModelLink onOpen={onOpenLocal}>{session.local ? 'Local model settings' : 'Set up a local model'}</GetLocalModelLink>
          </p>
        )}
      </section>

      <section className="group" aria-labelledby="p-pace">
        <h2 id="p-pace" className="group__title">
          Model
        </h2>
        <fieldset className="segmented">
          <legend className="sr-only">Model</legend>
          {[{ id: null, name: 'Default', help: 'Your AI app’s default model.' }, ...PACES].map((o) => (
            <label key={o.id ?? 'usual'} className="segmented__opt" title={o.help}>
              <input type="radio" name="pace" checked={p.pace === o.id} onChange={() => setPace(o.id)} />
              <span>{o.name}</span>
            </label>
          ))}
        </fieldset>
        <p className="group__note">{paceNote(p.pace, agent, session.model?.agent === agent, session.name)}</p>
      </section>

      <section className="group" aria-labelledby="p-ask">
        <h2 id="p-ask" className="group__title">
          Asks you before
        </h2>
        <fieldset className="segmented">
          <legend className="sr-only">When {session.name} asks before acting</legend>
          {([null, 'ask_risky', 'ask_every'] as const).map((id) => (
            <label key={id ?? 'follow'} className="segmented__opt" title={id ? APPROVAL_MODES.find((m) => m.id === id)!.help : `Follow Settings: ${globalMode.name}`}>
              <input type="radio" name="ask" checked={session.ask === id} onChange={() => void window.kirogo.setGhostAsk(session.id, id)} />
              {/* "Default" says nothing on its own: name what it is now. */}
              <span>{id ? ASK_NAMES[id] : `Default (${DEFAULT_ASK_WORDS[snap.approvalMode]})`}</span>
            </label>
          ))}
        </fieldset>
        <p className="group__note" data-warn={session.mode === 'run_free' || undefined}>
          {session.mode === 'run_free'
            ? `Settings is on Full access, so ${session.name} doesn’t ask before anything. Pick Important steps to keep it asking.`
            : (APPROVAL_MODES.find((m) => m.id === session.mode)?.help ?? '')}
        </p>
        <label className="switch">
          <span className="switch__text">
            <span className="switch__label">Remote control</span>
            <span className="switch__help">
              {session.name} can click, type, scroll and open apps. Off, it only looks at the screen and answers. <span className="switch__also">Also in the message box.</span>
            </span>
          </span>
          <input type="checkbox" role="switch" checked={!session.lookOnly} onChange={(e) => (e.target.checked ? enableRemote(snap, session) : void window.kirogo.setGhostLookOnly(session.id, true))} />
        </label>
      </section>

      <section className="group" aria-labelledby="p-traits">
        <div className="group__head">
          <h2 id="p-traits" className="group__title">
            How {session.name} works
          </h2>
          {!isGeneral(p) && p.traits.length > 0 && (
            <button type="button" className="group__reset" onClick={() => void window.kirogo.setPersonality(session.id, { ...GENERAL, pace: p.pace })}>
              Clear
            </button>
          )}
        </div>
        <ul className="traits" aria-label={`Traits, up to ${MAX_TRAITS}`}>
          {TRAITS.map((t) => {
            const on = p.traits.includes(t.id)
            return (
              <li key={t.id}>
                <button type="button" className="trait" aria-pressed={on} onClick={() => void window.kirogo.setPersonality(session.id, toggleTrait(p, t.id))}>
                  <span className="trait__name">{t.name}</span>
                  <span className="trait__help">{t.help}</span>
                </button>
              </li>
            )
          })}
        </ul>
        <p className="group__note">Up to {MAX_TRAITS}; a fourth replaces the oldest.</p>
      </section>

      <section className="group" aria-labelledby="p-desk">
        <h2 id="p-desk" className="group__title">
          On the desktop
        </h2>
        <label className="switch">
          <span className="switch__text">
            <span className="switch__label">Show {session.name}</span>
            <span className="switch__help">Only your first agent shows by default. Hidden agents still chat, and appear while using your Mac or asking you something.</span>
          </span>
          <input type="checkbox" role="switch" checked={!session.hidden} onChange={(e) => void window.kirogo.setGhostHidden(session.id, !e.target.checked)} />
        </label>
      </section>

      {agent && (
        <details className="advanced">
          <summary className="advanced__summary">
            <ChevronIcon />
            Advanced
          </summary>
          <section className="group" aria-label="Exact model">
            <ModelPicker snap={snap} session={session} agent={agent} />
          </section>
        </details>
      )}
    </div>
  )
}
