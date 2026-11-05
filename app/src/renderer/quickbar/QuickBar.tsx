/**
 * The quick bar: ⌥Space from anywhere, type or say what you want, Return. The ghost's
 * answer streams in right here, approvals included, so short tasks never need the panel.
 *
 * The bar talks to the selected helper, the same one the panel shows, and stays with it
 * while it works. Picking another here selects it everywhere.
 *
 * Remote control is that helper's own switch: on, it may use the mouse and keyboard.
 *
 * Modes, picked by the user here and enforced in main and the policy engine:
 * - About my screen (glance): the helper looks at the screen once and answers. It can't act.
 * - Team up (crew, Labs): the helper leads, and may hand parts of the task to other helpers.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { ApprovalRequest, SessionView } from '@shared/ipc'
import { Ghost, STATUS_LABELS } from '../ghost/Ghost'
import { Markdown } from '../panel/Markdown'
import { describeAction, formatAccelerator } from '../shared/describe'
import { CrewIcon, ExpandIcon, EyeIcon, MicIcon, SendIcon, StopIcon } from '../shared/icons'
import { isReady } from '../shared/setup'
import { useAutoGrow } from '../shared/useAutoGrow'
import { AttachmentChips } from '../shared/AttachmentChips'
import { RemoteToggle, missingPermissions, remoteOn, toggleRemote } from '../shared/RemoteToggle'
import { useAttachments } from '../shared/useAttachments'
import { useDictation, withTranscript } from '../shared/useDictation'
import { useTint } from '../shared/useTint'
import { useCountdown, useSnapshot } from '../shared/useSnapshot'
import { moodOf, moodText } from '../shared/useMood'

type Mode = 'task' | 'glance' | 'crew'

export function QuickBar() {
  const snap = useSnapshot()
  const [draft, setDraft] = useState('')
  const [mode, setMode] = useState<Mode>('task')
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
  const watched = target && (sent?.id === target.id || target.taskRunning || target.approval) ? target : null
  const ready = snap ? isReady(snap) : false

  const att = useAttachments()
  const sendRef = useRef<(text: string) => Promise<void>>(async () => {})
  sendRef.current = async (text: string) => {
    const t = text.trim()
    if ((!t && att.files.length === 0) || !target || target.taskRunning || sending || !ready) return
    // Looking needs macOS first. The question stays in the box for when the user comes back.
    const needs = snap && mode === 'glance' ? missingPermissions(snap)[0] : undefined
    if (needs) {
      void window.kirogo.openPermissionSettings(needs)
      return
    }
    setSending(true)
    try {
      const at = Date.now() - 50
      const attachments = att.files.length && mode !== 'glance' ? await att.payload() : undefined
      await window.kirogo.sendPrompt(target.id, t, { glance: mode === 'glance', crew: mode === 'crew', ...(attachments ? { attachments } : {}) })
      setSent({ id: target.id, at })
      setDraft('')
      att.clear()
    } catch {
      att.setError('Couldn’t read one of the files. Remove it and try again.')
    } finally {
      setSending(false)
    }
  }
  // Paste a screenshot or drop a file to attach it. Look mode only looks at the screen.
  const addFiles = (files: FileList | File[]) => {
    if (mode === 'glance') att.setError('Look only looks at your screen. Switch it off to attach files.')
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

  const startListening = useCallback((send: boolean) => {
    autoSend.current = send
    baseRef.current = inputRef.current?.value ?? ''
    dictationRef.current.start()
  }, [])

  // Each time the bar opens: fresh input, unless the last exchange is still going.
  useEffect(
    () =>
      window.kirogo.onQuickBarShown(({ listen }) => {
        setSent((prev) => {
          const s = prev ? snapRef.current?.sessions.find((x) => x.id === prev.id) : null
          return s && (s.taskRunning || s.approval) ? prev : null
        })
        setMode('task')
        dictationRef.current.clearError()
        requestAnimationFrame(() => inputRef.current?.focus())
        if (listen) startListening(true)
      }),
    [startListening],
  )

  // The window is exactly as tall as its content. The root element is replaced once the
  // first snapshot arrives, so observe again then.
  const loaded = snap !== null
  useLayoutEffect(() => {
    const el = rootRef.current
    if (!el) return
    const ro = new ResizeObserver(() => window.kirogo.resizeQuickBar(el.offsetHeight))
    ro.observe(el)
    return () => ro.disconnect()
  }, [loaded])


  const shown = dictation.listening ? withTranscript(baseRef.current, dictation.event.text) : draft
  // Grow the input line by line, up to six lines, then scroll inside it.
  useAutoGrow(inputRef, shown, 6)
  useTint(target?.look)
  const busy = Boolean(target?.taskRunning)
  // About my screen only looks, so switching remote control on leaves that mode.
  const remote = () => {
    if (!snap || !target) return
    if (mode === 'glance') {
      setMode('task')
      if (!remoteOn(snap, target)) toggleRemote(snap, target)
    } else toggleRemote(snap, target)
  }

  const onKeyDown = (e: KeyboardEvent) => {
    const meta = e.metaKey && !e.altKey && !e.ctrlKey
    if (e.key === 'Escape') {
      e.preventDefault()
      if (dictation.listening) dictation.cancel()
      else window.kirogo.hideQuickBar()
    } else if (meta && /^[1-5]$/.test(e.key)) {
      e.preventDefault()
      const s = sessions[Number(e.key) - 1]
      if (s) pick(s.id)
    } else if (meta && e.key.toLowerCase() === 'g') {
      e.preventDefault()
      setMode((m) => (m === 'glance' ? 'task' : 'glance'))
    } else if (meta && e.key.toLowerCase() === 'r' && snap && target) {
      e.preventDefault()
      remote()
    } else if (meta && e.key.toLowerCase() === 'e' && snap?.labs.crew) {
      e.preventDefault()
      setMode((m) => (m === 'crew' ? 'task' : 'crew'))
    } else if (meta && e.key.toLowerCase() === 'd') {
      e.preventDefault()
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
  const moodNow = Date.now()
  const name = target?.name ?? 'your agent'
  const placeholder = !ready
    ? 'Finish setup in the Klip panel first'
    : dictation.listening
      ? 'Listening…'
      : busy
        ? `${name} is working. It can take your next message when it’s done`
        : mode === 'glance'
          ? `Ask ${name} about your screen`
          : mode === 'crew'
            ? `Give ${name}’s team a task`
            : `Ask ${name}, or give it a task`
  const otherAsking = sessions.find((s) => s.approval && s.id !== watched?.id)
  // A question about "this" or "here" is probably about the screen: offer that mode.
  const suggestScreen = mode === 'task' && !busy && /\b(this|here|on (my |the )?screen|i'?m looking at)\b/i.test(shown)

  return (
    <div
      ref={rootRef}
      className="qb"
      data-mode={mode}
      data-listening={dictation.listening || undefined}
      onKeyDown={onKeyDown}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault()
      }}
      onDrop={(e) => {
        e.preventDefault()
        addFiles(e.dataTransfer.files)
      }}
    >
      <AttachmentChips files={att.files} onRemove={att.remove} disabled={sending} />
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
          onChange={(e) => setDraft(e.target.value)}
          onPaste={(e) => {
            const files = Array.from(e.clipboardData.files)
            if (files.length === 0) return
            e.preventDefault()
            addFiles(files)
          }}
        />
        <button
          type="button"
          className="qb__mic"
          style={{ '--level': dictation.event.level } as React.CSSProperties}
          data-state={dictation.listening ? dictation.event.state : undefined}
          aria-pressed={dictation.listening}
          aria-label={dictation.listening ? 'Stop listening' : 'Dictate'}
          title={dictation.listening ? 'Stop listening (⌘D)' : 'Dictate (⌘D)'}
          disabled={!ready}
          onClick={() => (dictation.listening ? dictation.stop() : startListening(false))}
        >
          <span className="qb__mic-ring" aria-hidden="true" />
          <MicIcon />
        </button>
        <button
          type="button"
          className="btn btn--primary btn--icon qb__send"
          aria-label={`Send to ${name}`}
          disabled={!ready || busy || sending || (!shown.trim() && !dictation.listening)}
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

      <div className="qb__tools">
        <div className="qb__ghosts" role="radiogroup" aria-label="Agent">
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
              <Ghost look={s.look} status={s.ghost.status} costume={null} size={22} badge={false} />
              <span className="qb__ghost-name">{s.name}</span>
              {(s.taskRunning || s.approval) && <span className="qb__ghost-dot" data-ask={s.approval ? true : undefined} aria-hidden="true" />}
            </button>
          ))}
        </div>
        <div className="qb__modes" role="group" aria-label="Mode">
          {target && <RemoteToggle snap={snap} session={target} className="qb__mode qb__mode--remote" off={mode === 'glance'} onToggle={remote} />}
          <button type="button" className="qb__mode qb__mode--glance" aria-pressed={mode === 'glance'} data-suggest={suggestScreen || undefined} title="Look at the screen and answer, never act (⌘G)" onClick={() => setMode((m) => (m === 'glance' ? 'task' : 'glance'))}>
            <EyeIcon /> About my screen
          </button>
          {snap?.labs.crew && (
            <button type="button" className="qb__mode" aria-pressed={mode === 'crew'} title="Team up: this agent leads and can hand parts to your other agents (⌘E)" onClick={() => setMode((m) => (m === 'crew' ? 'task' : 'crew'))}>
              <CrewIcon /> Team up
            </button>
          )}
        </div>
      </div>

      {(dictation.event.error || att.error) && (
        <p className="qb__error" role="alert">
          {att.error ?? dictation.event.error}
        </p>
      )}
      {otherAsking && (
        <button type="button" className="qb__nudge" onClick={() => pick(otherAsking.id)}>
          <span className="qb__ghost-dot" data-ask aria-hidden="true" />
          {otherAsking.name} needs your OK
        </button>
      )}
      {watched && <Feed session={watched} since={sent?.id === watched.id ? sent.at : null} />}

      <p className="qb__hint">
        <span>
          <kbd>Return</kbd> send
        </span>
        {snap.shortcuts.dictate && (
          <span>
            <kbd>{formatAccelerator(snap.shortcuts.dictate)}</kbd> talk, again to send
          </span>
        )}
        <span>
          <kbd>esc</kbd> close
        </span>
      </p>
    </div>
  )
}

/** What the watched ghost is doing and saying, since the prompt sent from here. */
function Feed({ session: s, since }: { session: SessionView; since: number | null }) {
  const listRef = useRef<HTMLDivElement>(null)
  const items = since === null ? s.messages.filter((m) => m.role === 'ghost').slice(-1) : s.messages.filter((m) => m.at >= since && m.role !== 'user')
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
          m.role === 'system' ? (
            <p key={m.id} className="qb__note">
              {m.text}
            </p>
          ) : (
            <div key={m.id} className="qb__reply message__prose" data-streaming={m.streaming || undefined}>
              <Markdown text={m.text} />
            </div>
          ),
        )}
      </div>
      {s.approval && <QuickApproval approval={s.approval} />}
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
        <button type="button" className="qb__open" onClick={() => void window.kirogo.openPanel(s.id)}>
          <ExpandIcon /> Open chat
        </button>
      </div>
    </section>
  )
}

function QuickApproval({ approval }: { approval: ApprovalRequest }) {
  const seconds = useCountdown(approval.expiresAt)
  const [busy, setBusy] = useState(false)
  useEffect(() => setBusy(false), [approval.id])
  const answer = (approved: boolean) => {
    setBusy(true)
    void window.kirogo.resolveApproval(approval.id, approved)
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
      </div>
      <button type="button" className="btn btn--secondary btn--small" disabled={busy} onClick={() => answer(false)}>
        Decline
      </button>
      <button type="button" className="btn btn--primary btn--small" disabled={busy} onClick={() => answer(true)}>
        Approve
      </button>
    </div>
  )
}
