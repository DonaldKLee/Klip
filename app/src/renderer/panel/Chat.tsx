import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import type { AppSnapshot, ApprovalRequest } from '@shared/ipc'
import { Ghost } from '../ghost/Ghost'
import { describeAction } from '../shared/describe'
import { SendIcon, StopIcon } from '../shared/icons'
import { useCountdown } from '../shared/useSnapshot'
import { isReady } from '../shared/setup'
import { SetupSteps } from './SetupSteps'

const EXAMPLES = [
  'Copy the totals from the receipt PDF in Downloads into the expense form open in Safari.',
  'Move the screenshots on my Desktop into a folder called Screenshots.',
  'Open Notes and start a note called Groceries with eggs, rice and coffee.',
]

export function Chat({ snap, onOpenSettings }: { snap: AppSnapshot | null; onOpenSettings: () => void }) {
  if (!snap) return <ChatSkeleton />
  if (!isReady(snap) && !snap.taskRunning) return <SetupSteps snap={snap} onOpenSettings={onOpenSettings} />
  return <ChatReady snap={snap} />
}

function ChatReady({ snap }: { snap: AppSnapshot }) {
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [stopping, setStopping] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const running = snap.taskRunning
  const last = snap.messages.at(-1)

  // Stick to the bottom as messages arrive.
  useLayoutEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [snap.messages.length, last?.text, running])

  useEffect(() => {
    if (!running) setStopping(false)
  }, [running])

  // Grow the composer with its content, up to five lines.
  useLayoutEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`
  }, [draft])

  const send = async (text: string) => {
    const t = text.trim()
    if (!t || running || sending) return
    setSending(true)
    try {
      await window.kirogo.sendPrompt(t)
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
    void window.kirogo.stop()
  }

  const showWorking = running && !(last?.role === 'ghost' && last.streaming)

  return (
    <div className="chat">
      <div ref={listRef} className="chat__list" aria-live="polite" aria-relevant="additions">
        {snap.messages.length === 0 ? (
          <div className="empty">
            <Ghost status={snap.ghost.status} costume={snap.wardrobe.equipped} size={88} float />
            <h2 className="empty__title">What should the ghost do?</h2>
            <p className="empty__text">It works in your apps while you watch. Press Esc or move the mouse to take over at any time.</p>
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
          snap.messages.map((m) => (
            <div key={m.id} className="message" data-role={m.role}>
              {m.role === 'system' ? <p className="message__notice">{m.text}</p> : <p className="message__bubble">{m.text}</p>}
            </div>
          ))
        )}
        {showWorking && (
          <div className="working" role="status">
            <Ghost status={snap.ghost.status} costume={null} size={24} />
            <span>{snap.ghost.message}</span>
          </div>
        )}
      </div>

      {snap.approval && <ApprovalCard approval={snap.approval} />}

      <form className="composer" onSubmit={onSubmit}>
        <label htmlFor="task-input" className="sr-only">
          Task for the ghost
        </label>
        <textarea
          id="task-input"
          ref={inputRef}
          className="composer__input"
          rows={1}
          maxLength={4000}
          placeholder={running ? 'The ghost is working…' : 'Describe a task'}
          value={draft}
          disabled={running}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
        />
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
      </form>
      <p className="composer__hint">{running ? 'Esc or moving the mouse also stops the ghost.' : 'Return sends. Shift-Return adds a line.'}</p>
    </div>
  )
}

function ApprovalCard({ approval }: { approval: ApprovalRequest }) {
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
        <Ghost status="asking" costume={null} size={40} />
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
