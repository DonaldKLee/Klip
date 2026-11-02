/**
 * The bar above a ghost's messages: which chat this is, a list of its other chats, and
 * New chat. Every chat keeps its own messages and its own agent CLI context, so switching
 * back picks the conversation up where it was.
 *
 * Keyboard: ⌘N starts a new chat. In the list, Up and Down move, Enter opens, Escape
 * closes. Delete asks once ("Delete?") before it removes a chat.
 */

import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { relativeTime } from '@shared/chats'
import type { SessionView } from '@shared/ipc'
import { CheckIcon, ChevronIcon, ComposeIcon, TrashIcon } from '../shared/icons'

export function ChatBar({ session }: { session: SessionView }) {
  const [open, setOpen] = useState(false)
  const [confirm, setConfirm] = useState<string | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const rows = useRef<Array<HTMLButtonElement | null>>([])
  const running = session.taskRunning
  const current = session.chats.find((c) => c.id === session.chatId)
  const empty = session.messages.length === 0
  const title = current?.title || 'New chat'
  const now = Date.now()

  // ⌘N anywhere in the panel.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.metaKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'n') {
        e.preventDefault()
        if (!running && !empty) void window.kirogo.newChat(session.id)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [session.id, running, empty])

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    return () => window.removeEventListener('mousedown', onDown)
  }, [open])

  useEffect(() => {
    if (!open) setConfirm(null)
    else rows.current[Math.max(0, session.chats.findIndex((c) => c.id === session.chatId))]?.focus()
    // Focus once when the list opens, not on every snapshot.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  useEffect(() => {
    if (!confirm) return
    const t = setTimeout(() => setConfirm(null), 3000)
    return () => clearTimeout(t)
  }, [confirm])

  const close = () => {
    setOpen(false)
    trigger.current?.focus()
  }

  const onListKey = (e: KeyboardEvent) => {
    const i = rows.current.findIndex((r) => r === document.activeElement)
    const n = session.chats.length
    if (e.key === 'ArrowDown') rows.current[(i + 1) % n]?.focus()
    else if (e.key === 'ArrowUp') rows.current[(i - 1 + n) % n]?.focus()
    else if (e.key === 'Escape') close()
    else return
    e.preventDefault()
  }

  const openChat = (id: string) => {
    close()
    void window.kirogo.openChat(session.id, id)
  }

  const remove = (id: string) => {
    if (confirm !== id) return setConfirm(id)
    setConfirm(null)
    void window.kirogo.deleteChat(session.id, id)
  }

  return (
    <div ref={root} className="chatbar">
      <button
        ref={trigger}
        type="button"
        className="chatbar__current"
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        title={running ? `${session.name} is working; you can switch chats when it’s done` : 'Your chats with this agent'}
      >
        <span className="chatbar__title">{title}</span>
        {session.chats.length > 1 && <span className="chatbar__count">{session.chats.length}</span>}
        <ChevronIcon />
      </button>
      <button
        type="button"
        className="chatbar__new"
        disabled={running || empty}
        onClick={() => void window.kirogo.newChat(session.id)}
        aria-label="New chat"
        title={running ? 'Stop or finish the current task first' : empty ? 'This chat is already empty' : `New chat with ${session.name} (⌘N)`}
      >
        <ComposeIcon />
        <span>New chat</span>
      </button>

      {open && (
        <div className="chatbar__menu" role="dialog" aria-label={`Chats with ${session.name}`} onKeyDown={onListKey}>
          <p className="chatbar__heading">
            Chats with {session.name}
            {running && <span className="chatbar__lock"> · switch when {session.name} is done</span>}
          </p>
          <ul className="chatbar__list">
            {session.chats.map((c, i) => {
              const isCurrent = c.id === session.chatId
              return (
                <li key={c.id} className="chatbar__row" data-current={isCurrent || undefined}>
                  <button
                    ref={(el) => {
                      rows.current[i] = el
                    }}
                    type="button"
                    className="chatbar__open"
                    aria-current={isCurrent || undefined}
                    disabled={running && !isCurrent}
                    onClick={() => (isCurrent ? close() : openChat(c.id))}
                  >
                    <span className="chatbar__mark" aria-hidden="true">
                      {isCurrent && <CheckIcon />}
                    </span>
                    <span className="chatbar__text">
                      <span className="chatbar__name">{c.title || 'New chat'}</span>
                      <span className="chatbar__time">{relativeTime(c.updatedAt, now)}</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="chatbar__delete"
                    data-confirm={confirm === c.id || undefined}
                    disabled={running && isCurrent}
                    onClick={() => remove(c.id)}
                    aria-label={confirm === c.id ? `Confirm deleting “${c.title || 'New chat'}”` : `Delete “${c.title || 'New chat'}”`}
                  >
                    {confirm === c.id ? 'Delete?' : <TrashIcon />}
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}

/**
 * The same chats as a list in the panel's sidebar (wide layout). Opening one also brings
 * the panel back to the chat view.
 */
export function SideChats({ session, onOpen }: { session: SessionView; onOpen: () => void }) {
  const [confirm, setConfirm] = useState<string | null>(null)
  const running = session.taskRunning
  const empty = session.messages.length === 0
  const now = Date.now()

  useEffect(() => {
    if (!confirm) return
    const t = setTimeout(() => setConfirm(null), 3000)
    return () => clearTimeout(t)
  }, [confirm])

  return (
    <section className="sidechats" aria-labelledby="sidechats-title">
      <div className="sidechats__head">
        <h2 id="sidechats-title" className="sidechats__title">
          Chats
        </h2>
        <button
          type="button"
          className="sidechats__new"
          disabled={running || empty}
          onClick={() => {
            onOpen()
            void window.kirogo.newChat(session.id)
          }}
          aria-label={`New chat with ${session.name}`}
          title={running ? 'Stop or finish the current task first' : empty ? 'This chat is already empty' : `New chat with ${session.name} (⌘N)`}
        >
          <ComposeIcon />
        </button>
      </div>
      <ul className="sidechats__list">
        {session.chats.map((c) => {
          const isCurrent = c.id === session.chatId
          const name = c.title || 'New chat'
          return (
            <li key={c.id} className="sidechats__row" data-current={isCurrent || undefined}>
              <button
                type="button"
                className="sidechats__open"
                aria-current={isCurrent || undefined}
                disabled={running && !isCurrent}
                title={running && !isCurrent ? `You can switch when ${session.name} is done` : name}
                onClick={() => {
                  onOpen()
                  if (!isCurrent) void window.kirogo.openChat(session.id, c.id)
                }}
              >
                <span className="sidechats__name">{name}</span>
                <span className="sidechats__time">{relativeTime(c.updatedAt, now)}</span>
              </button>
              <button
                type="button"
                className="sidechats__delete"
                data-confirm={confirm === c.id || undefined}
                disabled={running && isCurrent}
                onClick={() => {
                  if (confirm !== c.id) return setConfirm(c.id)
                  setConfirm(null)
                  void window.kirogo.deleteChat(session.id, c.id)
                }}
                aria-label={confirm === c.id ? `Confirm deleting “${name}”` : `Delete “${name}”`}
              >
                {confirm === c.id ? 'Delete?' : <TrashIcon />}
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
