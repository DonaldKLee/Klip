/**
 * The quick bar: ⌥Space from anywhere, type or say what you want, Return. The ghost's
 * answer streams in right here, approvals included, so short tasks never need the panel.
 *
 * The bar talks to the selected helper, the same one the panel shows, and stays with it
 * while it works. Picking another here selects it everywhere. A message sent while it works
 * waits as its next step. Drag the bar by any empty spot to move it.
 *
 * Remote control is that helper's own switch: on, it may use the mouse and keyboard.
 *
 * Modes, picked by the user here and enforced in main and the policy engine:
 * - About my screen (glance): the helper looks at the screen once and answers. It can't act.
 * - Study this (study): the helper watches the screen for 15, 30 or 60 seconds, still frames only, no sound, and teaches what it saw. It can't act.
 * - Team up (crew, Labs): the helper leads, and may hand parts of the task to other helpers.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { ActionFileView, ApprovalRequest, DetailsRequest, AppSnapshot, SessionView } from '@shared/ipc'
import { UI_NAMES } from '@shared/ui-names'
import { visibleTools, type ToolId } from '@shared/tools'
import { STUDY_LIMIT, STUDY_SECONDS, type StudySeconds } from '@shared/study'
import { extractRemoteOffer } from '@shared/remote-offer'
import { ApprovalPreview, previewKind } from '../shared/ApprovalPreview'
import { ActionRunForm, needsRunBox } from '../shared/ActionRunForm'
import { Ghost, STATUS_LABELS } from '../ghost/Ghost'
import { Markdown } from '../panel/Markdown'
import { describeAction, formatAccelerator } from '../shared/describe'
import { ActionsIcon, CloseIcon, ExpandIcon, MicIcon, PlusIcon, SendIcon, StopIcon } from '../shared/icons'
import { ToolIcon } from '../shared/ToolIcon'
import { RemoteNotice } from '../shared/RemoteNotice'
import { isReady } from '../shared/setup'
import { useAutoGrow } from '../shared/useAutoGrow'
import { AttachmentChips } from '../shared/AttachmentChips'
import { missingPermissions, remoteNeeds, remoteOn, toggleRemote } from '../shared/RemoteToggle'
import { useAttachments } from '../shared/useAttachments'
import { useDictation, withTranscript } from '../shared/useDictation'
import { useTint } from '../shared/useTint'
import { useCountdown, useSnapshot } from '../shared/useSnapshot'
import { WaitingBanner } from '../shared/WaitingBanner'
import { QuestionCard, answerPlaceholder } from '../shared/QuestionCard'
import { waitingElsewhere } from '@shared/waiting'
import { moodOf, moodText } from '../shared/useMood'
import { skillsFor, useSkillMenu } from '../shared/SkillMenu'
import { asksAboutScreen } from '@shared/screen-intent'

type Mode = 'task' | 'glance' | 'study' | 'crew' | 'breakdown'

export function QuickBar() {
  const snap = useSnapshot()
  const [draft, setDraft] = useState('')
  const [mode, setMode] = useState<Mode>('task')
  const [studySeconds, setStudySeconds] = useState<StudySeconds>(30)
  // The + menu of other ways to ask. Closing it puts focus back on the +.
  const [menuOpen, setMenuOpen] = useState(false)
  // An action picked from the + menu that asks something (or may send) first: the bar becomes its run box.
  const [action, setAction] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  // Run a saved action from the + menu or "/": one that asks nothing and can't send runs at once; the rest open their run box.
  const runActionRef = useRef(async (f: ActionFileView) => {
    setActionError(null)
    if (needsRunBox(f)) return setAction(f.id)
    const r = await window.kirogo.runActionFile(f.id, {})
    if (!r.ok) setActionError(r.error)
  })
  const plusRef = useRef<HTMLButtonElement>(null)
  const closeMenu = () => {
    setMenuOpen(false)
    plusRef.current?.focus()
  }
  useEffect(() => {
    if (menuOpen) requestAnimationFrame(() => document.querySelector<HTMLElement>('#qb-modes-menu [role="menuitemcheckbox"]')?.focus())
  }, [menuOpen])
  const [sent, setSent] = useState<{ id: string; at: number } | null>(null)
  const [sending, setSending] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  // Dictation appends to whatever was typed before the mic went on.
  const baseRef = useRef('')
  // Opened with the dictation shortcut: send as soon as the transcript is final.
  const autoSend = useRef(false)

  const sessions = snap?.sessions ?? []
  const target = sessions.find((s) => s.id === snap?.selectedId) ?? sessions[0] ?? null
  const watched = target && (sent?.id === target.id || target.taskRunning || target.approval || target.question) ? target : null
  const ready = snap ? isReady(snap) : false

  const att = useAttachments()
  const sendRef = useRef<(text: string) => Promise<void>>(async () => {})
  // Set when a shortcut opens the bar, cleared by the first message sent: that message starts a new chat.
  const [fresh, setFresh] = useState(false)
  // ↑ in an empty box brings back the last tasks sent to this agent, newest first, like a terminal.
  const recent = recentTasks(target?.messages ?? [])
  const [recallAt, setRecallAt] = useState(-1)
  const recall = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.metaKey || e.altKey || e.ctrlKey || e.shiftKey || e.nativeEvent.isComposing) return
    const showing = recallAt >= 0 && draft === recent[recallAt]
    if (e.key === 'ArrowUp' && (draft === '' || showing) && recallAt < recent.length - 1) {
      e.preventDefault()
      setRecallAt(recallAt + 1)
      setDraft(recent[recallAt + 1]!)
    } else if (e.key === 'ArrowDown' && showing) {
      e.preventDefault()
      setRecallAt(recallAt - 1)
      setDraft(recallAt - 1 >= 0 ? recent[recallAt - 1]! : '')
    }
  }
  sendRef.current = async (text: string) => {
    const t = text.trim()
    // Break this down needs no words: with none, it takes apart what is on the screen.
    if ((!t && att.files.length === 0 && mode !== 'breakdown') || !target || sending || !ready) return
    // Looking needs macOS first. The question stays in the box for when the user comes back.
    const needs = snap && (mode === 'glance' || mode === 'study' || mode === 'breakdown') ? missingPermissions(snap)[0] : undefined
    if (needs) {
      void window.kirogo.openPermissionSettings(needs)
      return
    }
    setSending(true)
    try {
      const at = Date.now() - 50
      const looking = mode === 'glance' || mode === 'study'
      let attachments: Awaited<ReturnType<typeof att.payload>> | undefined
      try {
        attachments = att.files.length && !looking ? await att.payload() : undefined
      } catch {
        att.setError('Couldn’t read one of the files. Remove it and try again.')
        return
      }
      // A new question about the screen ("how do I do this?", "what did I do wrong?") looks before it answers.
      // Only in task mode, with nothing attached, and only once macOS lets Klip see the screen.
      const first = fresh && !target.question
      const lookFirst = first && mode === 'task' && !attachments && snap !== null && missingPermissions(snap).length === 0 && asksAboutScreen(t)
      await window.kirogo.sendPrompt(target.id, t, { glance: mode === 'glance' || lookFirst, crew: mode === 'crew', breakdown: mode === 'breakdown', ...(mode === 'study' ? { study: studySeconds } : {}), ...(attachments ? { attachments } : {}), ...(first ? { fresh: true } : {}), ...(lookFirst ? { autoGlance: true } : {}) })
      setFresh(false)
      setSent({ id: target.id, at })
      setDraft('')
      att.clear()
    } catch {
      att.setError('Couldn’t send that. Try again.')
    } finally {
      setSending(false)
    }
  }
  // Paste a screenshot or drop a file to attach it. Look mode only looks at the screen.
  const addFiles = (files: FileList | File[]) => {
    if (mode === 'glance' || mode === 'study') att.setError('Look only looks at your screen. Switch it off to attach files.')
    else att.add(files)
  }

  const pick = (id: string) => {
    void window.kirogo.selectGhost(id)
    inputRef.current?.focus()
  }

  const dictation = useDictation((text) => {
    const full = withTranscript(baseRef.current, text)
    setDraft(full)
    if (autoSend.current) {
      autoSend.current = false
      void sendRef.current(full)
    }
  })

  const dictationRef = useRef(dictation)
  dictationRef.current = dictation
  const snapRef = useRef(snap)
  snapRef.current = snap

  /**
   * `send`: when the message ends, send it. `silence`: a 3 second pause ends it (the shortcut and voice-first);
   * a held button or key ends it when let go instead, and a plain click ends it when clicked again.
   */
  const startListening = useCallback((send: boolean, silence = send) => {
    autoSend.current = send
    baseRef.current = inputRef.current?.value ?? ''
    dictationRef.current.start({ silence })
  }, [])

  // Hold to record: press and hold the mic (or ⌘D), speak, let go to send. A short press stays a click.
  const HOLD_MS = 300
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const held = useRef(false)
  const suppressClick = useRef(false)
  const keyDownAt = useRef(0)
  const endHold = useCallback(() => {
    if (holdTimer.current) clearTimeout(holdTimer.current)
    holdTimer.current = null
    if (!held.current) return
    // Let go: stop listening, and the finished transcript is sent. Nothing said sends nothing.
    held.current = false
    autoSend.current = true
    dictationRef.current.stop()
  }, [])
  const beginHold = useCallback(() => {
    if (holdTimer.current || dictationRef.current.listening) return
    suppressClick.current = false
    holdTimer.current = setTimeout(() => {
      holdTimer.current = null
      held.current = true
      startListening(true, false)
    }, HOLD_MS)
  }, [startListening])

  // Each time the bar opens: fresh input, unless the last exchange is still going.
  useEffect(
    () =>
      window.kirogo.onQuickBarShown(({ listen, fresh: opened }) => {
        // Opened by a shortcut: the first message is a new question, in a new chat (quick-bar-fresh-chat).
        if (opened) setFresh(true)
        setSent((prev) => {
          const s = prev ? snapRef.current?.sessions.find((x) => x.id === prev.id) : null
          return s && (s.taskRunning || s.approval) ? prev : null
        })
        setMode('task')
        setRecallAt(-1)
        setAction(null)
        setActionError(null)
        dictationRef.current.clearError()
        requestAnimationFrame(() => inputRef.current?.focus())
        if (listen) startListening(true)
      }),
    [startListening],
  )

  // The window is exactly as tall as its content. The root element is replaced once the
  // first snapshot arrives, so observe again then.
  const loaded = snap !== null
  const inDetails = Boolean(snap?.proactive.details)
  useLayoutEffect(() => {
    const el = rootRef.current
    if (!el) return
    const ro = new ResizeObserver(() => window.kirogo.resizeQuickBar(el.offsetHeight))
    ro.observe(el)
    return () => ro.disconnect()
  }, [loaded, inDetails])


  const shown = dictation.listening ? withTranscript(baseRef.current, dictation.event.text) : draft
  // Grow the input line by line, up to six lines, then scroll inside it.
  useAutoGrow(inputRef, shown, 6)
  // "/" first lists the selected agent's skills (D39). Only a plain task calls one.
  const skillList = snap ? skillsFor(snap, target) : { on: false, skills: [] }
  // Saved actions come after the skills, so "/" reaches everything you've set up in one keystroke.
  const slashActions = (snap?.actions.files ?? []).filter((f) => f.status === 'ready').map((f) => ({ id: f.id, name: f.name, line: f.line }))
  const skillMenu = useSkillMenu({
    id: 'qb-skills',
    text: shown,
    setText: setDraft,
    inputRef,
    skills: skillList.skills,
    on: skillList.on,
    enabled: ready && mode === 'task' && !dictation.listening,
    actions: slashActions,
    onAction: (id) => {
      const f = snapRef.current?.actions.files.find((x) => x.id === id)
      if (f) void runActionRef.current(f)
    },
  })
  useTint(target?.look)
  const busy = Boolean(target?.taskRunning)
  // About my screen only looks, so switching remote control on leaves that mode.
  const remote = () => {
    if (!snap || !target) return
    if (mode === 'glance' || mode === 'study') {
      setMode('task')
      if (!remoteOn(snap, target)) toggleRemote(snap, target)
    } else toggleRemote(snap, target)
  }

  const onKeyDown = (e: KeyboardEvent) => {
    const meta = e.metaKey && !e.altKey && !e.ctrlKey
    if (e.key === 'Escape') {
      e.preventDefault()
      if (menuOpen) closeMenu()
      else if (dictation.listening) dictation.cancel()
      else window.kirogo.hideQuickBar()
    } else if (meta && /^[1-5]$/.test(e.key)) {
      e.preventDefault()
      const s = sessions[Number(e.key) - 1]
      if (s) pick(s.id)
    } else if (meta && e.key.toLowerCase() === 'g') {
      e.preventDefault()
      setMode((m) => (m === 'glance' ? 'task' : 'glance'))
    } else if (meta && e.key.toLowerCase() === 'b') {
      e.preventDefault()
      setMode((m) => (m === 'breakdown' ? 'task' : 'breakdown'))
    } else if (meta && e.key.toLowerCase() === 'r' && snap && target) {
      e.preventDefault()
      remote()
    } else if (meta && e.key.toLowerCase() === 'e' && snap?.labs.crew) {
      e.preventDefault()
      setMode((m) => (m === 'crew' ? 'task' : 'crew'))
    } else if (meta && e.key.toLowerCase() === 'd') {
      e.preventDefault()
      // Held ⌘D records until it is let go (see onKeyUp); a tap toggles as before.
      if (e.repeat) return
      keyDownAt.current = Date.now()
      if (dictation.listening) dictation.stop()
      else startListening(false)
    } else if (meta && e.key === '.' && watched?.taskRunning) {
      e.preventDefault()
      void window.kirogo.stop(watched.id)
    } else if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.target === inputRef.current) {
      e.preventDefault()
      if (dictation.listening) {
        autoSend.current = true
        dictation.stop()
      } else void sendRef.current(draft)
    }
  }

  if (!snap) return <div ref={rootRef} className="qb" aria-busy="true" />
  // A tip the user accepted is waiting for their direction: the bar becomes that box until it is answered.
  if (snap.proactive.details) return <DetailsBar key={snap.proactive.details.id} snap={snap} details={snap.proactive.details} />
  const picked = action ? snap.actions.files.find((f) => f.id === action && f.status === 'ready') : undefined
  if (picked) return <ActionBar key={picked.id} snap={snap} action={picked} onCancel={() => setAction(null)} />
  // Setup not finished: one line and one button. No picker, no hints but Esc.
  if (!ready && (!snap.setup.checking || !snap.setup.disclosureAccepted))
    return (
      <div ref={rootRef} className="qb qb--setup">
        <span className="qb__grip" aria-hidden="true" />
        <div className="qb__setup">
          <p className="qb__setup-text">Klip needs a few things set up first.</p>
          <button type="button" className="btn btn--primary btn--small" onClick={() => void window.kirogo.openPanel(target?.id ?? snap.sessions[0]?.id ?? '')}>
            Finish setup
          </button>
          <span className="qb__hint qb__setup-esc">
            <kbd>esc</kbd> close
          </span>
        </div>
      </div>
    )
  const moodNow = Date.now()
  const name = target?.name ?? 'your agent'
  const placeholder = !ready
    ? 'Finish setup in the Klip panel first'
    : dictation.listening
      ? 'Listening…'
      : target?.question
        ? answerPlaceholder(name)
        : busy && fresh
        ? `${name} is finishing a task. This starts a new chat after it`
        : busy
        ? `${name} is working. Add a next step`
        : mode === 'glance'
          ? `Ask ${name} about your screen`
          : mode === 'breakdown'
            ? `What should ${name} break down? Or just press Return for the whole screen`
          : mode === 'study'
            ? `What should ${name} learn from the next ${studySeconds} seconds?`
          : mode === 'crew'
            ? `Give ${name}’s team a task`
            : `Ask ${name}, or give it a task`
  const paused = snap.proactive.settings.pausedUntil
  const quiet = paused !== null && paused > moodNow
  const waiting = waitingElsewhere(sessions, watched?.id ?? null)
  const holder = snap.desktopHolderId ? sessions.find((s) => s.id === snap.desktopHolderId) : undefined
  // A question about "this" or "here" is probably about the screen: offer that mode.
  const suggestScreen = mode === 'task' && !busy && asksAboutScreen(shown)
  // The same tools, names and one-liners as the chat's + menu (shared/tools.ts), behind the +.
  const tools = visibleTools(snap.labs.crew)
  const KEYS: Partial<Record<ToolId, string>> = { remote: '⌘R', glance: '⌘G', breakdown: '⌘B', crew: '⌘E' }
  const remoteIsOn = target ? remoteOn(snap, target) : false
  const needsText = target ? remoteNeeds(snap, target) : null
  const isOn = (id: ToolId): boolean => (id === 'remote' ? remoteIsOn && mode !== 'glance' && mode !== 'study' : mode === id)
  const pickTool = (id: ToolId) => {
    if (id === 'remote') remote()
    else setMode((cur) => (cur === id ? 'task' : id))
  }
  // What is on shows as a chip beside the +; click one to turn it off.
  const chips = tools.filter((t) => isOn(t.id))
  // Approved actions, under the tools in the + menu. One that asks nothing and can't send runs at once.
  const actions = snap.actions.files.filter((f) => f.status === 'ready').slice(0, 6)
  const runAction = runActionRef.current

  return (
    <div
      ref={rootRef}
      className="qb"
      data-mode={mode}
      data-listening={dictation.listening || undefined}
      onKeyDown={onKeyDown}
      onKeyUp={(e) => {
        if ((e.key.toLowerCase() === 'd' || e.key === 'Meta') && keyDownAt.current && Date.now() - keyDownAt.current > 400 && dictationRef.current.listening) {
          keyDownAt.current = 0
          autoSend.current = true
          dictationRef.current.stop()
        }
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault()
      }}
      onDrop={(e) => {
        e.preventDefault()
        addFiles(e.dataTransfer.files)
      }}
    >
      <span className="qb__grip" aria-hidden="true" />
      <AttachmentChips files={att.files} onRemove={att.remove} disabled={sending} />
      <RemoteNotice snap={snap} inline />
      <div className="qb__main">
        {target && (
          <span className="qb__who" title={`${target.name}: ${STATUS_LABELS[target.ghost.status]}. ${moodText(snap, target, moodNow)}`}>
            <Ghost look={target.look} status={target.ghost.status} costume={target.costume} hair={target.hair} size={36} mood={moodOf(snap, target, moodNow)} />
          </span>
        )}
        <label htmlFor="qb-input" className="sr-only">
          Message for {name}
        </label>
        <textarea
          id="qb-input"
          ref={inputRef}
          className="qb__input"
          rows={1}
          maxLength={4000}
          autoFocus
          placeholder={placeholder}
          value={shown}
          readOnly={dictation.listening}
          disabled={!ready}
          {...skillMenu.inputProps}
          onChange={(e) => {
            setDraft(e.target.value)
            setRecallAt(-1)
          }}
          onKeyDown={(e) => {
            if (!skillMenu.onKeyDown(e)) recall(e)
          }}
          onPaste={(e) => {
            const files = Array.from(e.clipboardData.files)
            if (files.length === 0) return
            e.preventDefault()
            addFiles(files)
          }}
        />
          <button
          ref={plusRef}
          type="button"
          className="qb__plus"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-controls="qb-modes-menu"
          aria-label={chips.length ? 'Tools, some are on' : 'Tools'}
          title="Remote control and other ways to ask"
          data-needs={needsText && !remoteIsOn ? true : undefined}
          data-suggest={suggestScreen && chips.length === 0 ? true : undefined}
          onClick={() => setMenuOpen((o) => !o)}
        >
          <PlusIcon />
        </button>
        <button
          type="button"
          className="qb__mic"
          style={{ '--level': dictation.event.level } as React.CSSProperties}
          data-state={dictation.listening ? dictation.event.state : undefined}
          aria-pressed={dictation.listening}
          aria-label={dictation.listening ? 'Stop listening' : 'Dictate'}
          title={dictation.listening ? 'Stop listening (⌘D)' : 'Dictate (⌘D). Hold to talk, let go to send'}
          disabled={!ready}
          onPointerDown={beginHold}
          onPointerUp={() => {
            const wasHeld = held.current
            endHold()
            if (wasHeld) suppressClick.current = true
          }}
          onPointerLeave={endHold}
          onPointerCancel={endHold}
          onClick={() => {
            // The click that ends a hold is not a tap.
            if (suppressClick.current) {
              suppressClick.current = false
              return
            }
            if (dictation.listening) dictation.stop()
            else startListening(false)
          }}
        >
          <span className="qb__mic-ring" aria-hidden="true" />
          <MicIcon />
        </button>
        <button
          type="button"
          className="btn btn--primary btn--icon qb__send"
          aria-label={`Send to ${name}`}
          disabled={!ready || sending || (!shown.trim() && !dictation.listening && mode !== 'breakdown')}
          onClick={() => {
            if (dictation.listening) {
              autoSend.current = true
              dictation.stop()
            } else void sendRef.current(draft)
          }}
        >
          {sending ? <span className="spinner" aria-hidden="true" /> : <SendIcon />}
        </button>
      </div>
      {/* In the flow under the input: the window grows down from where it opened, so above would push the input away. */}
      {skillMenu.menu}


      {menuOpen && (
        <div
          id="qb-modes-menu"
          className="qb__menu"
          role="menu"
          aria-label="Ways to ask"
          onKeyDown={(e) => {
            const items = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="menuitemcheckbox"], [role="menuitem"]')]
            const i = items.indexOf(document.activeElement as HTMLElement)
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus()
            } else if (e.key === 'Escape') {
              e.preventDefault()
              e.stopPropagation()
              closeMenu()
            }
          }}
        >
          {tools.map((t) => (
            <button
              key={t.id}
              type="button"
              role="menuitemcheckbox"
              aria-checked={isOn(t.id)}
              className="qb__menu-item"
              data-look={t.id === 'glance' || t.id === 'study' ? true : undefined}
              data-needs={t.id === 'remote' && needsText ? true : undefined}
              onClick={() => {
                pickTool(t.id)
                closeMenu()
              }}
            >
              <span className="qb__menu-icon">
                <ToolIcon id={t.id} />
              </span>
              <span className="qb__menu-text">
                <span className="qb__menu-name">
                  {t.name}
                  {KEYS[t.id] && <kbd>{KEYS[t.id]}</kbd>}
                </span>
                <span className="qb__menu-help">{t.id === 'remote' && needsText ? needsText : t.help}</span>
              </span>
            </button>
          ))}
          {actions.length > 0 && (
            <div className="qb__menu-group" role="group" aria-label={UI_NAMES.routines}>
              <p className="qb__menu-label" aria-hidden="true">
                {UI_NAMES.routines}
              </p>
              {actions.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  role="menuitem"
                  className="qb__menu-item"
                  onClick={() => {
                    closeMenu()
                    void runAction(f)
                  }}
                >
                  <span className="qb__menu-icon">
                    <ActionsIcon />
                  </span>
                  <span className="qb__menu-text">
                    <span className="qb__menu-name">{f.name}</span>
                    <span className="qb__menu-help">{f.line}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {mode === 'study' && (
        <div className="qb__study" role="group" aria-label="How long to watch">
          <span className="qb__study-label">Watch for</span>
          {STUDY_SECONDS.map((s) => (
            <button key={s} type="button" className="qb__mode" aria-pressed={studySeconds === s} onClick={() => setStudySeconds(s)}>
              {s} s
            </button>
          ))}
          <span className="qb__study-limit">{STUDY_LIMIT}</span>
        </div>
      )}
      {target && target.queued.length > 0 && <Queued session={target} />}
      {(dictation.event.error || att.error || actionError) && (
        <p className="qb__error" role="alert">
          {att.error ?? actionError ?? dictation.event.error}
        </p>
      )}
      {waiting && <WaitingBanner waiting={waiting} onShow={pick} />}
      {watched && <Feed session={watched} since={sent?.id === watched.id ? sent.at : null} />}

      <div className="qb__foot">
        {/* With one agent there's nothing to pick: the avatar by the input already says who you're asking. */}
        <div className="qb__ghosts" role="radiogroup" aria-label="Agent" hidden={sessions.length < 2}>
          {sessions.map((s, i) => (
            <button
              key={s.id}
              type="button"
              role="radio"
              aria-checked={s.id === target?.id}
              className="qb__ghost"
              title={`${s.name} (⌘${i + 1})${s.taskRunning ? ', working' : ''}`}
              onClick={() => pick(s.id)}
            >
              <Ghost look={s.look} status={s.ghost.status} costume={null} size={26} badge={false} />
              <span className="qb__ghost-name">{s.name}</span>
              {(s.taskRunning || s.approval) && <span className="qb__ghost-dot" data-ask={s.approval ? true : undefined} aria-hidden="true" />}
            </button>
          ))}
        </div>
        <div className="qb__modes" role="group" aria-label="Tools that are on">
          {chips.map((t) => (
            <button key={t.id} type="button" className={`qb__mode qb__mode--chip${t.id === 'glance' || t.id === 'study' ? ' qb__mode--glance' : ''}`} aria-pressed="true" title={`${t.name} is on. Click to turn it off.`} onClick={() => pickTool(t.id)}>
              {/* A setting stays on until turned off, so the chip says so; × alone read as "dismiss this". */}
              <ToolIcon id={t.id} /> {t.kind === 'setting' ? `${t.name} on` : t.name}
              <CloseIcon />
            </button>
          ))}
        </div>
      <p className="qb__hint">
        <span>
          <kbd>↵</kbd> send
        </span>
        {recallAt >= 0 && recent.length > 0 && (
          <span>
            <kbd>↑</kbd> last
          </span>
        )}
        {snap.shortcuts.dictate && dictation.listening && (
          <span title="Speak, then press again to send">
            <kbd>{formatAccelerator(snap.shortcuts.dictate)}</kbd> speak
          </span>
        )}
        {/* While a ghost has the desktop, Esc is its kill switch everywhere, here included. */}
        <span>
          <kbd>esc</kbd> {holder ? `stop ${holder.name}` : 'close'}
        </span>
        {snap.proactive.settings.on && (
          <button type="button" className="qb__quiet" title={quiet ? 'Start nudges again' : 'No nudges for an hour'} onClick={() => void window.kirogo.setProactive({ pausedUntil: quiet ? null : Date.now() + 60 * 60_000 })}>
            {quiet ? 'Resume' : 'Quiet 1h'}
          </button>
        )}
      </p>
      {target && (
        <button type="button" className="qb__open" aria-label="Open chat" title="Open chat" onClick={() => void window.kirogo.openPanel(target.id)}>
          <ExpandIcon />
        </button>
      )}
      </div>
    </div>
  )
}

/** What you sent, then what the watched ghost is doing and saying (streaming as it types). */
function Feed({ session: s, since }: { session: SessionView; since: number | null }) {
  const listRef = useRef<HTMLDivElement>(null)
  // After sending from here, your own message stays visible above the reply. Reopening the
  // bar later shows only the last reply.
  const items = since === null ? s.messages.filter((m) => m.role === 'ghost').slice(-1) : s.messages.filter((m) => m.at >= since)
  const last = items.at(-1)
  const working = s.taskRunning && !(last?.role === 'ghost' && last.streaming)

  useLayoutEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [items.length, last?.text])

  return (
    <section className="qb__feed" aria-label={`${s.name}’s reply`} aria-live="polite">
      <div ref={listRef} className="qb__list">
        {items.map((m) =>
          m.role === 'user' ? (
            <p key={m.id} className="qb__sent">
              <span className="qb__sent-label">You</span>
              {m.text}
              {m.files && m.files.length > 0 && <span className="qb__sent-files">📎 {m.files.join(', ')}</span>}
            </p>
          ) : m.role === 'system' ? (
            <p key={m.id} className="qb__note">
              {m.text}
            </p>
          ) : (
            <div key={m.id} className="qb__reply message__prose" data-streaming={m.streaming || undefined}>
              <Markdown text={extractRemoteOffer(m.text).text} />
            </div>
          ),
        )}
      </div>
      {s.approval && <QuickApproval approval={s.approval} />}
      {s.question && !s.approval && <QuestionCard sessionId={s.id} question={s.question} name={s.name} compact />}
      <div className="qb__status">
        {working ? (
          <>
            <Ghost look={s.look} status={s.ghost.status} costume={null} size={20} badge={false} />
            <span className="qb__status-text">{s.ghost.message}</span>
            <button type="button" className="btn btn--danger btn--small" onClick={() => void window.kirogo.stop(s.id)} title="Stop (⌘.)">
              <StopIcon /> Stop
            </button>
          </>
        ) : (
          <span className="qb__status-text">{s.taskRunning ? s.ghost.message : `${s.name} · ${STATUS_LABELS[s.ghost.status]}`}</span>
        )}
      </div>
    </section>
  )
}

/** Next steps sent while the ghost works, in the order they'll run. */
function Queued({ session: s }: { session: SessionView }) {
  return (
    <div className="qb__queued" aria-label={`${s.name}’s next steps`}>
      <ol className="qb__queued-list">
        {s.queued.map((text, i) => (
          <li key={i} className="qb__queued-item">
            <span className="qb__queued-label">{i === 0 ? 'Next' : 'Then'}</span> {text}
          </li>
        ))}
      </ol>
      <button type="button" className="qb__queued-clear" onClick={() => void window.kirogo.clearQueued(s.id)}>
        Clear
      </button>
    </div>
  )
}

function QuickApproval({ approval }: { approval: ApprovalRequest }) {
  const seconds = useCountdown(approval.expiresAt)
  const [busy, setBusy] = useState(false)
  const [forTask, setForTask] = useState(false)
  useEffect(() => {
    setBusy(false)
    setForTask(false)
  }, [approval.id])
  const answer = (approved: boolean) => {
    setBusy(true)
    void window.kirogo.resolveApproval(approval.id, approved, approved && forTask && approval.allowLabel !== undefined ? true : undefined)
  }
  return (
    <div className="qb__approval" role="alertdialog" aria-labelledby="qb-approval-title" aria-describedby="qb-approval-reason">
      <div className="qb__approval-text">
        <p className="qb__approval-title" id="qb-approval-title">
          {describeAction(approval.action)}?
        </p>
        <p className="qb__approval-reason" id="qb-approval-reason">
          {approval.reason} Declines in {seconds} s.
        </p>
        {approval.preview !== undefined && <ApprovalPreview kind={previewKind(approval.action)} text={approval.preview} compact />}
        {approval.allowLabel && (
          <label className="approval__allow">
            <input type="checkbox" checked={forTask} disabled={busy} onChange={(e) => setForTask(e.target.checked)} />
            {approval.allowLabel}
          </label>
        )}
      </div>
      <button type="button" className="btn btn--secondary btn--small" disabled={busy} onClick={() => answer(false)}>
        Decline
      </button>
      <button type="button" className="btn btn--primary btn--small" disabled={busy} onClick={() => answer(true)}>
        {forTask && approval.allowLabel ? 'Approve, don’t ask again' : 'Approve'}
      </button>
    </div>
  )
}

/**
 * "Take over" asks for direction here, in the quick bar, because it is the one window that
 * takes the keyboard (a tap put it up, so nothing is stolen). Return with nothing typed
 * starts the task as it is; Esc, or a click elsewhere, counts as Not now.
 */
function DetailsBar({ snap, details }: { snap: AppSnapshot; details: DetailsRequest }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const helper = snap.sessions.find((s) => s.id === details.helperId)
  const name = helper?.name ?? 'your agent'
  useTint(helper?.look)
  useAutoGrow(inputRef, text, 4)
  useEffect(() => inputRef.current?.focus(), [])
  useLayoutEffect(() => {
    const el = rootRef.current
    if (!el) return
    const ro = new ResizeObserver(() => window.kirogo.resizeQuickBar(el.offsetHeight))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const go = async () => {
    if (busy) return
    setBusy(true)
    const r = await window.kirogo.submitNudgeDetails(details.id, text)
    if (r && !r.ok) {
      setError(r.error)
      setBusy(false)
    }
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      void window.kirogo.cancelNudgeDetails(details.id)
    } else if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      void go()
    }
  }

  return (
    <div ref={rootRef} className="qb qb--details" onKeyDown={onKeyDown}>
      <span className="qb__grip" aria-hidden="true" />
      <p className="qb__context" id="qb-details-context">
        {details.context}
      </p>
      <div className="qb__main">
        {helper && (
          <span className="qb__who" aria-hidden="true">
            <Ghost look={helper.look} status={helper.ghost.status} costume={helper.costume} hair={helper.hair} size={36} />
          </span>
        )}
        <label htmlFor="qb-details-input" className="sr-only">
          Anything {name} should know?
        </label>
        <textarea id="qb-details-input" ref={inputRef} className="qb__input" rows={1} maxLength={1000} autoFocus aria-describedby="qb-details-context" placeholder={details.placeholder} value={text} disabled={busy} onChange={(e) => setText(e.target.value)} />
        <button type="button" className="btn btn--primary btn--small qb__go" disabled={busy} onClick={() => void go()}>
          {busy ? <span className="spinner" aria-hidden="true" /> : 'Start'}
        </button>
      </div>
      {error && (
        <p className="qb__error" role="alert">
          {error}
        </p>
      )}
      <p className="qb__hint">
        <span>
          <kbd>Return</kbd> {text.trim() ? 'start with your note' : 'start as is'}
        </span>
        <span>
          <kbd>esc</kbd> not now
        </span>
      </p>
    </div>
  )
}

/** An action picked from the + menu: its run box, in the bar. Run opens its screen in the panel; Esc goes back. */
function ActionBar({ snap, action, onCancel }: { snap: AppSnapshot; action: ActionFileView; onCancel: () => void }) {
  const rootRef = useRef<HTMLDivElement>(null)
  const agent = snap.sessions.find((s) => s.id === snap.selectedId) ?? snap.sessions[0]
  useTint(agent?.look)
  useLayoutEffect(() => {
    const el = rootRef.current
    if (!el) return
    const ro = new ResizeObserver(() => window.kirogo.resizeQuickBar(el.offsetHeight))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return (
    <div ref={rootRef} className="qb qb--action">
      <span className="qb__grip" aria-hidden="true" />
      <p className="qb__context">
        <ActionsIcon /> {action.name}
      </p>
      <ActionRunForm snap={snap} action={action} onCancel={onCancel} compact />
    </div>
  )
}

/** The last three different tasks the user sent this agent, newest first. */
function recentTasks(messages: readonly { role: string; text: string }[]): string[] {
  const out: string[] = []
  for (let i = messages.length - 1; i >= 0 && out.length < 3; i--) {
    const m = messages[i]!
    const t = m.text.trim()
    if (m.role === 'user' && t && !out.includes(t)) out.push(t)
  }
  return out
}
