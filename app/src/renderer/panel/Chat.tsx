import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import type { AppSnapshot, ApprovalRequest, SessionView } from '@shared/ipc'
import { Ghost } from '../ghost/Ghost'
import { describeAction } from '../shared/describe'
import { SendIcon, StopIcon } from '../shared/icons'
import { useCountdown } from '../shared/useSnapshot'
import { isReady } from '../shared/setup'
import { Markdown } from './Markdown'
import { ModePicker } from './ModePicker'
import { SetupSteps } from './SetupSteps'

const EXAMPLES = [
  'Copy the totals from the receipt PDF in Downloads into the expense form open in Safari.',
  'Move the screenshots on my Desktop into a folder called Screenshots.',
  'Open Notes and start a note called Groceries with eggs, rice and coffee.',
]

export function Chat({ snap, session, onOpenSettings }: { snap: AppSnapshot | null; session: SessionView | null; onOpenSettings: () => void }) {
  if (!snap || !session) return <ChatSkeleton />
  if (!isReady(snap) && !session.taskRunning) return <SetupSteps snap={snap} onOpenSettings={onOpenSettings} />
  // Remount per ghost so each keeps its own draft and scroll position.
  return <ChatReady key={session.id} snap={snap} session={session} />
}

const drafts = new Map<string, string>()

function ChatReady({ snap, session }: { snap: AppSnapshot; session: SessionView }) {
  const [draft, setDraftState] = useState(() => drafts.get(session.id) ?? '')
  const setDraft = (v: string) => {
    drafts.set(session.id, v)
    setDraftState(v)
  }
  const [sending, setSending] = useState(false)
  const [stopping, setStopping] = useState(false)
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

  // Grow the composer with its content, up to 45% of the panel, then scroll inside it.
  const [tall, setTall] = useState(false)
  const fit = useCallback(() => {
    const el = inputRef.current
    if (!el) return
    const max = Math.round(window.innerHeight * 0.45)
    el.style.height = 'auto'
    const h = Math.min(el.scrollHeight, max)
    el.style.height = `${h}px`
    setTall(el.scrollHeight > max)
  }, [])
  useLayoutEffect(fit, [draft, fit])
  useEffect(() => {
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [fit])

  const send = async (text: string) => {
    const t = text.trim()
    if (!t || running || sending) return
    setSending(true)
    try {
      await window.kirogo.sendPrompt(session.id, t)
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
    }
  }

  const stop = () => {
    setStopping(true)
    void window.kirogo.stop(session.id)
  }

  const showWorking = running && !(last?.role === 'ghost' && last.streaming)

  return (
    <div className="chat">
      <div ref={listRef} className="chat__list" aria-live="polite" aria-relevant="additions">
        {session.messages.length === 0 ? (
          <div className="empty">
            <Ghost look={session.look} status={session.ghost.status} costume={session.costume} size={88} float />
            <h2 className="empty__title">What should {session.name} do?</h2>
            <p className="empty__text">Ask a question, or give it a task in your apps. Only one ghost uses the desktop at a time. Press Esc or move the mouse to take over.</p>
            <ul className="examples" aria-label="Example tasks">
              {EXAMPLES.map((ex) => (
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
                        <Ghost look={session.look} status="idle" costume={null} size={20} badge={false} />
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
            <Ghost look={session.look} status={session.ghost.status} costume={null} size={24} badge={false} />
            <span>{session.ghost.message}</span>
          </div>
        )}
      </div>

      {session.approval && <ApprovalCard approval={session.approval} session={session} />}
      {busyDesktop && !running && <p className="chat__note">{busyDesktop.name} is using the desktop. {session.name} can still chat, and can use the desktop once {busyDesktop.name} is done.</p>}

      <form className="composer" data-mode={snap.approvalMode} data-tall={tall || undefined} onSubmit={onSubmit}>
        <label htmlFor="task-input" className="sr-only">
          Task for the ghost
        </label>
        <textarea
          id="task-input"
          ref={inputRef}
          className="composer__input"
          rows={1}
          maxLength={4000}
          placeholder={running ? `${session.name} is working…` : `Message ${session.name}`}
          value={draft}
          disabled={running}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
        />
        <div className="composer__bar">
          <ModePicker mode={snap.approvalMode} />
        {running ? (
          <button type="button" className="btn btn--danger" onClick={stop} disabled={stopping}>
            {stopping ? <span className="spinner" aria-hidden="true" /> : <StopIcon />}
            Stop
          </button>
        ) : (
          <button type="submit" className="btn btn--primary btn--icon" disabled={!draft.trim() || sending} aria-label="Send task">
            {sending ? <span className="spinner" aria-hidden="true" /> : <SendIcon />}
          </button>
        )}
        </div>
      </form>
      <p className="composer__hint">
        {running ? (
          session.hasDesktop ? 'Esc or moving the mouse also stops the ghost.' : 'Stop ends this ghost’s task.'
        ) : (
          <>
            <kbd>Return</kbd> sends · <kbd>Shift</kbd> <kbd>Return</kbd> new line
            {draft.length > 3500 && <span className="composer__count">{4000 - draft.length} left</span>}
          </>
        )}
      </p>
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
    <div ref={ref} className="approval" role="alertdialog" aria-labelledby="approval-title" aria-describedby="approval-reason" tabIndex={-1}>
      <div className="approval__head">
        <Ghost look={session.look} status="asking" costume={session.costume} size={40} />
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
        <span className="approval__timer">Declines in {seconds} s</span>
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
