/**
 * Model for one ghost, from the list its agent CLI reports (never a list built into
 * KiroGo). "Default" leaves the choice to the CLI. "Other model name…" takes any name the
 * CLI accepts, for models it doesn't list (for example a full Claude model name).
 */

import { useEffect, useState } from 'react'
import { relativeTime } from '@shared/chats'
import type { AppSnapshot, BackendId, SessionView } from '@shared/ipc'
import { isModelId, type ModelCatalog } from '@shared/models'
import { RefreshIcon } from '../shared/icons'

const OTHER = '__other__'
const DEFAULT = '__default__'

/** A note only when the list couldn't be fetched; a fresh list needs no explanation. */
function problemNote(c: ModelCatalog | undefined, cliName: string, now: number): string | null {
  if (!c || c.source === 'cli') return null
  if (c.source === 'cache') return `${cliName} couldn’t be asked just now (${c.error ?? 'no answer'}). Showing the list from ${relativeTime(c.fetchedAt, now)}.`
  return `${cliName} couldn’t list its models (${c.error ?? 'no answer'}). You can still type a model name.`
}

export function ModelPicker({ snap, session, agent }: { snap: AppSnapshot; session: SessionView; agent: BackendId }) {
  const catalog = snap.models[agent]
  const cliName = snap.setup.backends.find((b) => b.id === agent)?.name ?? 'The agent CLI'
  const choice = session.model?.agent === agent ? session.model : null
  const listed = Boolean(choice && catalog?.models.some((m) => m.id === choice.id))
  const [other, setOther] = useState(choice && !listed ? choice.id : '')
  const [showOther, setShowOther] = useState(Boolean(choice && !listed))
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Opening the profile asks the CLI again if its list is more than a few hours old.
  useEffect(() => {
    void window.kirogo.refreshModels(agent)
  }, [agent])

  useEffect(() => {
    setShowOther(Boolean(choice && !listed))
    setOther(choice && !listed ? choice.id : '')
    setError(null)
  }, [choice?.id, listed, session.id])

  const value = showOther ? OTHER : choice ? choice.id : DEFAULT
  const current = catalog?.models.find((m) => m.id === choice?.id)
  const defaultName = catalog?.defaultId ? (catalog.models.find((m) => m.id === catalog.defaultId)?.name ?? catalog.defaultId) : null

  const pick = (v: string) => {
    setError(null)
    if (v === OTHER) {
      setShowOther(true)
      return
    }
    setShowOther(false)
    void window.kirogo.setGhostModel(session.id, v === DEFAULT ? null : { agent, id: v })
  }

  const commitOther = () => {
    const id = other.trim()
    if (!id) return setError(null)
    if (!isModelId(id)) return setError('Use the model’s name as the CLI spells it: letters, numbers, dots and dashes, no spaces.')
    setError(null)
    void window.kirogo.setGhostModel(session.id, { agent, id })
  }

  const refresh = async () => {
    setRefreshing(true)
    try {
      await window.kirogo.refreshModels(agent, true)
    } finally {
      setRefreshing(false)
    }
  }

  return (
    <div className="model">
      <div className="model__row">
        <label className="model__label" htmlFor={`model-${session.id}`}>
          Model
        </label>
        <select id={`model-${session.id}`} className="model__select" value={value} disabled={session.taskRunning} onChange={(e) => pick(e.target.value)}>
          <option value={DEFAULT}>{defaultName ? `Default (${defaultName})` : `${cliName.replace(/ CLI$/, '')} default`}</option>
          {catalog?.models.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
              {m.alias ? ' (newest)' : ''}
            </option>
          ))}
          <option value={OTHER}>Other model name…</option>
        </select>
        <button type="button" className="model__refresh" onClick={() => void refresh()} disabled={refreshing} aria-label={`Ask ${cliName} for its models again`} title={`Ask ${cliName} for its models again`}>
          {refreshing ? <span className="spinner" aria-hidden="true" /> : <RefreshIcon />}
        </button>
      </div>

      {showOther && (
        <div className="model__other">
          <label className="sr-only" htmlFor={`model-other-${session.id}`}>
            Model name
          </label>
          <input
            id={`model-other-${session.id}`}
            className="model__input"
            value={other}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            placeholder={agent === 'claude' ? 'For example claude-opus-5-5' : 'The model’s name, as the CLI spells it'}
            aria-invalid={error ? true : undefined}
            aria-describedby={`model-note-${session.id}`}
            onChange={(e) => setOther(e.target.value)}
            onBlur={commitOther}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
            }}
          />
        </div>
      )}

      {(() => {
        const note = error ?? (session.taskRunning ? `You can change it once ${session.name} finishes.` : current?.description || (showOther && choice ? `${cliName} checks the name when the next task starts.` : ''))
        return note ? (
          <p className="group__note" id={`model-note-${session.id}`} role={error ? 'alert' : undefined}>
            {note}
          </p>
        ) : null
      })()}
      {!error && !session.taskRunning && problemNote(catalog, cliName, Date.now()) && <p className="group__note">{problemNote(catalog, cliName, Date.now())}</p>}
    </div>
  )
}
