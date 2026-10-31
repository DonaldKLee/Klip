/**
 * The desktop overlay: the ghost, its status caption, and its approval bubble.
 *
 * The window is click-through. Forwarded mouse moves tell us when the pointer is over
 * something we drew ([data-hit]); only then does the window accept clicks.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { WORKING } from '@shared/ghost-state'
import type { ApprovalRequest } from '@shared/ipc'
import { Ghost } from '../ghost/Ghost'
import { describeAction } from '../shared/describe'
import { useCountdown, useSnapshot } from '../shared/useSnapshot'

const SIZE = 72
/** Where the ghost hovers relative to its target: up and to the right, clear of the cursor. */
const TARGET_OFFSET = { x: 20, y: -SIZE - 8 }
const DRAG_THRESHOLD = 4
const MARGIN = 8

type Pos = { x: number; y: number }

function clamp(p: Pos): Pos {
  return {
    x: Math.min(Math.max(p.x, MARGIN), window.innerWidth - SIZE - MARGIN),
    y: Math.min(Math.max(p.y, MARGIN), window.innerHeight - SIZE - MARGIN),
  }
}

export function Overlay() {
  const snap = useSnapshot()
  // Set right after a drag, until the next snapshot carries the saved position.
  const [dropped, setDropped] = useState<Pos | null>(null)
  const [drag, setDrag] = useState<Pos | null>(null)
  const dragStart = useRef<{ pointer: Pos; origin: Pos; moved: boolean } | null>(null)
  const interactive = useRef(false)

  useEffect(() => setDropped(null), [snap?.ghostHome.x, snap?.ghostHome.y])
  const home = dropped ?? snap?.ghostHome ?? null

  // Click-through hit testing.
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const el = document.elementFromPoint(e.clientX, e.clientY)
      const hit = Boolean(el?.closest('[data-hit]')) || dragStart.current !== null
      if (hit !== interactive.current) {
        interactive.current = hit
        window.kirogo.setOverlayInteractive(hit)
      }
    }
    window.addEventListener('mousemove', onMove)
    return () => window.removeEventListener('mousemove', onMove)
  }, [])

  const ghost = snap?.ghost
  const following = ghost?.target && (ghost.status === 'moving' || ghost.status === 'acting' || ghost.status === 'asking')
  const target = following ? clamp({ x: ghost.target!.x + TARGET_OFFSET.x, y: ghost.target!.y + TARGET_OFFSET.y }) : null
  const pos = drag ?? target ?? (home ? clamp(home) : null)

  // The glide time comes from ghost-hands, so the ghost and the cursor arrive together.
  const transition = drag ? 'none' : ghost?.status === 'moving' && ghost.glideMs ? `transform ${ghost.glideMs}ms var(--ease-glide)` : 'transform var(--dur-slow) var(--ease-out)'

  const onPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLButtonElement>) => {
      if (!pos || snap?.taskRunning || e.button !== 0) return
      dragStart.current = { pointer: { x: e.clientX, y: e.clientY }, origin: pos, moved: false }
      e.currentTarget.setPointerCapture(e.pointerId)
    },
    [pos, snap?.taskRunning],
  )

  const onPointerMove = useCallback((e: ReactPointerEvent<HTMLButtonElement>) => {
    const d = dragStart.current
    if (!d) return
    const dx = e.clientX - d.pointer.x
    const dy = e.clientY - d.pointer.y
    if (!d.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return
    d.moved = true
    setDrag(clamp({ x: d.origin.x + dx, y: d.origin.y + dy }))
  }, [])

  const onPointerUp = useCallback(() => {
    const d = dragStart.current
    dragStart.current = null
    if (d?.moved && drag) {
      setDropped(drag)
      window.kirogo.moveGhostHome(drag.x, drag.y)
      setDrag(null)
      return
    }
    setDrag(null)
    void window.kirogo.togglePanel()
  }, [drag])

  if (!snap || !ghost || !pos) return null

  const approval = snap.approval
  const showCaption = !approval && (WORKING.has(ghost.status) || ghost.status === 'done' || ghost.status === 'aborted' || ghost.status === 'error')
  const bubbleOnLeft = pos.x > window.innerWidth / 2

  return (
    <div className="overlay">
      <div className="overlay__ghost" style={{ transform: `translate3d(${pos.x}px, ${pos.y}px, 0)`, transition }}>
        <button
          type="button"
          className="overlay__button"
          data-hit
          data-dragging={drag ? '' : undefined}
          tabIndex={-1}
          aria-label={`KiroGo ghost: ${ghost.message}. Click to open the panel.`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={() => {
            dragStart.current = null
            setDrag(null)
          }}
        >
          <Ghost status={ghost.status} costume={snap.wardrobe.equipped} size={SIZE} float />
        </button>

        {showCaption && (
          <p className="overlay__caption" data-status={ghost.status} role="status">
            {ghost.message}
          </p>
        )}

        {approval && <ApprovalBubble approval={approval} side={bubbleOnLeft ? 'left' : 'right'} />}
      </div>
    </div>
  )
}

function ApprovalBubble({ approval, side }: { approval: ApprovalRequest; side: 'left' | 'right' }) {
  const seconds = useCountdown(approval.expiresAt)
  const ref = useRef<HTMLDivElement>(null)
  const [busy, setBusy] = useState<'approve' | 'decline' | null>(null)
  const remainingMs = Math.max(0, approval.expiresAt - Date.now())

  // Keep the bubble on screen vertically.
  const [shift, setShift] = useState(0)
  useLayoutEffect(() => {
    const r = ref.current?.getBoundingClientRect()
    if (!r) return
    if (r.top < MARGIN) setShift(MARGIN - r.top)
    else if (r.bottom > window.innerHeight - MARGIN) setShift(window.innerHeight - MARGIN - r.bottom)
  }, [approval.id])

  const answer = (approved: boolean) => {
    setBusy(approved ? 'approve' : 'decline')
    void window.kirogo.resolveApproval(approval.id, approved)
  }

  return (
    <div ref={ref} className="bubble" data-side={side} data-hit role="alertdialog" aria-labelledby="bubble-title" aria-describedby="bubble-reason" style={{ translate: `0 ${shift}px` }}>
      <p className="bubble__title" id="bubble-title">
        {describeAction(approval.action)}?
      </p>
      <p className="bubble__reason" id="bubble-reason">
        {approval.reason}
      </p>
      <div className="countdown" aria-hidden="true">
        <div key={approval.id} className="countdown__fill" style={{ animationDuration: `${remainingMs}ms` }} />
      </div>
      <div className="bubble__actions">
        <span className="bubble__timer">{seconds} s</span>
        <button type="button" className="btn btn--secondary btn--small" disabled={busy !== null} onClick={() => answer(false)}>
          {busy === 'decline' && <span className="spinner" aria-hidden="true" />}
          Decline
        </button>
        <button type="button" className="btn btn--primary btn--small" disabled={busy !== null} onClick={() => answer(true)}>
          {busy === 'approve' && <span className="spinner" aria-hidden="true" />}
          Approve
        </button>
      </div>
    </div>
  )
}
