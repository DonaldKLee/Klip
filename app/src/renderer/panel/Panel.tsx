import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { WORKING } from '@shared/ghost-state'
import type { AppSnapshot, SessionView } from '@shared/ipc'
import { personalityLabel } from '@shared/traits'
import { Ghost, MascotContext, STATUS_LABELS } from '../ghost/Ghost'
import { formatAccelerator } from '../shared/describe'
import { BackIcon, ChevronIcon, CloseIcon, CrewIcon, CursorIcon, EyeIcon, EyeOffIcon, GearIcon, HangerIcon, ListIcon, PlusIcon } from '../shared/icons'
import { useSnapshot } from '../shared/useSnapshot'
import { useTint } from '../shared/useTint'
import { Activity } from './Activity'
import { Chat } from './Chat'
import { SideChats } from './ChatBar'
import { Profile } from './Profile'
import { Settings } from './Settings'
import { Wardrobe } from './Wardrobe'

/** Chat is home. The other views open from the header and come back with Back or Esc. */
const VIEWS = [
  { id: 'activity', label: 'Activity', Icon: ListIcon },
  { id: 'wardrobe', label: 'Wardrobe', Icon: HangerIcon },
  { id: 'settings', label: 'Settings', Icon: GearIcon },
] as const

type ViewId = 'chat' | 'ghost' | (typeof VIEWS)[number]['id']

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
  const [view, setView] = useState<ViewId>('chat')
  const backRef = useRef<HTMLButtonElement>(null)

  // Opened from a ghost, ⌥⌘G or the Dock: show the requested view with the cursor in the
  // message box, so the user can type straight away.
  useEffect(
    () =>
      window.kirogo.onPanelShown(({ view: v }) => {
        setView(v)
        if (v !== 'chat') return
        const focus = (tries: number) => {
          const input = document.getElementById('task-input') as HTMLTextAreaElement | null
          if (input && !input.disabled) {
            input.focus()
            input.setSelectionRange(input.value.length, input.value.length)
          } else if (tries > 0) setTimeout(() => focus(tries - 1), 40)
        }
        requestAnimationFrame(() => focus(5))
      }),
    [],
  )

  // Esc in the chat puts the panel away, like the quick bar. Open menus and dictation
  // take Esc first.
  useEffect(() => {
    if (view !== 'chat') return
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (document.querySelector('.mode__menu, .chatbar__menu, [role="alertdialog"]')) return
      void window.kirogo.hidePanel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [view])

  useEffect(() => {
    if (view !== 'chat') backRef.current?.focus()
    if (view === 'chat') return
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) setView('chat')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [view])

  const session = snap?.sessions.find((s) => s.id === snap.selectedId) ?? snap?.sessions[0] ?? null
  const anyApproval = snap?.sessions.some((s) => s.approval)
  const current = view === 'ghost' && session ? { label: session.name } : VIEWS.find((v) => v.id === view)
  const agentOf = (s: SessionView) => s.backend ?? snap?.setup.selected ?? null
  useTint(session?.look, session ? agentOf(session) : null)
  const agentName = (s: SessionView) => snap?.setup.backends.find((b) => b.id === agentOf(s))?.name ?? null

  return (
    <MascotContext.Provider value={snap?.setup.selected ?? null}>
      <div className="panel" data-view={view}>
        <header className="panel__header">
          {current ? (
            <button ref={backRef} type="button" className="panel__back" onClick={() => setView('chat')} aria-label={`Back to chat from ${current.label}`}>
              <BackIcon />
              <span className="panel__view-title">{current.label}</span>
            </button>
          ) : (
            <span className="panel__brand" aria-hidden="true">
              KiroGo
            </span>
          )}
          <span className="panel__spacer" />
          {snap && (
            <button
              type="button"
              className="panel__navbtn"
              aria-pressed={snap.allHidden}
              aria-label={snap.allHidden ? 'Show ghosts on the desktop' : 'Hide ghosts from the desktop'}
              title={`${snap.allHidden ? 'Show ghosts' : 'Hide ghosts'}${snap.shortcuts.hideAll ? ` (${formatAccelerator(snap.shortcuts.hideAll)})` : ''}. A ghost using your mouse or asking for approval always shows.`}
              onClick={() => void window.kirogo.setAllHidden(!snap.allHidden)}
            >
              {snap.allHidden ? <EyeOffIcon /> : <EyeIcon />}
            </button>
          )}
          <nav className="panel__nav" aria-label="KiroGo views">
            {VIEWS.map(({ id, label, Icon }) => {
              const dot = id === 'activity' && anyApproval
              return (
                <button
                  key={id}
                  type="button"
                  className="panel__navbtn"
                  aria-pressed={view === id}
                  aria-label={`${label}${id === 'activity' && anyApproval ? ', approval waiting' : ''}`}
                  title={label}
                  onClick={() => setView(view === id ? 'chat' : id)}
                >
                  <Icon />
                  {dot && <span className="panel__navdot" data-ask={id === 'activity' || undefined} aria-hidden="true" />}
                </button>
              )
            })}
          </nav>
        </header>

        <aside className="sidebar" aria-label="Ghosts and chats">
          {snap ? <GhostSwitcher snap={snap} /> : <div className="switcher" aria-busy="true"><span className="skeleton skeleton--ghosttab" /></div>}
          {session && <SideChats session={session} onOpen={() => setView('chat')} />}
        </aside>

        {session && view === 'chat' && (
          <button type="button" className="who" onClick={() => setView('ghost')} aria-label={`${session.name}: ${personalityLabel(session.personality)}, ${agentName(session) ?? 'no agent'}. Edit name, personality and agent`}>
            <span className="who__text">
              <span className="who__line">
                <span className="who__name">{session.name}</span>
                <span className="who__traits">{personalityLabel(session.personality)}</span>
              </span>
              <span className="who__status" data-status={session.ghost.status} aria-live="polite">
                <span className="who__dot" aria-hidden="true" />
                <span className="who__status-text">{session.taskRunning ? session.ghost.message : STATUS_LABELS[session.ghost.status]}</span>
                {session.crewRole && (
                  <span className="who__chip who__chip--crew" title={session.crewRole === 'helper' ? `Helping ${session.crewLead} with a crew task` : 'Leading a crew'}>
                    <CrewIcon /> {session.crewRole === 'helper' ? `For ${session.crewLead}` : 'Lead'}
                  </span>
                )}
                {session.hasDesktop && (
                  <span className="who__chip who__chip--desk" title="Using the desktop">
                    <CursorIcon /> Desktop
                  </span>
                )}
                {session.hidden && !snap?.allHidden && (
                  <span className="who__chip" title={`${session.name} is hidden from the desktop`}>
                    <EyeOffIcon /> Hidden
                  </span>
                )}
              </span>
            </span>
            {agentName(session) && <span className="who__agent">{agentName(session)}</span>}
            <ChevronIcon />
          </button>
        )}

        <main className="panel__body" aria-label={current?.label ?? 'Chat'}>
          {view === 'chat' && <Chat snap={snap} session={session} onOpenSettings={() => setView('settings')} />}
          {view === 'ghost' && <Profile snap={snap} session={session} />}
          {view === 'activity' && <Activity snap={snap} />}
          {view === 'wardrobe' && <Wardrobe snap={snap} session={session} />}
          {view === 'settings' && <Settings snap={snap} session={session} />}
        </main>
      </div>
    </MascotContext.Provider>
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
        <Ghost look={s.look} status={s.ghost.status} costume={s.costume} hair={s.hair} agent={s.backend} size={32} />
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
