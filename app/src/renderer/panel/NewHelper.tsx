/** New helper: a gallery of templates. One click makes the helper and opens its chat with starter tasks. */

import { useState } from 'react'
import { LOOKS } from '@shared/ghosts'
import type { AppSnapshot } from '@shared/ipc'
import { TEMPLATES, type Template, type TemplateId } from '@shared/templates'
import { PACES } from '@shared/traits'
import { Ghost } from '../ghost/Ghost'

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
        <Ghost look={look} status="idle" costume={null} agent={snap.setup.selected} size={64} float badge={false} />
        <div>
          <h2 className="gallery__title">What should your new agent do?</h2>
          <p className="gallery__text">{full ? 'You have five agents, the most at once. Close one to make room.' : 'Pick one to start. You can change its name, look and what it does later.'}</p>
        </div>
      </div>
      <ul className="gallery__grid" aria-label="Agent templates">
        {TEMPLATES.map((t) => (
          <li key={t.id}>
            <button type="button" className="tpl" data-template={t.id} disabled={full || creating !== null} onClick={() => void create(t.id)}>
              <span className="tpl__name">
                {t.name}
                {creating === t.id && <span className="spinner" aria-hidden="true" />}
              </span>
              <span className="tpl__summary">{t.summary}</span>
              {t.id !== 'blank' && <span className="tpl__meta">{meta(t)}</span>}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
