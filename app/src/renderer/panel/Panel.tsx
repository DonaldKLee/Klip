import { useRef, useState, type KeyboardEvent } from 'react'
import { Ghost, STATUS_LABELS } from '../ghost/Ghost'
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

export function Panel() {
  const snap = useSnapshot()
  const [tab, setTab] = useState<TabId>('chat')
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({})

  const onTabKey = (e: KeyboardEvent) => {
    const i = TABS.findIndex((t) => t.id === tab)
    let next = i
    if (e.key === 'ArrowRight') next = (i + 1) % TABS.length
    else if (e.key === 'ArrowLeft') next = (i - 1 + TABS.length) % TABS.length
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = TABS.length - 1
    else return
    e.preventDefault()
    const id = TABS[next]!.id
    setTab(id)
    tabRefs.current[id]?.focus()
  }

  const backendName = snap?.setup.backends.find((b) => b.id === snap.setup.selected)?.name

  return (
    <div className="panel">
      <header className="panel__header">
        {snap ? (
          <Ghost status={snap.ghost.status} costume={snap.wardrobe.equipped} size={32} />
        ) : (
          <span className="skeleton skeleton--avatar" aria-hidden="true" />
        )}
        <div className="panel__heading">
          <h1 className="panel__title">KiroGo</h1>
          <p className="panel__status" data-status={snap?.ghost.status ?? 'offline'} aria-live="polite">
            {snap ? (snap.taskRunning ? snap.ghost.message : STATUS_LABELS[snap.ghost.status]) : 'Starting…'}
          </p>
        </div>
        {backendName && <span className="chip">{backendName}</span>}
      </header>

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
            {t.id === 'activity' && snap?.approval && <span className="tabs__dot tabs__dot--ask" aria-label="approval waiting" />}
          </button>
        ))}
      </nav>

      <main className="panel__body" role="tabpanel" id={`tabpanel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'chat' && <Chat snap={snap} onOpenSettings={() => setTab('settings')} />}
        {tab === 'activity' && <Activity snap={snap} />}
        {tab === 'wardrobe' && <Wardrobe snap={snap} />}
        {tab === 'settings' && <Settings snap={snap} />}
      </main>
    </div>
  )
}
