/**
 * The desktop overlay: one actor per ghost session, each with its name label, status
 * caption, approval bubble, and the effects that show its actions.
 *
 * The window is click-through. Forwarded mouse moves tell us when the pointer is over
 * something we drew ([data-hit]); only then does the window accept clicks.
 *
 * Work effects start from real bridge events carried in each ghost's state. Idle play
 * (play.ts) only ever moves ghosts whose status is idle.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { WORKING, isPossessing, type GhostState } from '@shared/ghost-state'
import { visibleOnDesktop } from '@shared/ghosts'
import type { ApprovalMode } from '@shared/policy'
import type { ApprovalRequest, SessionView } from '@shared/ipc'
import { Ghost, STATUS_LABELS } from '../ghost/Ghost'
import { moodOf, moodText, useNow } from '../shared/useMood'
import { MOOD_LABELS, type Mood } from '@shared/usage'
import type { NudgeView } from '@shared/ipc'
import type { ProactiveMood } from '@shared/recipes'
import { describeAction } from '../shared/describe'
import { CursorIcon, HeartIcon } from '../shared/icons'
import { useCountdown, useSnapshot } from '../shared/useSnapshot'
import { areaFor, clampTo, type Area } from './area'
import { NudgeBubble } from './Bubble'
import { narration } from './narration'
import { makeTween, nextLean, sample, travelMs, type Pos, type Tween } from './motion'
import { beatDelayMs, nextBeat, REST, type PlayState } from './play'
import { agentShort } from '../shared/agent'

const SIZE = 72
/** Where a working ghost hovers relative to its target: up and to the right, clear of the cursor. */
const TARGET_OFFSET = { x: 22, y: -SIZE - 10 }
const DRAG_THRESHOLD = 4
const MARGIN = 8
/** Room for the name label above the ghost. */
const TOP_MARGIN = 32

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/*
 * There is one overlay window per display. Each draws every ghost in global coordinates
 * (the primary display's top-left is 0, 0, the same space as ghost-hands' points), shifted
 * by its own position, so a ghost shows on whichever display it is over.
 */
let displays: Area[] = []

function areas(): Area[] {
  return displays.length ? displays : [{ x: window.screenX, y: window.screenY, width: window.innerWidth, height: window.innerHeight }]
}

/** Keep the ghost fully on the display it is over. */
function clamp(p: Pos): Pos {
  return clampTo(p, SIZE, areas(), MARGIN, TOP_MARGIN)
}

/** Where the ghost should be, and how long the trip there should take. */
function destination(ghost: GhostState, home: Pos, play: PlayState): { to: Pos; ms: number | null; stroll: boolean } {
  const following = ghost.target && (ghost.status === 'moving' || ghost.status === 'acting' || ghost.status === 'asking')
  if (following) {
    const to = clamp({ x: ghost.target!.x + TARGET_OFFSET.x, y: ghost.target!.y + TARGET_OFFSET.y })
    // A held drag reports its travel time while acting, so the ghost moves with the cursor.
    return { to, ms: ghost.status === 'moving' || ghost.status === 'acting' ? ghost.glideMs : null, stroll: false }
  }
  return { to: clamp({ x: home.x + play.offset.x, y: home.y + play.offset.y }), ms: null, stroll: ghost.status === 'idle' }
}

/** Drives one ghost's position and lean with requestAnimationFrame, writing to the DOM directly. */
function useGhostMotion(dest: { to: Pos; ms: number | null; stroll: boolean }, dragging: Pos | null) {
  const outer = useRef<HTMLDivElement>(null)
  const lean = useRef<HTMLDivElement>(null)
  const state = useRef<{ pos: Pos | null; tween: Tween | null; lean: number; lastPos: Pos | null }>({ pos: null, tween: null, lean: 0, lastPos: null })
  const dragRef = useRef(dragging)
  dragRef.current = dragging

  // Retarget from wherever the ghost is right now, so a new destination never jumps.
  const key = `${Math.round(dest.to.x)},${Math.round(dest.to.y)}`
  useEffect(() => {
    const s = state.current
    if (!s.pos || reducedMotion()) {
      s.pos = dest.to
      s.tween = null
      return
    }
    // Strolling while idle is slower than getting to work.
    const ms = dest.ms ?? travelMs(s.pos, dest.to) * (dest.stroll ? 1.8 : 1)
    s.tween = makeTween(s.pos, dest.to, performance.now(), ms)
    // Only a new destination restarts the trip; ms and stroll ride along with it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  useEffect(() => {
    let raf = 0
    const frame = (now: number) => {
      const s = state.current
      if (dragRef.current) {
        s.pos = dragRef.current
        s.tween = null
      } else if (s.tween) {
        const { pos, done } = sample(s.tween, now)
        s.pos = pos
        if (done) s.tween = null
      }
      if (s.pos) {
        const vx = s.lastPos ? s.pos.x - s.lastPos.x : 0
        s.lean = reducedMotion() ? 0 : nextLean(s.lean, vx)
        s.lastPos = s.pos
        if (outer.current) outer.current.style.transform = `translate3d(${s.pos.x}px, ${s.pos.y}px, 0)`
        if (lean.current) lean.current.style.transform = `rotate(${s.lean.toFixed(2)}deg)`
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [])

  return { outer, lean, current: () => state.current.pos }
}

type Effect = { id: string; kind: 'ripple' | 'keys'; at: Pos; label?: string }

/** One-shot effects, each started by a real action and removed when its animation ends. */
function useEffects(ghost: GhostState) {
  const [effects, setEffects] = useState<Effect[]>([])
  const seen = useRef(new Set<string>())
  useEffect(() => {
    if (ghost.status !== 'acting' || !ghost.actionId) return
    const key = `${ghost.actionId}:${ghost.actionKind}`
    if (seen.current.has(key)) return
    seen.current.add(key)
    const target = ghost.target
    const detail = ghost.actionDetail
    if (ghost.actionKind === 'click' && target) setEffects((e) => [...e, { id: key, kind: 'ripple', at: target }])
    if (ghost.actionKind === 'keys' && detail) setEffects((e) => [...e, { id: key, kind: 'keys', at: { x: 0, y: 0 }, label: detail }])
  }, [ghost])
  const remove = useCallback((id: string) => setEffects((e) => e.filter((x) => x.id !== id)), [])
  return { effects, remove }
}

/** Runs the idle-play clock for every ghost whose status is idle. */
function usePlay(sessions: SessionView[]): Record<string, PlayState> {
  const [play, setPlay] = useState<Record<string, PlayState>>({})
  const idleKey = sessions
    .filter((s) => s.ghost.status === 'idle')
    .map((s) => `${s.id}@${s.home.x},${s.home.y}`)
    .join('|')
  const latest = useRef({ sessions, play })
  latest.current = { sessions, play }

  // A ghost that leaves idle stops playing at once; so does whoever it was visiting.
  useEffect(() => {
    setPlay((prev) => {
      const idle = new Set(sessions.filter((s) => s.ghost.status === 'idle').map((s) => s.id))
      let changed = false
      const next: Record<string, PlayState> = {}
      for (const [id, s] of Object.entries(prev)) {
        if (!idle.has(id) || (s.partner && !idle.has(s.partner))) {
          changed = true
          continue
        }
        next[id] = s
      }
      return changed ? next : prev
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idleKey])

  useEffect(() => {
    if (reducedMotion()) return
    let timer: number
    const tick = () => {
      const { sessions: ss, play: current } = latest.current
      const players = ss.filter((s) => s.ghost.status === 'idle').map((s) => ({ id: s.id, home: s.home }))
      const beat = nextBeat(players, current, Math.random)
      if (Object.keys(beat).length) setPlay((prev) => ({ ...prev, ...beat }))
      timer = window.setTimeout(tick, beatDelayMs(Math.random))
    }
    timer = window.setTimeout(tick, beatDelayMs(Math.random))
    return () => window.clearTimeout(timer)
  }, [])

  return play
}

export function Overlay() {
  const snap = useSnapshot()
  const interactive = useRef(false)
  const dragging = useRef(false)
  const now = useNow()
  // Sleeping helpers stay home instead of wandering and visiting.
  const awake = (snap?.sessions ?? []).filter((s) => !snap || moodOf(snap, s, now) !== 'sleeping')
  const play = usePlay(awake)

  // Click-through hit testing.
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const el = document.elementFromPoint(e.clientX, e.clientY)
      const hit = Boolean(el?.closest('[data-hit]')) || dragging.current
      if (hit !== interactive.current) {
        interactive.current = hit
        window.kirogo.setOverlayInteractive(hit)
      }
    }
    window.addEventListener('mousemove', onMove)
    return () => window.removeEventListener('mousemove', onMove)
  }, [])

  if (!snap) return null
  displays = snap.displays ?? []
  return (
    <div className="overlay" style={{ transform: `translate(${-window.screenX}px, ${-window.screenY}px)` }}>
      {snap.sessions.filter((s) => visibleOnDesktop({ hidden: s.hidden, hasDesktop: s.hasDesktop, asking: Boolean(s.approval), possessing: isPossessing(s.ghost) }, snap.allHidden)).map((s) => (
        <GhostActor
          key={s.id}
          session={s}
          agent={agentShort(snap, s)}
          play={play[s.id] ?? REST}
          mode={s.mode}
          mood={moodOf(snap, s, now)}
          moodLine={moodText(snap, s, now)}
          nudge={snap.proactive.nudge?.helperId === s.id ? snap.proactive.nudge : null}
          nudgeMood={snap.proactive.settings.helperId === s.id ? snap.proactive.mood : null}
          selected={snap.selectedId === s.id}
          onDragging={(d) => {
            dragging.current = d
          }}
        />
      ))}
    </div>
  )
}

function GhostActor({ session, agent, play, mode, mood, moodLine, nudge, nudgeMood, selected, onDragging }: { session: SessionView; agent: string | null; play: PlayState; mode: ApprovalMode; mood: Mood; moodLine: string; nudge: NudgeView | null; nudgeMood: ProactiveMood | null; selected: boolean; onDragging: (d: boolean) => void }) {
  const ghost = session.ghost
  const [dropped, setDropped] = useState<Pos | null>(null)
  const [drag, setDrag] = useState<Pos | null>(null)
  const dragStart = useRef<{ pointer: Pos; origin: Pos; moved: boolean } | null>(null)

  useEffect(() => setDropped(null), [session.home.x, session.home.y])
  const home = dropped ?? session.home
  const dest = destination(ghost, home, play)
  const motion = useGhostMotion(dest, drag)
  const { effects, remove } = useEffects(ghost)

  const onPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const pos = motion.current()
    if (!pos || session.taskRunning || e.button !== 0) return
    dragStart.current = { pointer: { x: e.clientX, y: e.clientY }, origin: pos, moved: false }
    onDragging(true)
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const onPointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const d = dragStart.current
    if (!d) return
    const dx = e.clientX - d.pointer.x
    const dy = e.clientY - d.pointer.y
    if (!d.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return
    d.moved = true
    setDrag(clamp({ x: d.origin.x + dx, y: d.origin.y + dy }))
  }

  const onPointerUp = () => {
    const d = dragStart.current
    dragStart.current = null
    onDragging(false)
    if (d?.moved && drag) {
      // Dropping sets a new home; play offsets are relative to it.
      setDropped({ x: drag.x - play.offset.x, y: drag.y - play.offset.y })
      window.kirogo.moveGhostHome(session.id, drag.x - play.offset.x, drag.y - play.offset.y)
      setDrag(null)
      return
    }
    setDrag(null)
    void window.kirogo.openGhost(session.id)
  }

  const approval = session.approval
  const working = WORKING.has(ghost.status)
  // Proactive moods are idle visuals only: a working helper shows only real work (tenet 1).
  const idleMood = working ? null : nudgeMood
  const showCaption = !approval && (working || ghost.status === 'done' || ghost.status === 'aborted' || ghost.status === 'error')
  const say = showCaption ? narration(session.messages) : null
  const area = areaFor(dest.to, SIZE, areas())
  const bubbleOnLeft = dest.to.x > area.x + area.width / 2
  const typing = ghost.status === 'acting' && ghost.actionKind === 'type'
  const emote = ghost.status === 'idle' ? play.emote : null

  return (
    <>
      {effects
        .filter((e) => e.kind === 'ripple')
        .map((e) => (
          <span key={e.id} className="ripple" style={{ left: e.at.x, top: e.at.y }} aria-hidden="true">
            <span className="ripple__ring" />
            <span className="ripple__ring ripple__ring--late" onAnimationEnd={() => remove(e.id)} />
            <span className="ripple__dot" />
          </span>
        ))}

      <div ref={motion.outer} className="overlay__ghost" data-look={session.look} data-front={nudge || approval ? '' : undefined}>
        <span className="nametag" data-status={ghost.status} data-selected={selected || undefined}>
          {session.hasDesktop && (
            <span className="nametag__desk" title="Using the desktop">
              <CursorIcon />
            </span>
          )}
          <span className="nametag__name">{session.name}</span>
          {agent && <span className="nametag__agent">{agent}</span>}
          {(working || ghost.status === 'asking') && <span className="nametag__state">{STATUS_LABELS[ghost.status]}</span>}
          {!working && ghost.status !== 'asking' && (mood === 'sleeping' || mood === 'exhausted') && (
            <span className="nametag__state" data-mood={mood} title={moodLine}>
              {MOOD_LABELS[mood]}
            </span>
          )}
          {session.unread && !working && <span className="nametag__unread" aria-label="unread reply" />}
        </span>

        <div ref={motion.lean} className="overlay__lean">
          <div className="overlay__float" data-status={ghost.status} data-kind={ghost.actionKind ?? undefined} data-emote={emote ?? undefined} data-pmood={idleMood ?? undefined}>
            <button
              type="button"
              className="overlay__button"
              data-hit
              data-dragging={drag ? '' : undefined}
              tabIndex={-1}
              aria-label={`${session.name}: ${ghost.message}. ${moodLine}. Click to open.`}
              title={moodLine}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={() => {
                dragStart.current = null
                onDragging(false)
                setDrag(null)
              }}
            >
              <Ghost look={session.look} status={ghost.status} costume={session.costume} hair={session.hair} size={SIZE} mood={idleMood === 'sleepy' && mood !== 'sleeping' ? 'bored' : mood} />
            </button>
          </div>
        </div>

        {emote && emote !== 'startle' && (
          <span key={`${emote}-${play.partner}`} className="emote" data-emote={emote} aria-hidden="true">
            {emote === 'chat' && (
              <>
                <span className="emote__dot" />
                <span className="emote__dot" />
                <span className="emote__dot" />
              </>
            )}
            {emote === 'heart' && <HeartIcon />}
            {emote === 'boo' && 'Boo!'}
          </span>
        )}

        {typing && (
          <span className="typing" aria-hidden="true">
            <span className="typing__key" />
            <span className="typing__key" />
            <span className="typing__key" />
          </span>
        )}

        {effects
          .filter((e) => e.kind === 'keys')
          .map((e) => (
            <span key={e.id} className="keychip" onAnimationEnd={() => remove(e.id)} aria-hidden="true">
              {e.label}
            </span>
          ))}

        {showCaption && (
          <p className="overlay__caption" data-status={ghost.status} role="status">
            <span className="overlay__caption-text">{ghost.message}</span>
            {mode === 'run_free' && working && session.hasDesktop && <span className="overlay__mode">Full access</span>}
          </p>
        )}

        {/* What the agent is saying while it works: the "why" behind the caption's "what". */}
        {say && !approval && !nudge && (
          <p className="say" data-below={dest.to.y - area.y < 200 || undefined} aria-live="polite">
            {say}
          </p>
        )}
        {approval && <ApprovalBubble name={session.name} approval={approval} side={bubbleOnLeft ? 'left' : 'right'} />}
        {nudge && !approval && <NudgeBubble nudge={nudge} below={dest.to.y - area.y < 200} />}
      </div>
    </>
  )
}

function ApprovalBubble({ name, approval, side }: { name: string; approval: ApprovalRequest; side: 'left' | 'right' }) {
  const seconds = useCountdown(approval.expiresAt)
  const ref = useRef<HTMLDivElement>(null)
  const [busy, setBusy] = useState<'approve' | 'decline' | null>(null)
  const remainingMs = Math.max(0, approval.expiresAt - Date.now())

  // Keep the bubble on screen vertically.
  const [shift, setShift] = useState(0)
  useLayoutEffect(() => {
    setBusy(null)
    const r = ref.current?.getBoundingClientRect()
    if (!r) return
    if (r.top < MARGIN) setShift(MARGIN - r.top)
    else if (r.bottom > window.innerHeight - MARGIN) setShift(window.innerHeight - MARGIN - r.bottom)
    else setShift(0)
  }, [approval.id])

  const answer = (approved: boolean) => {
    setBusy(approved ? 'approve' : 'decline')
    void window.kirogo.resolveApproval(approval.id, approved)
  }

  return (
    <div ref={ref} className="bubble" data-side={side} data-hit role="alertdialog" aria-labelledby={`bubble-${approval.id}`} aria-describedby={`bubble-reason-${approval.id}`} style={{ translate: `0 ${shift}px` }}>
      <p className="bubble__who">{name} asks</p>
      <p className="bubble__title" id={`bubble-${approval.id}`}>
        {describeAction(approval.action)}?
      </p>
      <p className="bubble__reason" id={`bubble-reason-${approval.id}`}>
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
