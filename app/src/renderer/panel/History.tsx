/**
 * History: what the agents did, newest first. Each row is a finished task and opens to its
 * steps (the same list a receipt shows). Rows come from main a page at a time; nothing typed
 * or captured is ever in them.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { LOOKS } from '@shared/ghosts'
import { groupByDay, HISTORY_PAGE, type HistoryTask } from '@shared/history'
import type { AppSnapshot } from '@shared/ipc'
import { receiptHeadline } from '@shared/receipt'
import { Ghost } from '../ghost/Ghost'
import { ChevronIcon } from '../shared/icons'
import { ReceiptBody, ReceiptMark } from './Receipt'

const hueOf = (look: string | undefined): string => LOOKS.find((l) => l.id === look)?.hue ?? 'var(--text-3)'
const timeOf = (at: number): string => new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })

export function History({ snap, focusTask, onGoChat }: { snap: AppSnapshot | null; focusTask: string | null; onGoChat: () => void }) {
  const [tasks, setTasks] = useState<HistoryTask[]>([])
  const [next, setNext] = useState<number | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [more, setMore] = useState(false)
  const [agent, setAgent] = useState('')
  const [skippedOnly, setSkippedOnly] = useState(false)
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set(focusTask ? [focusTask] : []))
  const [confirming, setConfirming] = useState(false)
  const cancelBtn = useRef<HTMLButtonElement>(null)
  const seq = useRef(0)

  const filter = useCallback((before?: number) => ({ limit: HISTORY_PAGE, ...(before ? { before } : {}), ...(agent ? { sessionId: agent } : {}), ...(skippedOnly ? { skippedOnly: true } : {}) }), [agent, skippedOnly])

  const load = useCallback(
    async (before?: number) => {
      const mine = ++seq.current
      if (before) setMore(true)
      else setState('loading')
      try {
        const page = await window.kirogo.listHistory(filter(before))
        if (mine !== seq.current) return
        if (!page) throw new Error('refused')
        setTasks((prev) => (before ? [...prev, ...page.tasks] : page.tasks))
        setNext(page.nextBefore)
        setState('ready')
      } catch {
        if (mine === seq.current) setState('failed')
      } finally {
        if (mine === seq.current) setMore(false)
      }
    },
    [filter],
  )

  useEffect(() => {
    void load()
  }, [load])

  // A task that just ended is a new row.
  const working = snap?.sessions.some((s) => s.taskRunning) ?? false
  const was = useRef(working)
  useEffect(() => {
    if (was.current && !working) void load()
    was.current = working
  }, [working, load])

  useEffect(() => {
    if (confirming) cancelBtn.current?.focus()
  }, [confirming])

  const toggle = (id: string) =>
    setOpen((o) => {
      const n = new Set(o)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  const openChat = (t: HistoryTask) => {
    if (!t.chatId) return
    void window.kirogo.selectGhost(t.sessionId)
    void window.kirogo.openChat(t.sessionId, t.chatId)
    onGoChat()
  }

  const clear = async () => {
    await window.kirogo.clearTaskHistory()
    setConfirming(false)
    setTasks([])
    setNext(null)
    setOpen(new Set())
  }

  const filtered = agent !== '' || skippedOnly
  const days = groupByDay(tasks, Date.now())
  const first = snap?.sessions[0]

  return (
    <div className="history">
      <div className="history__filters">
        <label className="sr-only" htmlFor="history-agent">
          Agent
        </label>
        <select id="history-agent" className="arun__select history__select" value={agent} onChange={(e) => setAgent(e.target.value)}>
          <option value="">All agents</option>
          {snap?.sessions.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <label className="history__check">
          <input type="checkbox" checked={skippedOnly} onChange={(e) => setSkippedOnly(e.target.checked)} />
          Only tasks with skipped steps
        </label>
        {confirming ? (
          <span className="history__confirm" role="alertdialog" aria-labelledby="hist-clear-q" onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setConfirming(false) } }}>
            <span id="hist-clear-q">Delete all history?</span>
            <button ref={cancelBtn} type="button" className="btn btn--secondary btn--small" onClick={() => setConfirming(false)}>
              Cancel
            </button>
            <button type="button" className="btn btn--danger btn--small" onClick={() => void clear()}>
              Delete
            </button>
          </span>
        ) : (
          <button type="button" className="btn btn--secondary btn--small history__clear" disabled={tasks.length === 0 && !filtered} onClick={() => setConfirming(true)}>
            Clear…
          </button>
        )}
      </div>

      {state === 'loading' && (
        <div className="history__skeleton" aria-busy="true" aria-label="Loading history">
          <span className="skeleton skeleton--line" />
          <span className="skeleton skeleton--line" />
          <span className="skeleton skeleton--line" />
        </div>
      )}

      {state === 'failed' && (
        <p className="history__note" role="alert">
          Couldn’t load history.{' '}
          <button type="button" className="linkbtn" onClick={() => void load()}>
            Try again
          </button>
        </p>
      )}

      {state === 'ready' && tasks.length === 0 && (
        filtered ? (
          <p className="history__note">
            No tasks match.{' '}
            <button type="button" className="linkbtn" onClick={() => { setAgent(''); setSkippedOnly(false) }}>
              Clear filters
            </button>
          </p>
        ) : (
          <div className="history__empty">
            {first && <Ghost look={first.look} status="idle" costume={null} size={64} badge={false} />}
            <h2 className="empty__title">Nothing here yet</h2>
            <p className="empty__text">When an agent works in your apps, each task shows here with the steps it took.</p>
            <button type="button" className="btn btn--primary" onClick={onGoChat}>
              Go to chat
            </button>
          </div>
        )
      )}

      {state === 'ready' &&
        days.map((day) => (
          <section key={day.heading} className="history__day">
            <h3 className="history__heading">{day.heading}</h3>
            <ul className="history__card">
              {day.tasks.map((t) => {
                const isOpen = open.has(t.taskId)
                const bodyId = `hist-${t.taskId}`
                return (
                  <li key={t.taskId} className="history__item" data-open={isOpen || undefined}>
                    <button type="button" className="history__row" aria-expanded={isOpen} aria-controls={bodyId} onClick={() => toggle(t.taskId)}>
                      <span className="history__top">
                        <span className="history__dot" style={{ background: t.agent ? hueOf(t.agent.look) : undefined }} aria-hidden="true" />
                        <span className="history__who">{t.agent?.name ?? 'Closed agent'}</span>
                        <span className="history__title">{t.title}</span>
                        <time className="history__time" dateTime={new Date(t.startedAt).toISOString()}>
                          {timeOf(t.startedAt)}
                        </time>
                      </span>
                      <span className="history__sum" data-skipped={t.receipt.counts.declined + t.receipt.counts.expired + t.receipt.counts.blocked > 0 || undefined}>
                        <span className="history__mark" aria-hidden="true">
                          <ReceiptMark receipt={t.receipt} />
                        </span>
                        <span className="history__line">{receiptHeadline(t.receipt)}</span>
                        <span className="history__chev" data-open={isOpen || undefined} aria-hidden="true">
                          <ChevronIcon />
                        </span>
                      </span>
                    </button>
                    {isOpen && (
                      <div className="history__detail" id={bodyId}>
                        <ReceiptBody receipt={t.receipt} />
                        {t.chatId && (
                          <p className="history__foot">
                            <button type="button" className="btn btn--secondary btn--small" onClick={() => openChat(t)}>
                              Open chat
                            </button>
                          </p>
                        )}
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
          </section>
        ))}

      {state === 'ready' && next !== null && (
        <p className="history__more">
          <button type="button" className="btn btn--secondary btn--small" disabled={more} onClick={() => void load(next)}>
            {more ? 'Loading…' : 'Show earlier'}
          </button>
        </p>
      )}
    </div>
  )
}
