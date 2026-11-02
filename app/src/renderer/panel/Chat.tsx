import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import type { AppSnapshot, ApprovalRequest, SessionView } from '@shared/ipc'
import { template } from '@shared/templates'
import { Ghost } from '../ghost/Ghost'
import { describeAction, formatAccelerator } from '../shared/describe'
import { BoltIcon, CrewIcon, MicIcon, SendIcon, StopIcon } from '../shared/icons'
import { useAutoGrow } from '../shared/useAutoGrow'
import { useDictation, withTranscript } from '../shared/useDictation'
import { useCountdown } from '../shared/useSnapshot'
import { moodOf, useNow } from '../shared/useMood'
import { isReady } from '../shared/setup'
import { ChatBar } from './ChatBar'
import { Markdown } from './Markdown'
import { RecipeCard } from './RecipeCard'
import { SetupSteps } from './SetupSteps'

/** Examples for a helper without a template (or a Blank one). */
const EXAMPLES = template('errands')!.starters

export function Chat({ snap, session, onOpenSettings }: { snap: AppSnapshot | null; session: SessionView | null; onOpenSettings: () => void }) {
  if (!snap || !session) return <ChatSkeleton />
  if (!isReady(snap) && !session.taskRunning) return <SetupSteps snap={snap} onOpenSettings={onOpenSettings} />
  // Remount per ghost and per chat, so each keeps its own draft and scroll position.
  return <ChatReady key={`${session.id}:${session.chatId}`} snap={snap} session={session} />
}

const drafts = new Map<string, string>()

function ChatReady({ snap, session }: { snap: AppSnapshot; session: SessionView }) {
  const draftKey = `${session.id}:${session.chatId}`
  const [draft, setDraftState] = useState(() => drafts.get(draftKey) ?? '')
  const setDraft = (v: string) => {
    drafts.set(draftKey, v)
    setDraftState(v)
  }
  const [sending, setSending] = useState(false)
  const [stopping, setStopping] = useState(false)
  const [crew, setCrew] = useState(false)
  // Dictation appends to whatever was typed before the mic went on.
  const baseRef = useRef('')
  const dictation = useDictation((text) => {
    setDraft(withTranscript(baseRef.current, text))
    inputRef.current?.focus()
  })
  const shown = dictation.listening ? withTranscript(baseRef.current, dictation.event.text) : draft
  const toggleMic = () => {
    if (dictation.listening) return dictation.stop()
    baseRef.current = draft
    dictation.start()
  }
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const running = session.taskRunning
  const last = session.messages.at(-1)
  const busyDesktop = snap.desktopHolderId && snap.desktopHolderId !== session.id ? snap.sessions.find((s) => s.id === snap.desktopHolderId) : null

  // Stick to the bottom as messages arrive.
  useLayoutEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [session.messages.length, last?.text, running])

  useEffect(() => {
    if (!running) setStopping(false)
  }, [running])

  // Grow the composer line by line, up to eight lines, then scroll inside it.
  const tall = useAutoGrow(inputRef, shown, 8)

  const send = async (text: string) => {
    const t = text.trim()
    if (!t || running || sending) return
    setSending(true)
    try {
      await window.kirogo.sendPrompt(session.id, t, { crew: crew && snap.labs.crew })
      setDraft('')
    } finally {
      setSending(false)
    }
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    void send(draft)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      void send(draft)
    } else if (e.key === 'd' && e.metaKey) {
      e.preventDefault()
      toggleMic()
    } else if (e.key === 'Escape' && dictation.listening) {
      e.preventDefault()
      dictation.cancel()
    }
  }

  const stop = () => {
    setStopping(true)
    void window.kirogo.stop(session.id)
  }

  const showWorking = running && !(last?.role === 'ghost' && last.streaming)
  const now = useNow()
  const tpl = template(session.template)
  const starters = tpl && tpl.starters.length > 0 ? tpl.starters : EXAMPLES

  return (
    <div className="chat">
      <ChatBar session={session} />
      <div ref={listRef} className="chat__list" aria-live="polite" aria-relevant="additions">
        {session.messages.length === 0 ? (
          <div className="empty">
            <Ghost look={session.look} status={session.ghost.status} costume={session.costume} hair={session.hair} agent={session.backend} size={88} float mood={moodOf(snap, session, now)} />
            <h2 className="empty__title">What should {session.name} do?</h2>
            <p className="empty__text">
              {tpl?.asksFor ? `${session.name} works best when it knows ${tpl.asksFor}. Say so in your first message. ` : 'Ask a question, or give it a task in your apps. '}
              {session.lookOnly ? `${session.name} only looks at the screen.` : 'Press Esc or move the mouse to take over at any time.'}
            </p>
            <ul className="examples" aria-label="Example tasks">
              {starters.map((ex) => (
                <li key={ex}>
                  <button type="button" className="examples__item" onClick={() => setDraft(ex)}>
                    {ex}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          session.messages.map((m, i) => {
            const prev = session.messages[i - 1]
            const firstOfRun = m.role === 'ghost' && prev?.role !== 'ghost'
            return (
              <div key={m.id} className="message" data-role={m.role} data-run-start={firstOfRun || undefined}>
                {m.role === 'system' ? (
                  <p className="message__notice">{m.text}</p>
                ) : m.role === 'user' ? (
                  <p className="message__bubble">{m.text}</p>
                ) : (
                  <>
                    {firstOfRun && (
                      <p className="message__who">
                        <Ghost look={session.look} status="idle" costume={null} agent={session.backend} size={20} badge={false} />
                        {session.name}
                      </p>
                    )}
                    <div className="message__prose" data-streaming={m.streaming || undefined}>
                      <Markdown text={m.text} />
                    </div>
                  </>
                )}
              </div>
            )
          })
        )}
        {showWorking && (
          <div className="working" role="status">
            <Ghost look={session.look} status={session.ghost.status} costume={null} agent={session.backend} size={24} badge={false} />
            <span>{session.ghost.message}</span>
          </div>
        )}
      </div>

      {session.approval && <ApprovalCard approval={session.approval} session={session} />}
      {snap.proactive.cards
        .filter((c) => c.helperId === session.id)
        .map((c) => (
          <RecipeCard key={c.id} card={c} session={session} />
        ))}
      {(snap.proactive.offRecord[session.id]?.length ?? 0) > 0 && (
        <details className="offrecord">
          <summary>Incognito · forgotten when you close the lid</summary>
          <ul className="offrecord__list">
            {snap.proactive.offRecord[session.id]!.map((m) => (
              <li key={m.id} className="offrecord__msg" data-role={m.role}>
                {m.role === 'ghost' ? <Markdown text={m.text} /> : m.text}
              </li>
            ))}
          </ul>
        </details>
      )}
      {busyDesktop && !running && <p className="chat__note">{busyDesktop.name} is using your Mac. {session.name} can still chat, and takes a turn once {busyDesktop.name} is done.</p>}

      <form className="composer" data-mode={session.mode} data-tall={tall || undefined} onSubmit={onSubmit}>
        <label htmlFor="task-input" className="sr-only">
          Message for {session.name}
        </label>
        <textarea
          id="task-input"
          ref={inputRef}
          className="composer__input"
          rows={1}
          maxLength={4000}
          placeholder={running ? `${session.name} is working…` : dictation.listening ? 'Listening…' : crew ? `Give ${session.name}’s team a task` : `Message ${session.name}`}
          value={shown}
          readOnly={dictation.listening}
          disabled={running}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
        />
        {dictation.event.error && (
          <p className="composer__error" role="alert">
            {dictation.event.error}
          </p>
        )}
        <div className="composer__bar">
          {session.mode === 'run_free' && (
            <span className="composer__warn" title="Full access is on in Settings → Approvals. This agent won’t ask before Send, Submit, Pay or Delete.">
              <BoltIcon /> Full access: no approvals
            </span>
          )}
          {snap.labs.crew && (
            <button
              type="button"
              className="composer__toggle"
              aria-pressed={crew}
              disabled={running}
              title="Team up: this agent leads and can hand parts of the task to your other agents"
              onClick={() => setCrew((c) => !c)}
            >
              <CrewIcon /> Team up
            </button>
          )}
          <span className="composer__spacer" />
          {!running && (
            <button
              type="button"
              className="composer__mic"
              style={{ '--level': dictation.event.level } as React.CSSProperties}
              aria-pressed={dictation.listening}
              aria-label={dictation.listening ? 'Stop listening' : 'Dictate'}
              title={dictation.listening ? 'Stop listening (⌘D)' : 'Dictate (⌘D)'}
              onClick={toggleMic}
            >
              <span className="composer__mic-ring" aria-hidden="true" />
              <MicIcon />
            </button>
          )}
        {running ? (
          <button type="button" className="btn btn--danger" onClick={stop} disabled={stopping}>
            {stopping ? <span className="spinner" aria-hidden="true" /> : <StopIcon />}
            Stop
          </button>
        ) : (
          <button type="submit" className="btn btn--primary btn--icon" disabled={!draft.trim() || sending || dictation.listening} aria-label="Send task">
            {sending ? <span className="spinner" aria-hidden="true" /> : <SendIcon />}
          </button>
        )}
        </div>
      </form>
      {/* Only what matters right now: how to stop a running task, or the length limit. Every shortcut is on ⌘/. */}
      {(running && session.hasDesktop) || draft.length > 3500 ? (
        <p className="composer__hint">{running ? `Press Esc or move the mouse to stop ${session.name}.` : <span className="composer__count">{4000 - draft.length} characters left</span>}</p>
      ) : null}
    </div>
  )
}

function ApprovalCard({ approval, session }: { approval: ApprovalRequest; session: SessionView }) {
  const seconds = useCountdown(approval.expiresAt)
  const ref = useRef<HTMLDivElement>(null)
  const [busy, setBusy] = useState<'approve' | 'decline' | null>(null)
  const remainingMs = Math.max(0, approval.expiresAt - Date.now())

  useEffect(() => {
    setBusy(null)
    ref.current?.focus()
  }, [approval.id])

  const answer = (approved: boolean) => {
    setBusy(approved ? 'approve' : 'decline')
    void window.kirogo.resolveApproval(approval.id, approved)
  }

  return (
    <div
      ref={ref}
      className="approval"
      role="alertdialog"
      aria-labelledby="approval-title"
      aria-describedby="approval-reason"
      aria-keyshortcuts="Meta+Enter Meta+Backspace"
      tabIndex={-1}
      // Only while focus is on this card: there is no approve shortcut from anywhere else.
      onKeyDown={(e) => {
        if (!e.metaKey || e.altKey || e.ctrlKey || busy !== null) return
        if (e.key === 'Enter') {
          e.preventDefault()
          answer(true)
        } else if (e.key === 'Backspace' || e.key === 'Delete') {
          e.preventDefault()
          answer(false)
        }
      }}
    >
      <div className="approval__head">
        <Ghost look={session.look} status="asking" costume={session.costume} hair={session.hair} agent={session.backend} size={40} />
        <div>
          <h2 className="approval__title" id="approval-title">
            {describeAction(approval.action)}?
          </h2>
          <p className="approval__reason" id="approval-reason">
            {approval.reason}
          </p>
        </div>
      </div>
      <div className="countdown" aria-hidden="true">
        <div key={approval.id} className="countdown__fill" style={{ animationDuration: `${remainingMs}ms` }} />
      </div>
      <div className="approval__actions">
        <span className="approval__timer">
          Declines in {seconds} s · <kbd>⌘Return</kbd> approve
        </span>
        <button type="button" className="btn btn--secondary" disabled={busy !== null} onClick={() => answer(false)}>
          {busy === 'decline' && <span className="spinner" aria-hidden="true" />}
          Decline
        </button>
        <button type="button" className="btn btn--primary" disabled={busy !== null} onClick={() => answer(true)}>
          {busy === 'approve' && <span className="spinner" aria-hidden="true" />}
          Approve
        </button>
      </div>
    </div>
  )
}

function ChatSkeleton() {
  return (
    <div className="chat" aria-busy="true">
      <div className="chat__list">
        <span className="skeleton skeleton--line" style={{ width: '62%' }} />
        <span className="skeleton skeleton--line skeleton--right" style={{ width: '48%' }} />
        <span className="skeleton skeleton--line" style={{ width: '70%' }} />
      </div>
    </div>
  )
}
