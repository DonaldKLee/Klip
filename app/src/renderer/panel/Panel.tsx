import { useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent } from 'react'
import { WORKING } from '@shared/ghost-state'
import { closeConfirmText } from '@shared/chats'
import { draftKey } from '@shared/drafts'
import { moveItem } from '@shared/ghosts'
import type { AppSnapshot, HabitDraft, SessionView } from '@shared/ipc'
import { template } from '@shared/templates'
import { personalityLabel } from '@shared/traits'
import { Ghost, STATUS_LABELS } from '../ghost/Ghost'
import { formatAccelerator } from '../shared/describe'
import { KlipLogo } from '../shared/KlipLogo'
import { RemoteNotice } from '../shared/RemoteNotice'
import { ActionsIcon, BackIcon, ChatIcon, ClockIcon, InfoIcon, CloseIcon, CrewIcon, CursorIcon, EyeIcon, EyeOffIcon, GearIcon, HangerIcon, PlusIcon } from '../shared/icons'
import { useSnapshot } from '../shared/useSnapshot'
import { usePruneDrafts } from '../shared/useDraft'
import { moodOf, useNow, windowOf } from '../shared/useMood'
import { describeUse, leftOf, liveUse, lowBatteryText, whenFull, type Mood, type UsageWindow } from '@shared/usage'
import { useTint } from '../shared/useTint'
import { isReady } from '../shared/setup'
import { agentName, isOut, roomyAlternative } from '../shared/agent'
import { Chat } from './Chat'
import { History } from './History'
import { SideChats } from './ChatBar'
import { Profile } from './Profile'
import { NewHelper } from './NewHelper'
import { RoutineEditor } from './RoutineEditor'
import { ActionEditor } from './ActionEditor'
import { HabitsEditor } from './HabitsEditor'
import { Actions } from './Actions'
import type { StarterKind } from '@shared/action-file'
import { UI_NAMES } from '@shared/ui-names'
import { Settings, openScheduledTab, type SettingsPage } from './Settings'
import { Shortcuts } from './Shortcuts'
import { Wardrobe } from './Wardrobe'
import { Properties } from './Properties'

/** Chat is home. The other views open from the sidebar (or the header when narrow) and come back with Back or Esc. */
const VIEWS = [
  { id: 'actions', label: UI_NAMES.routines, Icon: ActionsIcon },
  { id: 'history', label: 'History', Icon: ClockIcon },
  { id: 'style', label: 'Style', Icon: HangerIcon },
  { id: 'settings', label: 'Settings', Icon: GearIcon },
] as const

/** Views without a nav button: a helper's profile, the template gallery, the shortcut sheet. */
const OTHER_TITLES = { new: 'New agent', shortcuts: 'Shortcuts', routine: UI_NAMES.editScheduled, action: UI_NAMES.editRoutine, habits: 'Edit habits.md' } as const

/** The views that are text editors: their own Back asks before throwing away unsaved text, and Esc stays in the text. */
const EDITORS: ReadonlySet<string> = new Set(['routine', 'action', 'habits'])

type ViewId = 'chat' | 'ghost' | keyof typeof OTHER_TITLES | (typeof VIEWS)[number]['id']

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

/** The panel has a sidebar from this width up (the one breakpoint in the stylesheets). */
function useWide(): boolean {
  const query = '(min-width: 680px)'
  const [wide, setWide] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const on = () => setWide(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return wide
}

export function Panel() {
  const snap = useSnapshot()
  // Saved drafts for chats that no longer exist are dropped.
  const liveDraftKeys = useMemo(() => (snap ? new Set(snap.sessions.flatMap((x) => x.chats.map((c) => draftKey(x.id, c.id)))) : null), [snap])
  usePruneDrafts(liveDraftKeys)
  const [view, setView] = useState<ViewId>('chat')
  // Style opens as the Properties inspector; "See all" flips to the full unlockable grid.
  const [styleGrid, setStyleGrid] = useState(false)
  // The practice finale shows only in the run that went through setup, and until the user picks.
  const [sawSetup, setSawSetup] = useState(false)
  const [finaleSeen, setFinaleSeen] = useState(false)
  useEffect(() => {
    if (snap && !snap.setup.checking && !isReady(snap)) setSawSetup(true)
  }, [snap])
  // The task History opens expanded, when it was reached from a receipt.
  const [historyTask, setHistoryTask] = useState<string | null>(null)
  useEffect(() => {
    if (view !== 'history') setHistoryTask(null)
  }, [view])
  const [settingsPage, setSettingsPage] = useState<SettingsPage | null>(null)
  // The routine being edited: a file's id, null for a new one. Only meaningful in the routine view.
  const [editing, setEditing] = useState<string | null>(null)
  // The action being edited (null: a new one, from `starter`). Only meaningful in the action view.
  // `draft`: Klip's draft from a habit offer's Make a Routine (D68), not saved until Save.
  const [editingAction, setEditingAction] = useState<{ id: string | null; starter: StarterKind | null; draft?: HabitDraft }>({ id: null, starter: null })
  const backRef = useRef<HTMLButtonElement>(null)
  // A profile or the shortcut sheet opened from Settings goes back there, not to the chat.
  const [backTo, setBackTo] = useState<'chat' | 'settings'>('chat')
  useEffect(() => {
    if (view !== 'ghost' && view !== 'shortcuts') setBackTo('chat')
    if (view !== 'style') setStyleGrid(false)
  }, [view])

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

  // Make a Routine on a habit offer: main shows the panel, then sends Klip's draft to open in the Routine editor.
  useEffect(
    () =>
      window.kirogo.onHabitDraft((draft) => {
        setEditingAction({ id: null, starter: null, draft })
        setView('action')
      }),
    [],
  )

  // Esc in the chat puts the panel away, like the quick bar. Open menus and dictation
  // take Esc first.
  useEffect(() => {
    if (view !== 'chat') return
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (document.querySelector('.chatbar__menu, .composer__menu, [role="alertdialog"]')) return
      void window.kirogo.hidePanel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [view])

  // ⌘1–⌘5 pick a helper, ⌘⇧N opens New helper, ⌘/ shows every shortcut.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (!e.metaKey || e.altKey || e.ctrlKey || e.defaultPrevented) return
      const n = Number(e.key)
      if (!e.shiftKey && n >= 1 && n <= 5 && snap) {
        const s = snap.sessions[n - 1]
        if (!s) return
        e.preventDefault()
        void window.kirogo.selectGhost(s.id)
        setView('chat')
      } else if (e.shiftKey && e.key.toLowerCase() === 'n') {
        e.preventDefault()
        setView('new')
      } else if (e.key === '/' || e.key === '?') {
        e.preventDefault()
        setView((v) => (v === 'shortcuts' ? 'chat' : 'shortcuts'))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [snap])

  // Every page opens at its top; the last page's scroll position means nothing here.
  // Back: out of one Settings section to the list of sections, otherwise to where this page was opened from.
  const goBack = () => {
    if (view === 'settings' && settingsPage) setSettingsPage(null)
    else setView(backTo)
  }
  const bodyRef = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 })
  }, [view, settingsPage])

  useEffect(() => {
    if (view !== 'chat') backRef.current?.focus()
    // The editors are text boxes: Esc there must not throw away what was typed.
    if (view === 'chat' || EDITORS.has(view)) return
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      goBack()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [view, settingsPage, backTo])

  const wide = useWide()
  const session = snap?.sessions.find((s) => s.id === snap.selectedId) ?? snap?.sessions[0] ?? null
  const current = view === 'ghost' && session ? { label: session.name } : view === 'new' || view === 'shortcuts' || EDITORS.has(view) ? { label: OTHER_TITLES[view as keyof typeof OTHER_TITLES] } : VIEWS.find((v) => v.id === view)
  const fresh = Boolean(snap?.wardrobe.fresh)
  const now = useNow()
  const mood = snap && session ? moodOf(snap, session, now) : null
  const agentNow = session ? (session.backend ?? snap?.setup.selected ?? null) : null
  const shown = snap && session ? windowOf(snap, session, now) : null
  const low = shown && agentNow ? lowBatteryText(shown, now, snap?.usageSpend?.[agentNow] ?? []) : null
  const others = shown && agentNow ? (snap?.usage?.[agentNow]?.windows ?? []).filter((w) => w.id !== shown.id) : []
  // Out of its limit: a task can't start, so the strip says so instead of "Ready", and offers an agent app with room.
  // Only once setup is done: during setup the steps are what matters.
  const out = snap && session && isReady(snap) ? isOut(snap, agentNow, now) : false
  // How much of the limit is left, whole percent; null when the agent app does not say.
  const leftPct = shown ? Math.max(0, Math.round(100 - liveUse(shown, now))) : null
  const outWhen = out && shown ? whenFull(shown, now) : null
  const outAgent = out && snap && session ? agentName(snap, session) : null
  const alternative = out && snap ? roomyAlternative(snap, agentNow, now) : null
  useTint(session?.look)

  return (
    <div className="panel" data-view={view}>
      <header className="panel__header">
        {EDITORS.has(view) || (wide && current && VIEWS.some((v) => v.id === view) && !(view === 'settings' && settingsPage)) ? (
          // The editors have their own Back, which asks before throwing away unsaved text. A second
          // one up here skipped that question.
          <span className="panel__view-title">{current?.label}</span>
        ) : current ? (
          <button ref={backRef} type="button" className="panel__back" onClick={goBack} aria-label={view === 'settings' && settingsPage ? 'Back to Settings' : `Back to ${backTo} from ${current.label}`}>
            <BackIcon />
            <span className="panel__view-title">{current.label}</span>
          </button>
        ) : (
          <span className="panel__brand" aria-hidden="true">
            <KlipLogo size={22} />
          </span>
        )}
        <span className="panel__spacer" />
        {snap && (
          <button
            type="button"
            className="panel__navbtn panel__hide"
            aria-pressed={snap.allHidden}
            aria-label={snap.allHidden ? 'Show agents on the desktop' : 'Hide agents from the desktop'}
            title={hideTitle(snap)}
            onClick={() => void window.kirogo.setAllHidden(!snap.allHidden)}
          >
            {snap.allHidden ? <EyeOffIcon /> : <EyeIcon />}
          </button>
        )}
        <nav className="panel__nav" aria-label="Klip views">
          {VIEWS.map(({ id, label, Icon }) => {
            const dot = id === 'style' && fresh
            return (
              <button
                key={id}
                type="button"
                className="panel__navbtn"
                aria-pressed={view === id}
                aria-label={`${label}${dot ? ', new style unlocked' : ''}`}
                title={label}
                onClick={() => {
                  setSettingsPage(null)
                  setView(view === id ? 'chat' : id)
                }}
              >
                <Icon />
                {dot && <span className="panel__navdot" aria-hidden="true" />}
              </button>
            )
          })}
        </nav>
      </header>

      <aside className="sidebar" aria-label="Agents and chats">
        <span className="sidebar__brand" aria-hidden="true">
          <KlipLogo size={26} />
        </span>
        <p className="sidebar__title" aria-hidden="true">
          Agents
        </p>
        {snap ? <GhostSwitcher snap={snap} now={now} adding={view === 'new'} onNew={() => setView(view === 'new' ? 'chat' : 'new')} onPick={() => setView('chat')} /> : <div className="switcher" aria-busy="true"><span className="skeleton skeleton--ghosttab" /></div>}
        {session && view === 'chat' && <SideChats session={session} onOpen={() => setView('chat')} />}
        {snap && (
          <nav className="sidenav" aria-label="Klip views">
            <button type="button" className="sidenav__item" aria-current={view === 'chat' ? 'page' : undefined} onClick={() => { setSettingsPage(null); setView('chat') }}>
              <ChatIcon />
              <span className="sidenav__label">Chat</span>
            </button>
            {VIEWS.map(({ id, label, Icon }) => (
              <button key={id} type="button" className="sidenav__item" aria-current={view === id ? 'page' : undefined} onClick={() => {
                setSettingsPage(null)
                setView(view === id && !settingsPage ? 'chat' : id)
              }}>
                <Icon />
                <span className="sidenav__label">{label}</span>
                {id === 'style' && fresh && <span className="sidenav__dot" role="img" aria-label="New style unlocked" />}
              </button>
            ))}
          </nav>
        )}
      </aside>

      {session && view === 'chat' && (!snap || isReady(snap) || session.taskRunning) && (
        <div className="whobox">
        <button type="button" className="who" onClick={() => setView('ghost')} aria-label={`${session.name}: ${whoLine(session, snap ? agentName(snap, session) : null)}.${shown ? ` ${describeUse(shown, now)}` : ''} Edit ${session.name}`}>
          <Ghost look={session.look} status="idle" costume={session.costume} hair={session.hair} size={28} badge={false} />
          <span className="who__text">
            <span className="who__line">
              <span className="who__name" title={whoLine(session, snap ? agentName(snap, session) : null) || undefined}>{session.name}</span>
            </span>
            <span className="who__status" data-status={out && session.ghost.status === 'idle' ? 'out' : leftPct !== null && leftPct < 10 && !session.taskRunning && session.ghost.status === 'idle' ? 'low' : session.ghost.status} aria-live="polite">
              <span className="who__dot" aria-hidden="true" />
              {/* Plain facts only. The mood (bored, napping) lives on the mascot's face, not in words that read like an error. */}
              <span className="who__status-text">{session.taskRunning ? session.ghost.message : out && session.ghost.status === 'idle' ? `Out of ${outAgent ?? 'agent'} limit` : leftPct !== null && leftPct < 10 && session.ghost.status === 'idle' ? 'Running low' : STATUS_LABELS[session.ghost.status]}</span>
              {shown && !out && (
                <span className="who__chip who__chip--energy" data-mood={mood ?? undefined}>
                  <span className="energy" style={{ '--left': `${Math.max(0, 100 - liveUse(shown, now))}%` } as React.CSSProperties} aria-hidden="true" />
                  <span aria-hidden="true">{Math.max(0, Math.round(100 - liveUse(shown, now)))}%</span>
                  <UsageTip shown={shown} others={others} now={now} low={low} />
                </span>
              )}
              {session.crewRole && (
                <span className="who__chip who__chip--crew" title={session.crewRole === 'helper' ? `Helping ${session.crewLead} with a crew task` : 'Leading a crew'}>
                  <CrewIcon /> {session.crewRole === 'helper' ? `For ${session.crewLead}` : 'Leading'}
                </span>
              )}
              {session.hasDesktop && (
                <span className="who__chip who__chip--desk" title="Using your Mac">
                  <CursorIcon /> Using your Mac
                </span>
              )}
            </span>
          </span>
          <span className="who__info" aria-hidden="true" title={`${session.name}’s profile`}>
            <InfoIcon />
          </span>
        </button>
        {out && !session.taskRunning && (
          <div className="outnote" role="status">
            <p className="outnote__text">
              <strong>{session.name} can’t start a task{outWhen ? ` until ${outWhen.replace(/^on /, '')}` : ''}.</strong> {outAgent ?? 'Its agent app'} has used all of its {shown ? shown.label.charAt(0).toLowerCase() + shown.label.slice(1) : 'limit'}.
            </p>
            {alternative && (
              <button type="button" className="btn btn--primary btn--small" title={`Switches ${session.name} to ${alternative.name}. This starts a fresh conversation.`} onClick={() => void window.kirogo.setGhostBackend(session.id, alternative.id)}>
                Use {alternative.name} instead
              </button>
            )}
          </div>
        )}
        </div>
      )}

      <main ref={bodyRef} className="panel__body" aria-label={current?.label ?? 'Chat'}>
        {view === 'chat' && <Chat snap={snap} session={session} seen={{ sawSetup, finaleSeen }} onFinaleDone={() => setFinaleSeen(true)} onOpenHistory={(taskId) => { setHistoryTask(taskId); setView('history') }} />}
        {view === 'history' && <History snap={snap} focusTask={historyTask} onGoChat={() => setView('chat')} />}
        {view === 'ghost' && <Profile snap={snap} session={session} onOpenLocal={() => { setSettingsPage('local'); setView('settings') }} />}
        {view === 'style' && (styleGrid ? <Wardrobe snap={snap} session={session} /> : <Properties snap={snap} session={session} onSeeAll={() => setStyleGrid(true)} />)}
        {view === 'new' && <NewHelper snap={snap} onCreated={() => setView('chat')} />}
        {view === 'shortcuts' && <Shortcuts snap={snap} />}
        {view === 'settings' && (
          <Settings
            snap={snap}
            session={session}
            page={settingsPage}
            onPage={setSettingsPage}
            onEditRoutine={(id) => {
              setEditing(id)
              setSettingsPage('proactive')
              setView('routine')
            }}
            onEditHabits={() => {
              setSettingsPage('proactive')
              setView('habits')
            }}
            onOpenProfile={() => {
              setView('ghost')
              setBackTo('settings')
            }}
            onOpenShortcuts={() => {
              setView('shortcuts')
              setBackTo('settings')
            }}
          />
        )}
        {view === 'actions' && (
          <Actions
            snap={snap}
            onEdit={(id, starter) => {
              setEditingAction({ id, starter: starter ?? null, draft: undefined })
              setView('action')
            }}
            onStarted={() => setView('chat')}
            onReviewScheduled={(id) => {
              openScheduledTab()
              setEditing(id)
              setSettingsPage('proactive')
              setView('routine')
            }}
          />
        )}
        {view === 'action' && snap && (
          <ActionEditor
            key={editingAction.id ?? (editingAction.draft ? `habit:${editingAction.draft.offerId}` : `new:${editingAction.starter ?? 'blank'}`)}
            snap={snap}
            id={editingAction.id}
            starter={editingAction.starter}
            draft={editingAction.draft ?? null}
            onClose={() => setView('actions')}
            onStarted={() => setView('chat')}
          />
        )}
        {view === 'habits' && <HabitsEditor onClose={() => setView('settings')} />}
        {view === 'routine' && snap && <RoutineEditor key={editing ?? 'new'} snap={snap} id={editing} onClose={() => setView('settings')} />}
      </main>
      <RemoteNotice snap={snap} />
    </div>
  )
}

function hideTitle(snap: AppSnapshot): string {
  const keys = snap.shortcuts.hideAll ? ` (${formatAccelerator(snap.shortcuts.hideAll)})` : ''
  return `${snap.allHidden ? 'Show agents' : 'Hide agents'}${keys}. An agent using your Mac or asking you something always shows.`
}

/** The battery's hover card: which limit, when it's full again, and the other limits. */
function UsageTip({ shown, others, now, low }: { shown: UsageWindow; others: UsageWindow[]; now: number; low: string | null }) {
  const when = whenFull(shown, now)
  return (
    <span className="usagetip" role="tooltip">
      <span className="usagetip__main">{leftOf(shown, now).replace(/^./, (c) => c.toUpperCase())}</span>
      {low && <span className="usagetip__when">{low}</span>}
      {when && liveUse(shown, now) > 0 && <span className="usagetip__when">Back to 100% {when}</span>}
      {others.map((o) => {
        const w = whenFull(o, now)
        return (
          <span key={o.id} className="usagetip__more">
            {o.label}: {Math.max(0, Math.round(100 - liveUse(o, now)))}% left{w && liveUse(o, now) > 0 ? `, full ${w}` : ''}
          </span>
        )
      })}
    </span>
  )
}

/** Under the name: the template it came from, else its personality. */
/** "Job Hunter · Careful · on Claude Code": every helper is Klip, so the line names the agent. */
function whoLine(s: SessionView, agent: string | null): string {
  const t = template(s.template)
  const p = personalityLabel(s.personality)
  // No personality set: say nothing rather than a label that means nothing.
  const parts = [t && t.id !== 'blank' ? t.name : null, p === 'General' ? null : p, agent ? `on ${agent}` : null]
  return parts.filter(Boolean).join(' · ')
}

/**
 * One tab per helper, plus New helper. Arrow keys move between helpers. Drag a tab, or press
 * ⌥↑ and ⌥↓, to reorder: the first helper is the main one, the one on the desktop.
 */
function GhostSwitcher({ snap, now, adding, onNew, onPick }: { snap: AppSnapshot; now: number; adding: boolean; onNew: () => void; onPick: () => void }) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({})
  const [confirmClose, setConfirmClose] = useState<string | null>(null)
  const [dragging, setDragging] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const ids = snap.sessions.map((s) => s.id)
  const current = snap.selectedId ?? ids[0] ?? ''
  const onKey = useRovingKeys(ids, current, (id) => {
    void window.kirogo.selectGhost(id)
    refs.current[id]?.focus()
  })
  const full = snap.sessions.length >= snap.maxGhosts
  // Klip, the first agent, stays first (D78): it can't be moved, and nothing goes in front of it.
  const pinned = snap.sessions[0]?.primary ? 1 : 0
  const movable = (id: string) => ids.indexOf(id) >= pinned
  const move = (id: string, to: number) => {
    if (!movable(id) || to < pinned || to >= ids.length) return
    void window.kirogo.reorderGhosts(moveItem(ids, id, to))
  }
  const onListKey = (e: KeyboardEvent) => {
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault()
      move(current, ids.indexOf(current) + (e.key === 'ArrowUp' ? -1 : 1))
    } else onKey(e)
  }
  const endDrag = () => {
    setDragging(null)
    setOver(null)
  }

  // The confirm stays until answered. Picking another agent cancels it.
  useEffect(() => {
    setConfirmClose((id) => (id && id === snap.selectedId ? id : null))
  }, [snap.selectedId])
  const closing = snap.sessions.find((x) => x.id === confirmClose) ?? null
  const cancelBtn = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (closing) cancelBtn.current?.focus()
  }, [closing?.id])

  return (
    <div className="switcher">
      <div className="switcher__list" role="tablist" aria-label="Agents" onKeyDown={onListKey}>
        {snap.sessions.map((s) => (
          <GhostTab
            key={s.id}
            session={s}
            selected={s.id === current}
            index={snap.sessions.indexOf(s)}
            agent={agentName(snap, s)}
            dragging={dragging === s.id}
            dropAt={over === s.id && dragging ? (ids.indexOf(dragging) > ids.indexOf(s.id) ? 'before' : 'after') : null}
            movable={movable(s.id)}
            onDragStart={(e) => {
              if (!movable(s.id)) return e.preventDefault()
              e.dataTransfer.effectAllowed = 'move'
              e.dataTransfer.setData('text/plain', s.name)
              setDragging(s.id)
            }}
            onDragOver={(e) => {
              if (!dragging || dragging === s.id || !movable(s.id)) return
              e.preventDefault()
              setOver(s.id)
            }}
            onDrop={(e) => {
              e.preventDefault()
              if (dragging) move(dragging, ids.indexOf(s.id))
              endDrag()
            }}
            onDragEnd={endDrag}
            mood={moodOf(snap, s, now)}
            onPick={onPick}
            closable={snap.sessions.length > 1 && !s.primary}
            confirming={confirmClose === s.id}
            refCb={(el) => {
              refs.current[s.id] = el
            }}
            onClose={() => setConfirmClose(s.id)}
          />
        ))}
      </div>
      {closing && (
        <div
          className="switcher__confirm"
          role="alertdialog"
          aria-labelledby="close-q"
          onKeyDown={(e) => {
            if (e.key !== 'Escape') return
            e.preventDefault()
            e.stopPropagation()
            setConfirmClose(null)
            refs.current[closing.id]?.focus()
          }}
        >
          <p id="close-q" className="switcher__confirm-text">{closeConfirmText(closing.chats)}</p>
          <div className="switcher__confirm-actions">
            <button ref={cancelBtn} type="button" className="btn btn--secondary btn--small" onClick={() => { setConfirmClose(null); refs.current[closing.id]?.focus() }}>
              Cancel
            </button>
            <button type="button" className="btn btn--danger btn--small" onClick={() => { setConfirmClose(null); void window.kirogo.closeGhost(closing.id) }}>
              Close agent
            </button>
          </div>
        </div>
      )}
      <button
        type="button"
        className="switcher__add"
        onClick={onNew}
        data-full={full || undefined}
        aria-pressed={adding}
        aria-label={full ? 'New agent. Five agents is the limit; close one first' : 'New agent'}
        title={full ? 'Five agents is the limit. Open to close one.' : 'New agent (⌘⇧N)'}
      >
        <PlusIcon />
        <span className="switcher__add-label">New agent</span>
      </button>
    </div>
  )
}

function GhostTab({ session: s, selected, index, agent, mood, closable, confirming, dragging, dropAt, movable, onDragStart, onDragOver, onDrop, onDragEnd, refCb, onClose, onPick }: { session: SessionView; selected: boolean; index: number; agent: string | null; mood: Mood; closable: boolean; confirming: boolean; dragging: boolean; dropAt: 'before' | 'after' | null; movable: boolean; onDragStart: (e: DragEvent) => void; onDragOver: (e: DragEvent) => void; onDrop: (e: DragEvent) => void; onDragEnd: () => void; refCb: (el: HTMLButtonElement | null) => void; onClose: () => void; onPick: () => void }) {
  const working = WORKING.has(s.ghost.status)
  const state = s.approval ? 'Needs you' : working ? STATUS_LABELS[s.ghost.status] : s.unread ? 'New reply' : null
  return (
    <div className="ghosttab" data-selected={selected || undefined} data-look={s.look} data-dragging={dragging || undefined} data-drop={dropAt ?? undefined} draggable={movable} onDragStart={onDragStart} onDragOver={onDragOver} onDrop={onDrop} onDragEnd={onDragEnd}>
      <button
        ref={refCb}
        type="button"
        role="tab"
        aria-selected={selected}
        tabIndex={selected ? 0 : -1}
        className="ghosttab__main"
        onClick={() => {
          void window.kirogo.selectGhost(s.id)
          onPick()
        }}
        aria-label={`${s.name}${agent ? `, on ${agent}` : ''}${state ? `, ${state}` : ''}`}
        title={`${s.name}${agent ? ` on ${agent}` : ''} (⌘${index + 1})${index === 0 ? '. Your main agent' : ''}${movable ? '. Drag to reorder.' : ''}`}
      >
        <Ghost look={s.look} status={s.ghost.status} costume={s.costume} hair={s.hair} size={32} mood={mood} />
        <span className="ghosttab__text">
          <span className="ghosttab__name">{s.name}</span>
          {s.role.trim() && <span className="ghosttab__role">{s.role.trim()}</span>}
        </span>
        {s.approval ? <span className="ghosttab__flag ghosttab__flag--ask" aria-hidden="true" /> : s.unread ? <span className="ghosttab__flag" aria-hidden="true" /> : null}
      </button>
      <button
        type="button"
        className="ghosttab__eye"
        data-closable={(selected && closable) || undefined}
        aria-pressed={!s.hidden}
        aria-label={s.hidden ? `Show ${s.name} on the desktop` : `Hide ${s.name} from the desktop`}
        title={s.hidden ? 'Show on the desktop' : 'Hide from the desktop'}
        onClick={() => void window.kirogo.setGhostHidden(s.id, !s.hidden)}
      >
        {s.hidden ? <EyeOffIcon /> : <EyeIcon />}
      </button>
      {selected && closable && (
        <button type="button" className="ghosttab__close" data-confirm={confirming || undefined} onClick={onClose} aria-label={`Close ${s.name}`} aria-haspopup="dialog">
          <CloseIcon />
        </button>
      )}
    </div>
  )
}
