/** New helper: a gallery of templates. One click makes the helper and opens its chat with starter tasks. */

import { useEffect, useState } from 'react'
import { closeConfirmText } from '@shared/chats'
import { LOOKS } from '@shared/ghosts'
import type { AppSnapshot } from '@shared/ipc'
import { TEMPLATES, type Template, type TemplateId } from '@shared/templates'
import { PACES } from '@shared/traits'
import { Ghost } from '../ghost/Ghost'
import { CloseIcon } from '../shared/icons'

function meta(t: Template): string {
  const brain = PACES.find((p) => p.id === t.pace)?.name ?? 'Default'
  const ask = t.lookOnly ? 'Only looks' : t.ask === 'ask_every' ? 'Asks before every step' : 'Asks before important steps'
  return `${brain} brain · ${ask}`
}

export function NewHelper({ snap, onCreated }: { snap: AppSnapshot | null; onCreated: () => void }) {
  const [creating, setCreating] = useState<TemplateId | null>(null)
  if (!snap) return <div className="gallery" aria-busy="true" />
  const full = snap.sessions.length >= snap.maxGhosts
  const used = new Set(snap.sessions.map((s) => s.look))
  const look = LOOKS.find((l) => !used.has(l.id))?.id ?? 'mist'

  const [confirmClose, setConfirmClose] = useState<string | null>(null)
  useEffect(() => {
    if (!confirmClose) return
    const t = setTimeout(() => setConfirmClose(null), 3000)
    return () => clearTimeout(t)
  }, [confirmClose])
  const create = async (id: TemplateId) => {
    setCreating(id)
    try {
      await window.kirogo.createGhost(id)
      onCreated()
    } finally {
      setCreating(null)
    }
  }

  return (
    <div className="gallery">
      <div className="gallery__intro">
        <Ghost look={look} status="idle" costume={null} size={64} float badge={false} />
        <div>
          <h2 className="gallery__title">What should your new agent do?</h2>
          <p className="gallery__text">{full ? 'You have five agents, the most at once. Close one to make room for a new one.' : 'Pick one to start. You can change its name, look and what it does later.'}</p>
        </div>
      </div>
      {full && (
        <ul className="gallery__current" aria-label="Your agents">
          {snap.sessions.map((s) => (
            <li key={s.id} className="gallery__agent">
              <Ghost look={s.look} status="idle" costume={s.costume} hair={s.hair} size={32} badge={false} />
              <span className="gallery__agent-name">{s.name}</span>
              <button
                type="button"
                className="btn btn--secondary btn--small"
                data-confirm={confirmClose === s.id || undefined}
                disabled={s.taskRunning}
                title={s.taskRunning ? `${s.name} is working. Stop it first.` : undefined}
                aria-label={confirmClose === s.id ? `${closeConfirmText(s.chats)} Close ${s.name}` : `Close ${s.name}`}
                onClick={() => {
                  if (confirmClose === s.id) {
                    setConfirmClose(null)
                    void window.kirogo.closeGhost(s.id)
                  } else setConfirmClose(s.id)
                }}
              >
                {confirmClose === s.id ? closeConfirmText(s.chats) : (
                  <>
                    <CloseIcon /> Close
                  </>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
      {!full && (
      <ul className="gallery__grid" aria-label="Agent templates">
        {TEMPLATES.map((t) => (
          <li key={t.id}>
            <button type="button" className="tpl" data-template={t.id} disabled={creating !== null} onClick={() => void create(t.id)}>
              <span className="tpl__name">
                {t.name}
                {creating === t.id && <span className="spinner" aria-hidden="true" />}
              </span>
              <span className="tpl__summary">{t.summary}</span>
              {t.limit && <span className="tpl__summary">{t.limit}</span>}
              {t.id !== 'blank' && <span className="tpl__meta">{meta(t)}</span>}
            </button>
          </li>
        ))}
      </ul>
      )}
    </div>
  )
}
