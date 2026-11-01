import { useEffect, useState, type KeyboardEvent } from 'react'
import { MAX_NAME_LENGTH } from '@shared/ghosts'
import type { AppSnapshot, BackendId, SessionView } from '@shared/ipc'
import { GENERAL, MAX_TRAITS, PACES, TRAITS, isGeneral, toggleTrait, type PaceId } from '@shared/traits'
import { Ghost } from '../ghost/Ghost'
import { PencilIcon } from '../shared/icons'

const MODEL_NAMES = { haiku: 'Haiku', sonnet: 'Sonnet', opus: 'Opus' } as const

/** What a pace changes for this ghost's agent CLI, in one line. */
function paceNote(pace: PaceId | null, agent: BackendId | null): string {
  const p = PACES.find((x) => x.id === pace)
  if (!p) return 'General uses the agent CLI’s own default model and effort.'
  if (agent === 'claude') return `Runs on Claude ${MODEL_NAMES[p.claudeModel]}.${p.id === 'deep' ? ' Deep tasks use more of your Claude plan.' : ''}`
  if (agent === 'codex') return `Runs Codex with ${p.codexEffort} reasoning effort.`
  return 'Kiro CLI picks its own model, so pace only changes how the ghost works.'
}

/** The selected ghost: its name, which agent CLI it runs on, its personality, and whether it shows on the desktop. */
export function Profile({ snap, session }: { snap: AppSnapshot | null; session: SessionView | null }) {
  const [name, setName] = useState(session?.name ?? '')
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    setName(session?.name ?? '')
    setError(null)
  }, [session?.id, session?.name])

  if (!snap || !session) {
    return (
      <div className="profile" aria-busy="true">
        <span className="skeleton skeleton--hero" />
      </div>
    )
  }

  const p = session.personality
  const agent = session.backend ?? snap.setup.selected
  const defaultName = snap.setup.backends.find((b) => b.id === snap.setup.selected)?.name ?? 'Default'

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
  const setPace = (pace: PaceId | null) => void window.kirogo.setPersonality(session.id, { ...p, pace })

  return (
    <div className="profile">
      <section className="profile__hero" aria-label="Name">
        <Ghost look={session.look} status="idle" costume={session.costume} hair={session.hair} agent={session.backend} size={96} float badge={false} />
        <label className="profile__name">
          <span className="sr-only">Name</span>
          <input
            value={name}
            maxLength={MAX_NAME_LENGTH + 8}
            spellCheck={false}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? 'name-error' : undefined}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => void commitName()}
            onKeyDown={onNameKey}
          />
          <PencilIcon />
        </label>
        {error && (
          <p id="name-error" className="profile__error" role="alert">
            {error}
          </p>
        )}
      </section>

      <section className="group" aria-labelledby="p-agent">
        <h2 id="p-agent" className="group__title">
          Agent
        </h2>
        <fieldset className="segmented" disabled={session.taskRunning}>
          <legend className="sr-only">Agent CLI {session.name} runs on</legend>
          {[{ id: null, label: 'Default', title: `Follow Settings (${defaultName})` }, ...snap.setup.backends.map((b) => ({ id: b.id, label: b.name.replace(/ CLI$/, ''), title: b.problem ?? b.name }))].map((o) => (
            <label key={o.id ?? 'default'} className="segmented__opt" title={o.title} data-off={(o.id && snap.setup.backends.find((b) => b.id === o.id)?.problem) || undefined}>
              <input type="radio" name="agent" checked={session.backend === o.id} onChange={() => void window.kirogo.setGhostBackend(session.id, o.id)} />
              <span>{o.label}</span>
            </label>
          ))}
        </fieldset>
        <p className="group__note">
          {session.taskRunning
            ? `You can switch once ${session.name} finishes.`
            : session.backend === null
              ? `Uses ${defaultName}, the default in Settings. Switching starts a fresh conversation.`
              : (snap.setup.backends.find((b) => b.id === session.backend)?.problem ?? 'Switching starts a fresh conversation.')}
        </p>
      </section>

      <section className="group" aria-labelledby="p-pace">
        <div className="group__head">
          <h2 id="p-pace" className="group__title">
            Personality
          </h2>
          {!isGeneral(p) && (
            <button type="button" className="group__reset" onClick={() => void window.kirogo.setPersonality(session.id, GENERAL)}>
              Reset to General
            </button>
          )}
        </div>
        <fieldset className="segmented">
          <legend className="sr-only">Pace</legend>
          {[{ id: null, name: 'General', help: 'The agent CLI’s defaults.' }, ...PACES].map((o) => (
            <label key={o.id ?? 'general'} className="segmented__opt" title={o.help}>
              <input type="radio" name="pace" checked={p.pace === o.id} onChange={() => setPace(o.id)} />
              <span>{o.name}</span>
            </label>
          ))}
        </fieldset>
        <p className="group__note">{paceNote(p.pace, agent)}</p>

        <ul className="traits" aria-label={`Traits, up to ${MAX_TRAITS}`}>
          {TRAITS.map((t) => {
            const on = p.traits.includes(t.id)
            return (
              <li key={t.id}>
                <button type="button" className="trait" aria-pressed={on} onClick={() => void window.kirogo.setPersonality(session.id, toggleTrait(p, t.id))}>
                  <span className="trait__name">
                    {t.name}
                    <span className="trait__sin">{t.sin}</span>
                  </span>
                  <span className="trait__help">{t.help}</span>
                </button>
              </li>
            )
          })}
        </ul>
        <p className="group__note">Up to {MAX_TRAITS} traits; a fourth replaces the oldest. Traits shape how {session.name} works and talks. They never change what it is allowed to do.</p>
      </section>

      <section className="group" aria-labelledby="p-desk">
        <h2 id="p-desk" className="group__title">
          On the desktop
        </h2>
        <label className="switch">
          <span className="switch__text">
            <span className="switch__label">Show {session.name}</span>
            <span className="switch__help">Hidden ghosts still chat, and always appear while using your mouse or asking for approval.</span>
          </span>
          <input type="checkbox" role="switch" checked={!session.hidden} onChange={(e) => void window.kirogo.setGhostHidden(session.id, !e.target.checked)} />
        </label>
      </section>
    </div>
  )
}
