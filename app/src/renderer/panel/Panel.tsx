import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { WORKING } from '@shared/ghost-state'
import type { AppSnapshot, SessionView } from '@shared/ipc'
import { Ghost, STATUS_LABELS } from '../ghost/Ghost'
import { CloseIcon, CursorIcon, PlusIcon } from '../shared/icons'
import { useSnapshot } from '../shared/useSnapshot'
import { Activity } from './Activity'
import { Chat } from './Chat'
import { Settings } from './Settings'
import { Wardrobe } from './Wardrobe'

const TABS = [
  { id: 'chat', label: 'Chat' },
  { id: 'activity', label: 'Activity' },
  { id: 'wardrobe', label: 'Wardrobe' },
  { id: 'settings', label: 'Settings' },
] as const

type TabId = (typeof TABS)[number]['id']

function useRovingKeys<T extends string>(ids: readonly T[], current: T, onMove: (id: T) => void) {
  return (e: KeyboardEvent) => {
    const i = ids.indexOf(current)
    let next = i
    if (e.key === 'ArrowRight') next = (i + 1) % ids.length
    else if (e.key === 'ArrowLeft') next = (i - 1 + ids.length) % ids.length
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = ids.length - 1
    else return
    e.preventDefault()
    onMove(ids[next]!)
  }
}

export function Panel() {
  const snap = useSnapshot()
  const [tab, setTab] = useState<TabId>('chat')
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  const onTabKey = useRovingKeys(
    TABS.map((t) => t.id),
    tab,
    (id) => {
      setTab(id)
      tabRefs.current[id]?.focus()
    },
  )

  const session = snap?.sessions.find((s) => s.id === snap.selectedId) ?? snap?.sessions[0] ?? null
  const backendName = snap?.setup.backends.find((b) => b.id === snap.setup.selected)?.name
  const anyApproval = snap?.sessions.some((s) => s.approval)

  return (
    <div className="panel">
      <header className="panel__header">
        <h1 className="panel__title">KiroGo</h1>
        <span className="panel__spacer" />
        {snap?.approvalMode === 'run_free' && <span className="chip chip--free">Run free</span>}
        {backendName && <span className="chip">{backendName}</span>}
      </header>

      {snap ? <GhostSwitcher snap={snap} /> : <div className="switcher" aria-busy="true"><span className="skeleton skeleton--ghosttab" /></div>}

      {session && (
        <p className="panel__status" data-status={session.ghost.status} aria-live="polite">
          <span className="panel__status-name">{session.name}</span>
          <span className="panel__status-text">{session.taskRunning ? session.ghost.message : STATUS_LABELS[session.ghost.status]}</span>
          {session.hasDesktop && (
            <span className="panel__desk">
              <CursorIcon /> Using the desktop
            </span>
          )}
        </p>
      )}

      <nav className="tabs" role="tablist" aria-label="KiroGo sections" onKeyDown={onTabKey}>
        {TABS.map((t) => (
          <button
            key={t.id}
            ref={(el) => {
              tabRefs.current[t.id] = el
            }}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`tabpanel-${t.id}`}
            tabIndex={tab === t.id ? 0 : -1}
            className="tabs__tab"
            onClick={() => setTab(t.id)}
          >
            {t.label}
            {t.id === 'wardrobe' && snap?.wardrobe.fresh && <span className="tabs__dot" aria-label="new costume" />}
            {t.id === 'activity' && anyApproval && <span className="tabs__dot tabs__dot--ask" aria-label="approval waiting" />}
          </button>
        ))}
      </nav>

      <main className="panel__body" role="tabpanel" id={`tabpanel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'chat' && <Chat snap={snap} session={session} onOpenSettings={() => setTab('settings')} />}
        {tab === 'activity' && <Activity snap={snap} />}
        {tab === 'wardrobe' && <Wardrobe snap={snap} session={session} />}
        {tab === 'settings' && <Settings snap={snap} session={session} />}
      </main>
    </div>
  )
}

/** One tab per ghost, plus a button for a new one. Arrow keys move between ghosts. */
function GhostSwitcher({ snap }: { snap: AppSnapshot }) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({})
  const [confirmClose, setConfirmClose] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const ids = snap.sessions.map((s) => s.id)
  const current = snap.selectedId ?? ids[0] ?? ''
  const onKey = useRovingKeys(ids, current, (id) => {
    void window.kirogo.selectGhost(id)
    refs.current[id]?.focus()
  })
  const full = snap.sessions.length >= snap.maxGhosts

  useEffect(() => {
    if (!confirmClose) return
    const t = setTimeout(() => setConfirmClose(null), 3000)
    return () => clearTimeout(t)
  }, [confirmClose])

  const create = async () => {
    setCreating(true)
    try {
      await window.kirogo.createGhost()
    } finally {
      setCreating(false)
    }
  }

  return (
    <div className="switcher">
      <div className="switcher__list" role="tablist" aria-label="Ghosts" onKeyDown={onKey}>
        {snap.sessions.map((s) => (
          <GhostTab
            key={s.id}
            session={s}
            selected={s.id === current}
            closable={snap.sessions.length > 1}
            confirming={confirmClose === s.id}
            refCb={(el) => {
              refs.current[s.id] = el
            }}
            onClose={() => {
              if (confirmClose === s.id) {
                setConfirmClose(null)
                void window.kirogo.closeGhost(s.id)
              } else setConfirmClose(s.id)
            }}
          />
        ))}
      </div>
      <button
        type="button"
        className="switcher__add"
        onClick={() => void create()}
        disabled={full || creating}
        aria-label={full ? `Five ghosts is the limit` : 'New ghost'}
        title={full ? `Five ghosts is the limit` : 'New ghost'}
      >
        {creating ? <span className="spinner" aria-hidden="true" /> : <PlusIcon />}
      </button>
    </div>
  )
}

function GhostTab({ session: s, selected, closable, confirming, refCb, onClose }: { session: SessionView; selected: boolean; closable: boolean; confirming: boolean; refCb: (el: HTMLButtonElement | null) => void; onClose: () => void }) {
  const working = WORKING.has(s.ghost.status)
  const state = s.approval ? 'Needs you' : working ? STATUS_LABELS[s.ghost.status] : s.unread ? 'New reply' : null
  return (
    <div className="ghosttab" data-selected={selected || undefined} data-look={s.look}>
      <button
        ref={refCb}
        type="button"
        role="tab"
        aria-selected={selected}
        tabIndex={selected ? 0 : -1}
        className="ghosttab__main"
        onClick={() => void window.kirogo.selectGhost(s.id)}
        aria-label={`${s.name}${state ? `, ${state}` : ''}`}
      >
        <Ghost look={s.look} status={s.ghost.status} costume={s.costume} size={32} />
        <span className="ghosttab__name">{s.name}</span>
        {s.approval ? <span className="ghosttab__flag ghosttab__flag--ask" aria-hidden="true" /> : s.unread ? <span className="ghosttab__flag" aria-hidden="true" /> : null}
      </button>
      {selected && closable && (
        <button type="button" className="ghosttab__close" data-confirm={confirming || undefined} onClick={onClose} aria-label={confirming ? `Close ${s.name} and delete its chat` : `Close ${s.name}`}>
          {confirming ? 'Close?' : <CloseIcon />}
        </button>
      )}
    </div>
  )
}
