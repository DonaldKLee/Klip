/**
 * The first-use notice for Remote control. In the panel it is a dialog over the page; in the
 * quick bar (`inline`) it is a block in the bar, whose window grows to fit it. "I understand"
 * turns Remote control on; Cancel and Esc leave it off. Information only (D56).
 */

import { useEffect, useId, useRef, useState } from 'react'
import type { AppSnapshot } from '@shared/ipc'
import { REMOTE_NOTICE_CONFIRM, REMOTE_NOTICE_ROWS, REMOTE_NOTICE_SKIP, REMOTE_NOTICE_TITLE, remoteStopLine } from '@shared/remote-notice'
import { formatAccelerator } from './describe'
import { CursorIcon, EyeIcon, WarnIcon } from './icons'
import { closeRemoteNotice, usePendingRemoteNotice } from './RemoteToggle'

const ICONS = { acts: CursorIcon, sees: EyeIcon, tricks: WarnIcon } as const

export function RemoteNotice({ snap, inline = false }: { snap: AppSnapshot | null; inline?: boolean }) {
  const pending = usePendingRemoteNotice()
  const session = snap?.sessions.find((s) => s.id === pending?.id)
  if (!snap || !pending || !session) return null
  return <Notice snap={snap} sessionId={pending.id} andContinue={pending.andContinue} inline={inline} />
}

function Notice({ snap, sessionId, andContinue, inline }: { snap: AppSnapshot; sessionId: string; andContinue: boolean; inline: boolean }) {
  const [skip, setSkip] = useState(false)
  const titleId = useId()
  const confirm = useRef<HTMLButtonElement>(null)
  useEffect(() => confirm.current?.focus(), [])

  const accept = () => {
    if (skip) void window.kirogo.setRemoteNoticeSeen(true)
    void (andContinue ? window.kirogo.enableRemoteAndContinue(sessionId) : window.kirogo.enableRemoteControl(sessionId))
    closeRemoteNotice()
  }
  const stop = snap.shortcuts.stopAll ? formatAccelerator(snap.shortcuts.stopAll) : null

  const body = (
    <div
      className="rnotice"
      role="alertdialog"
      aria-modal={!inline || undefined}
      aria-labelledby={titleId}
      data-inline={inline || undefined}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        e.preventDefault()
        e.stopPropagation()
        closeRemoteNotice()
      }}
    >
      <h2 id={titleId} className="rnotice__title">
        {REMOTE_NOTICE_TITLE}
      </h2>
      <ul className="rnotice__rows">
        {REMOTE_NOTICE_ROWS.map((r) => {
          const Icon = ICONS[r.id]
          return (
            <li key={r.id} className="rnotice__row" data-warn={r.warn || undefined}>
              <span className="rnotice__icon">
                <Icon />
              </span>
              <span>
                <strong className="rnotice__head">{r.title}</strong>
                <span className="rnotice__body">{r.body}</span>
              </span>
            </li>
          )
        })}
      </ul>
      <p className="rnotice__stop">{remoteStopLine(stop)}</p>
      <label className="rnotice__skip">
        <input type="checkbox" checked={skip} onChange={(e) => setSkip(e.target.checked)} /> {REMOTE_NOTICE_SKIP}
      </label>
      <div className="rnotice__actions">
        <button type="button" className="btn btn--secondary" onClick={closeRemoteNotice}>
          Cancel
        </button>
        <button ref={confirm} type="button" className="btn btn--primary" onClick={accept}>
          {REMOTE_NOTICE_CONFIRM}
        </button>
      </div>
    </div>
  )
  return inline ? body : <div className="rnotice-scrim">{body}</div>
}
