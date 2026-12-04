/**
 * The desktop overlay: one actor per ghost on the desktop, each with its status caption,
 * approval bubble, and the effects that show its actions. Every visible agent rests in its
 * own slot in a bottom corner, unlabeled, so it stays out of the way.
 *
 * The window is click-through. Forwarded mouse moves tell us when the pointer is over
 * something we drew ([data-hit]); only then does the window accept clicks.
 *
 * Work effects start from real bridge events carried in each ghost's state: a ghost only
 * moves when it has real work to do.
 *
 * While a ghost holds the mouse and keyboard, the screen gets a faint tint in its color and
 * a pill that says how to stop it. Overlays are kept out of screenshots, so the agent never
 * sees any of this.
 *
 * While Klip talks, or has the microphone on for an answer, a second pill says so, with Stop.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { WORKING, type GhostState } from '@shared/ghost-state'
import { tagBadge, tagStatus, tagVisible } from '@shared/status-tag'
import { Nametag, StatusBadge } from './Nametag'
import { DESKTOP_GHOST_SIZE, PEEK_HOVER_SHOWN, PEEK_ROTATION, PEEK_SCALE, PEEK_SHOWN, onDesktop, peekTuck, type PeekEdge } from '@shared/ghosts'
import type { ApprovalMode } from '@shared/policy'
import type { ApprovalRequest, SessionView, VoiceView } from '@shared/ipc'
import { heardTail, heyBadgeShows, type HeyPhase } from '@shared/hey-klip'
import { MicIcon, PauseIcon, PlayIcon, SpeakerIcon, StopIcon } from '../shared/icons'
import { Ghost } from '../ghost/Ghost'
import { startGaze } from '../ghost/gaze'
import { moodOf, moodText, useNow } from '../shared/useMood'
import type { Mood } from '@shared/usage'
import type { NudgeView } from '@shared/ipc'
import type { ProactiveMood } from '@shared/recipes'
import { describeAction, formatAccelerator } from '../shared/describe'
import { ApprovalPreview, previewKind } from '../shared/ApprovalPreview'
import { useCountdown, useSnapshot } from '../shared/useSnapshot'
import { areaFor, clampTo, type Area } from './area'
import { NudgeBubble } from './Bubble'
import { narration, readingMs } from './narration'
import { makeTween, nextLean, sample, travelMs, type Pos, type Tween } from './motion'
import { scanPosition, type ScanState } from '@shared/scan'
import { BLINK_MS, blinkGap, calmIn } from '@shared/calm'
import { DoodleBar, Doodles, useDoodleHidden } from './Doodles'

const SIZE = DESKTOP_GHOST_SIZE
/** Where a working ghost hovers relative to its target: up and to the right, clear of the cursor. */
const TARGET_OFFSET = { x: 22, y: -SIZE - 10 }
const DRAG_THRESHOLD = 4
const MARGIN = 8
/** Closer than this to a side of the display, things that hang off the ghost line up with that side. */
const EDGE_ROOM = 130
/** Room under the ghost for its caption. */
const CAPTION_ROOM = 44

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
  return clampTo(p, SIZE, areas(), MARGIN, MARGIN)
}

/** Where the ghost should be, and how long the trip there should take. */
function destination(ghost: GhostState, home: Pos, flush: boolean): { to: Pos; ms: number | null } {
  const following = ghost.target && (ghost.status === 'moving' || ghost.status === 'acting' || ghost.status === 'asking')
  if (following) {
    const to = clamp({ x: ghost.target!.x + TARGET_OFFSET.x, y: ghost.target!.y + TARGET_OFFSET.y })
    // A held drag reports its travel time while acting, so the ghost moves with the cursor.
    return { to, ms: ghost.status === 'moving' || ghost.status === 'acting' ? ghost.glideMs : null }
  }
  // Between actions the ghost stays with its work. It only goes home once there is no perch:
  // before the first action, and after the result line has been shown.
  if (ghost.perch) return { to: clamp({ x: ghost.perch.x + TARGET_OFFSET.x, y: ghost.perch.y + TARGET_OFFSET.y }), ms: null }
  // Tucked in peek mode, the home spot is flush against the screen edge. Out of its edge
  // (a tip, a reply, a finished task) it keeps the usual margin, so its legs show.
  return { to: flush ? clampTo(home, SIZE, areas(), 0, 0) : clamp(home), ms: null }
}

/**
 * While calm, the overlay is still; the eyes close for a moment every few seconds so the agents
 * don't look switched off. One short animation per blink instead of one that never stops.
 */
function useBlinkWhileCalm(calm: boolean) {
  useEffect(() => {
    const root = document.documentElement
    root.toggleAttribute('data-calm', calm)
    if (!calm || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let open: ReturnType<typeof setTimeout> | undefined
    let next: ReturnType<typeof setTimeout>
    const blink = () => {
      root.setAttribute('data-blink', '')
      open = setTimeout(() => root.removeAttribute('data-blink'), BLINK_MS)
      next = setTimeout(blink, blinkGap(Math.random()))
    }
    next = setTimeout(blink, blinkGap(Math.random()))
    return () => {
      clearTimeout(next)
      if (open) clearTimeout(open)
      root.removeAttribute('data-blink')
      root.removeAttribute('data-calm')
    }
  }, [calm])
}

/** Drives one ghost's position and lean with requestAnimationFrame, writing to the DOM directly. */
function useGhostMotion(dest: { to: Pos; ms: number | null }, dragging: Pos | null, scan: ScanState | null) {
  const outer = useRef<HTMLDivElement>(null)
  const lean = useRef<HTMLDivElement>(null)
  const state = useRef<{ pos: Pos | null; tween: Tween | null; lean: number; lastPos: Pos | null }>({ pos: null, tween: null, lean: 0, lastPos: null })
  const dragRef = useRef(dragging)
  dragRef.current = dragging
  // A read in flight (D60): the ghost sweeps the window being read, following its real progress when there is any.
  const scanRef = useRef(scan)
  scanRef.current = scan
  const scanStart = useRef(0)
  const scanning = scan !== null
  useEffect(() => {
    if (scanning) scanStart.current = performance.now()
  }, [scanning])
  // Whether the ghost is where it is meant to be: not being dragged and not on its way.
  const [arrived, setArrived] = useState(true)
  const arrivedRef = useRef(true)
  const markArrived = (v: boolean) => {
    if (arrivedRef.current === v) return
    arrivedRef.current = v
    setArrived(v)
  }

  // Retarget from wherever the ghost is right now, so a new destination never jumps. Letting
  // go of a drag always restarts the trip, even when the destination is the same spot as before.
  const key = `${Math.round(dest.to.x)},${Math.round(dest.to.y)},${dragging ? 'drag' : ''},${scanning ? 'scan' : ''}`
  useEffect(() => {
    const s = state.current
    if (dragRef.current) return
    if (!s.pos || reducedMotion()) {
      s.pos = dest.to
      s.tween = null
      markArrived(true)
      return
    }
    if (Math.hypot(s.pos.x - dest.to.x, s.pos.y - dest.to.y) < 0.5) {
      s.tween = null
      markArrived(true)
      return
    }
    s.tween = makeTween(s.pos, dest.to, performance.now(), dest.ms ?? travelMs(s.pos, dest.to))
    markArrived(false)
    // Only a new destination restarts the trip; ms rides along with it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  // The frame loop runs only while something moves (a trip, a drag, a scan, the lean settling)
  // and stops at rest, so a resting agent costs no frames (docs/23-energy.md). Anything that
  // starts a movement kicks it again.
  const raf = useRef(0)
  const frameRef = useRef<((now: number) => void) | null>(null)
  const kick = () => {
    if (!raf.current && frameRef.current) raf.current = requestAnimationFrame(frameRef.current)
  }
  useEffect(kick, [key])

  useEffect(() => {
    const written = { outer: '', lean: '' }
    const frame = (now: number) => {
      raf.current = 0
      const s = state.current
      if (dragRef.current) {
        s.pos = dragRef.current
        s.tween = null
        markArrived(false)
      } else if (scanRef.current && !reducedMotion() && s.pos) {
        // Ease toward the sweep's next point so it glides, and wherever it is now becomes the start of the trip home.
        const c = scanPosition(scanRef.current, now - scanStart.current)
        const goal = clamp({ x: c.x - SIZE / 2, y: c.y - SIZE / 2 })
        s.pos = { x: s.pos.x + (goal.x - s.pos.x) * 0.16, y: s.pos.y + (goal.y - s.pos.y) * 0.16 }
        s.tween = null
        markArrived(false)
      } else if (s.tween) {
        const { pos, done } = sample(s.tween, now)
        s.pos = pos
        if (done) {
          s.tween = null
          markArrived(true)
        }
      }
      let moving = Boolean(dragRef.current) || s.tween !== null || (scanRef.current !== null && !reducedMotion())
      if (s.pos) {
        const vx = s.lastPos ? s.pos.x - s.lastPos.x : 0
        s.lean = reducedMotion() ? 0 : nextLean(s.lean, vx)
        // A lean this small can't be seen: settle it to upright so the loop can stop.
        if (Math.abs(s.lean) < 0.05 && vx === 0) s.lean = 0
        else moving = true
        s.lastPos = s.pos
        const t = `translate3d(${s.pos.x}px, ${s.pos.y}px, 0)`
        const l = `rotate(${s.lean.toFixed(2)}deg)`
        if (outer.current && t !== written.outer) outer.current.style.transform = written.outer = t
        if (lean.current && l !== written.lean) lean.current.style.transform = written.lean = l
      }
      if (moving) raf.current = requestAnimationFrame(frame)
    }
    frameRef.current = frame
    kick()
    return () => {
      cancelAnimationFrame(raf.current)
      raf.current = 0
      frameRef.current = null
    }
  }, [])

  return { outer, lean, arrived, current: () => state.current.pos }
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

export function Overlay() {
  const snap = useSnapshot()
  const [doodleHidden, toggleDoodles] = useDoodleHidden(snap?.doodle ?? null)
  const interactive = useRef(false)
  const dragging = useRef(false)
  const now = useNow()
  // When each ghost was last hovered or clicked: that wakes it, and the sleep timer starts over.
  const [touched, setTouched] = useState<Record<string, number>>({})
  const touch = (id: string) => setTouched((t) => (Date.now() - (t[id] ?? 0) < 1000 ? t : { ...t, [id]: Date.now() }))

  useEffect(() => startGaze(), [])

  // Calm (docs/23-energy.md): after a quiet spell every looping animation pauses where it is
  // and the agents only blink now and then, so a resting overlay costs almost no frames.
  const [over, setOver] = useState(false)
  const shown = snap ? snap.sessions.filter((s) => onDesktop(s, snap.allHidden, snap.proactive.nudge?.helperId)) : []
  // Marks on screen count as activity: the calm overlay pauses animations, and a stroke paused at its first frame is invisible.
  const busy = Boolean(snap) && (snap!.paused || Boolean(snap!.doodle) || Boolean(snap!.proactive.nudge) || Boolean(snap!.proactive.cue) || shown.some((s) => s.taskRunning || s.approval || (s.ghost.status !== 'idle' && s.ghost.status !== 'offline') || s.ghost.scan))
  const voice = Boolean(snap?.voice && snap.voice.state !== 'idle')
  const lastTouch = Math.max(0, ...Object.values(touched))
  const activity = `${shown.map((s) => `${s.id}:${s.ghost.status}:${s.home.x},${s.home.y}:${s.hidden}`).join('|')}|${snap?.allHidden}|${snap?.peekEdge}|${snap?.doodle?.windowId ?? ""}|${lastTouch}`
  const lastActive = useRef(Date.now())
  const [calm, setCalm] = useState(false)
  useEffect(() => {
    lastActive.current = Date.now()
    setCalm(false)
  }, [activity])
  useEffect(() => {
    const wait = snap ? calmIn({ busy, touching: over, voice, lastActiveAt: lastActive.current, now: Date.now(), onBattery: snap.onBattery }) : null
    if (wait === null) {
      setCalm(false)
      return
    }
    const t = setTimeout(() => setCalm(true), wait)
    return () => clearTimeout(t)
  }, [activity, busy, over, voice, snap?.onBattery, Boolean(snap)])
  useBlinkWhileCalm(calm)

  // Click-through hit testing.
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const el = document.elementFromPoint(e.clientX, e.clientY)
      const hit = Boolean(el?.closest('[data-hit]')) || dragging.current
      if (hit !== interactive.current) {
        interactive.current = hit
        setOver(hit)
        window.kirogo.setOverlayInteractive(hit)
      }
    }
    window.addEventListener('mousemove', onMove)
    return () => window.removeEventListener('mousemove', onMove)
  }, [])

  if (!snap) return null
  displays = snap.displays ?? []
  const holder = snap.desktopHolderId ? snap.sessions.find((s) => s.id === snap.desktopHolderId && s.taskRunning) : undefined
  return (
    <>
      {snap.paused ? <PausedBar count={snap.sessions.filter((s) => s.taskRunning).length} /> : holder && <ControlTint session={holder} quickKey={snap.shortcuts.quickBar} />}
      <div className="overlay" style={{ transform: `translate(${-window.screenX}px, ${-window.screenY}px)` }} aria-hidden="true">
        {snap.sessions.filter((s) => s.ghost.scan && onDesktop(s, snap.allHidden, snap.proactive.nudge?.helperId)).map((s) => (
          <ScanFrame key={s.id} scan={s.ghost.scan!} look={s.look} />
        ))}
      </div>
      {snap.doodle && <DoodleBar doodle={snap.doodle} hidden={doodleHidden} onToggle={toggleDoodles} />}
      {snap.doodle && !doodleHidden && (
        <div className="overlay" style={{ transform: `translate(${-window.screenX}px, ${-window.screenY}px)` }}>
          <Doodles doodle={snap.doodle} />
        </div>
      )}
      {snap.voice?.hey.on && snap.voice.state === 'idle' && heyBadgeShows(snap.voice.hey.phase) && <HeyBadge phase={snap.voice.hey.phase} heard={snap.voice.hey.heard ?? ''} look={snap.sessions[0]?.look} />}
      {snap.voice && snap.voice.state !== 'idle' && <VoicePill voice={snap.voice} session={snap.sessions.find((s) => s.id === snap.voice.sessionId) ?? snap.sessions[0] ?? null} />}
      <div className="overlay" style={{ transform: `translate(${-window.screenX}px, ${-window.screenY}px)` }}>
        {snap.sessions.filter((s) => onDesktop(s, snap.allHidden, snap.proactive.nudge?.helperId)).map((s) => (
          <GhostActor
            key={s.id}
            session={s}
            peeking={snap.proactive.nudge?.helperId === s.id && (s.hidden || snap.allHidden) && !s.approval}
            tip={snap.proactive.nudge?.helperId === s.id ? { shown: snap.proactive.shownToday, perDay: snap.proactive.dailyCap } : null}
            cue={snap.proactive.cue?.helperId === s.id ? snap.proactive.cue.text : null}
            mode={s.mode}
            mood={moodOf(snap, s, now, touched[s.id] ?? 0)}
            moodLine={moodText(snap, s, now)}
            onTouch={() => touch(s.id)}
            chatOpen={snap.chatOpenFor ?? null}
            nudge={snap.proactive.nudge?.helperId === s.id ? snap.proactive.nudge : null}
            nudgeMood={snap.proactive.settings.helperId === s.id ? snap.proactive.mood : null}
            focusEndsAt={snap.proactive.settings.helperId === s.id ? (snap.proactive.focus?.endsAt ?? null) : null}
            now={now}
            peekEdge={snap.peekEdge}
            onDragging={(d) => {
              dragging.current = d
            }}
          />
        ))}
      </div>
    </>
  )
}

/**
 * The window an agent is reading: a soft frame, and a line that follows its real progress (pages
 * read of pages) or sweeps while that is not known. It exists only while the read is in flight.
 */
function ScanFrame({ scan, look }: { scan: ScanState; look: string }) {
  const { x, y, width, height } = scan.region
  return (
    <div className="scan" data-look={look} data-known={scan.fraction !== null || undefined} style={{ left: x, top: y, width, height, '--progress': scan.fraction ?? 0 } as CSSProperties}>
      <span className="scan__line" />
      {scan.label && <span className="scan__label">{scan.label}</span>}
    </div>
  )
}

/**
 * Klip is talking or listening. Shown the whole time the microphone is on for an answer,
 * so listening is never invisible, with a Stop that turns it off at once.
 */
function VoicePill({ voice, session }: { voice: VoiceView; session: SessionView | null }) {
  const who = session?.name ?? 'Klip'
  const listening = voice.state === 'listening'
  const title = listening ? (voice.heard ? `Heard: “${voice.heard}”` : 'Listening…') : voice.state === 'thinking' ? 'Got it' : `${who} is talking`
  return (
    <div className="voice" data-look={session?.look} data-hit role="status" aria-live="polite" style={{ '--level': listening ? voice.level : 0 } as CSSProperties}>
      <span className="voice__mic" aria-hidden="true">
        {listening && <span className="voice__ring" />}
        {listening ? <MicIcon /> : <SpeakerIcon />}
      </span>
      <span className="voice__text">
        <span className="voice__who">{title}</span>
        {voice.line && <span className="voice__line">{voice.line}</span>}
      </span>
      <button type="button" className="voice__stop" onClick={() => void window.kirogo.hushVoice()}>
        Stop
      </button>
    </div>
  )
}

/** "Hey Klip" heard you: the request's words as they come in, with a Stop that drops it. */
function HeyBadge({ phase, heard, look }: { phase: HeyPhase; heard: string; look: string | undefined }) {
  const sending = phase === 'sending'
  return (
    <div className="voice" data-look={look} data-hit role="status" aria-live="polite" style={{ '--level': 0 } as CSSProperties}>
      <span className="voice__mic" aria-hidden="true">
        {!sending && <span className="voice__ring" />}
        <MicIcon />
      </span>
      <span className="voice__text">
        <span className="voice__who">{sending ? 'Got it' : 'Listening…'}</span>
        {heard && <span className="voice__line">{heardTail(heard)}</span>}
      </span>
      {!sending && (
        <button type="button" className="voice__stop" onClick={() => void window.kirogo.hushVoice()}>
          Stop
        </button>
      )}
    </div>
  )
}

/** Everything is paused: Resume and Stop, in reach at the top right. Esc stops everything too. */
function PausedBar({ count }: { count: number }) {
  return (
    <div className="control control--paused" role="status" aria-live="polite">
      <div className="control__group">
      <div className="control__actions">
        <button type="button" className="control__cancel control__cancel--go" data-hit onClick={() => void window.kirogo.setPaused(false)} aria-label="Resume every agent">
          <PlayIcon />
          Resume
        </button>
        <button type="button" className="control__cancel" data-hit onClick={() => void window.kirogo.stopAll()} aria-label="Stop every agent. Esc does the same.">
          <StopIcon />
          Stop
        </button>
      </div>
      <div className="control__pill">
        <p className="control__line">
          <PauseIcon />
          <span className="control__who">{count > 1 ? `${count} agents paused` : 'Paused'}</span>
          <span className="control__stop">
            <kbd>esc</kbd> to stop
          </span>
        </p>
        <p className="control__sub">Nothing clicks or types until you resume.</p>
      </div>
      </div>
    </div>
  )
}

/** Klip has the mouse and keyboard: a faint tint at the edges, and how to stop it or add to it. */
function ControlTint({ session, quickKey }: { session: SessionView; quickKey: string | null }) {
  const next = session.queued[0]
  const more = session.queued.length - 1
  return (
    <div className="control" data-look={session.look}>
      {/* Top right and still while the task runs: the pill, then Pause and Stop. Not tied to where the mouse is. */}
      <div className="control__group">
      {/* Always in reach, top right, and not tied to where the mouse is: the mouse is yours to use. */}
      <div className="control__actions">
        <button type="button" className="control__cancel" data-hit onClick={() => void window.kirogo.setPaused(true)} aria-label="Pause every agent">
          <PauseIcon />
          Pause
        </button>
        <button type="button" className="control__cancel" data-hit onClick={() => void window.kirogo.stopAll()} aria-label="Stop every agent. Esc does the same.">
          <StopIcon />
          Stop
        </button>
      </div>
      <div className="control__pill" aria-hidden="true">
        <p className="control__line">
          <span className="control__dot" />
          <span className="control__who">{session.name} is using your Mac</span>
          <span className="control__stop">
            <kbd>esc</kbd> to stop
          </span>
        </p>
        {next ? (
          <p className="control__sub">
            Next: {next}
            {more > 0 ? ` (+${more})` : ''}
          </p>
        ) : quickKey ? (
          <p className="control__sub">
            <kbd>{formatAccelerator(quickKey)}</kbd> to add a next step
          </p>
        ) : null}
        {session.taskAllowed.length > 0 && <p className="control__sub">{session.taskAllowed[0]!.label}{session.taskAllowed.length > 1 ? ` (+${session.taskAllowed.length - 1})` : ''}</p>}
      </div>
      </div>
    </div>
  )
}

/**
 * The bubble's text after the work ends, until it has had time to be read: from when the
 * text last changed, at least 3 seconds after the end, and not while the pointer is on the
 * ghost (plus 2 seconds after it leaves). A new task (or no text) ends it.
 */
function useLinger(working: boolean, text: string | null, hovered: boolean): string | null {
  const [shown, setShown] = useState<{ text: string; until: number } | null>(null)
  const changedAt = useRef(Date.now())
  const lastText = useRef(text)
  if (text !== lastText.current) {
    lastText.current = text
    changedAt.current = Date.now()
  }
  const wasWorking = useRef(working)
  useEffect(() => {
    const ended = wasWorking.current && !working
    wasWorking.current = working
    if (working || !text) setShown(null)
    else if (ended) setShown({ text, until: Math.max(changedAt.current + readingMs(text), Date.now() + 3000) })
  }, [working, text])
  // Moving the pointer off the ghost leaves two more seconds to finish the line.
  const hoverEnded = useRef(0)
  useEffect(() => {
    if (hovered) return () => void (hoverEnded.current = Date.now())
  }, [hovered])
  useEffect(() => {
    if (!shown || hovered) return
    const t = setTimeout(() => setShown(null), Math.max(0, shown.until - Date.now(), hoverEnded.current + 2000 - Date.now()))
    return () => clearTimeout(t)
  }, [shown, hovered])
  return shown?.text ?? null
}

function GhostActor({ session, peeking, peekEdge, tip, cue, mode, mood, moodLine, nudge, nudgeMood, focusEndsAt, now, chatOpen, onTouch, onDragging }: { session: SessionView; peeking: boolean; peekEdge: PeekEdge; tip: { shown: number; perDay: number } | null; cue: string | null; mode: ApprovalMode; mood: Mood; moodLine: string; nudge: NudgeView | null; nudgeMood: ProactiveMood | null; focusEndsAt: number | null; now: number; chatOpen: string | null; onTouch: () => void; onDragging: (d: boolean) => void }) {
  const ghost = session.ghost
  const [drag, setDrag] = useState<Pos | null>(null)
  const [hovered, setHovered] = useState(false)
  const dragStart = useRef<{ pointer: Pos; origin: Pos; moved: boolean } | null>(null)
  // A release opens the chat only after a press that started on this ghost (nudge-dismiss-opens-chat).
  // Without it, a press on a bubble's × that ends over the ghost, or any release while it works, opened the chat.
  const pressed = useRef(false)

  // At rest: no work, question, tip or drag. A resting agent tucks into its edge.
  const resting = ghost.status === 'idle' && !ghost.perch && !session.taskRunning && !session.approval && !nudge && !peeking && !drag
  const dest = destination(ghost, session.home, resting)
  const motion = useGhostMotion(dest, drag, ghost.scan)
  // An agent with nothing to say or do tucks into its edge, head first, but only once it is
  // actually there: anywhere else (dropped mid-screen, on its way home) its whole body shows.
  // Anything real (work, a question, a tip, a drag) brings it fully out and upright.
  const tucked = resting && motion.arrived
  // Dragged or still on its way: no dangling feet and no shadow until it lands.
  const inFlight = Boolean(drag) || !motion.arrived
  const tuckState = tucked ? (hovered ? 'peek' : 'in') : undefined
  const tuckStyle = { '--tuck': `${peekTuck(PEEK_SHOWN)}px`, '--tuck-hover': `${peekTuck(PEEK_HOVER_SHOWN)}px`, '--tuck-scale': PEEK_SCALE } as CSSProperties
  const { effects, remove } = useEffects(ghost)

  const onPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const pos = motion.current()
    onTouch()
    if (e.button !== 0) return
    pressed.current = true
    if (!pos || session.taskRunning) return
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
    const wasPressed = pressed.current
    dragStart.current = null
    pressed.current = false
    onDragging(false)
    if (d?.moved && drag) {
      // Dropped anywhere, it glides to the nearer bottom corner of that display.
      window.kirogo.dockGhosts(drag.x, drag.y)
      setDrag(null)
      return
    }
    setDrag(null)
    if (wasPressed) void window.kirogo.openGhost(session.id)
  }

  const approval = session.approval
  const working = WORKING.has(ghost.status)
  // Proactive moods are idle visuals only: a working helper shows only real work (tenet 1).
  const idleMood = working ? null : nudgeMood
  const showCaption = !approval && (working || ghost.status === 'done' || ghost.status === 'aborted' || ghost.status === 'error')
  const said = narration(session.messages)
  const linger = useLinger(showCaption, said, hovered)
  // Working: what it's saying now. Finished: its last words stay up long enough to read
  // (readingMs), and go as soon as its chat is on screen.
  const say = showCaption ? said : linger && chatOpen !== session.id ? linger : null
  const area = areaFor(dest.to, SIZE, areas())
  const bubbleOnLeft = dest.to.x > area.x + area.width / 2
  const nearEdge = dest.to.x - area.x < EDGE_ROOM ? 'left' : area.x + area.width - dest.to.x - SIZE < EDGE_ROOM ? 'right' : undefined
  const low = dest.to.y + SIZE + CAPTION_ROOM > area.y + area.height
  const typing = ghost.status === 'acting' && ghost.actionKind === 'type'
  // Name tag (name + status, no agent) and corner badge. The tag shows only while the Klip is out
  // of its dock (gliding, working, returning or dragged); docked it stays silent, even on hover.
  const lastMsg = session.messages.at(-1)
  const streaming = lastMsg?.streaming === true && lastMsg.role === 'ghost'
  const tag = tagStatus({ status: ghost.status, actionKind: ghost.actionKind ?? null, streaming, mood })
  const badge = tagBadge(tag)
  const showTag = tagVisible({ away: !tucked, dragging: Boolean(drag) })
  // Minutes left in a focus session, on the agent that nudges; updated with the clock the overlay already keeps.
  const focusLeft = focusEndsAt !== null && focusEndsAt > now ? Math.max(1, Math.ceil((focusEndsAt - now) / 60_000)) : null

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

      <div ref={motion.outer} className="overlay__ghost" data-look={session.look} data-front={nudge || approval ? '' : undefined} data-peek={peeking || undefined} data-tucked={tucked ? peekEdge : undefined} data-flight={inFlight || undefined} data-edge={nearEdge} data-low={low || undefined}>
        {session.unread && !working && <span className="overlay__unread" aria-label="unread reply" />}
        {cue && !nudge && !approval && <span className="overlay__cue" role="status" title={cue} aria-label={cue} />}
        {showTag && (
          <span className="overlay__tag" data-low={low || undefined}>
            <Nametag name={session.name} status={tag} look={session.look} />
          </span>
        )}

        {/* Clipped at the screen edge only while tucked: out of its edge, the whole agent shows. */}
        <div ref={motion.lean} className="overlay__lean" data-rest={tucked ? peekEdge : undefined}>
          <div className="overlay__edge" data-rest={peekEdge} data-tuck={tuckState} data-rot={tucked ? PEEK_ROTATION[peekEdge] : undefined} style={tuckStyle}>
          <div className="overlay__float" data-status={ghost.status} data-kind={ghost.actionKind ?? undefined} data-pmood={idleMood ?? undefined}>
            <button
              type="button"
              className="overlay__button"
              data-hit
              data-dragging={drag ? '' : undefined}
              tabIndex={-1}
              aria-label={`${session.name}: ${ghost.message}. ${moodLine}. Click to open.`}
              title={moodLine}
              onPointerEnter={() => {
                onTouch()
                setHovered(true)
              }}
              onPointerLeave={() => setHovered(false)}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={() => {
                dragStart.current = null
                pressed.current = false
                onDragging(false)
                setDrag(null)
              }}
            >
              <Ghost look={session.look} status={ghost.status} costume={session.costume} hair={session.hair} size={SIZE} pet hovered={hovered && !drag} busy={session.taskRunning && (ghost.status === 'thinking' || ghost.status === 'observing') && !say && !approval && !nudge} mood={inFlight ? 'ok' : idleMood === 'sleepy' && mood !== 'sleeping' ? 'bored' : mood} wave={Boolean(nudge)} />
            </button>
            {badge && !tucked && <StatusBadge kind={badge} />}
          </div>
          </div>
        </div>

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

        {!showCaption && !nudge && !approval && focusLeft !== null && (
          <p className="overlay__caption overlay__caption--focus" role="status">
            <span className="overlay__caption-text">Focus · {focusLeft} min</span>
          </p>
        )}
        {showCaption && (
          <p className="overlay__caption" data-status={ghost.status} role="status">
            <span className="overlay__caption-text">{ghost.message}</span>
            {mode === 'run_free' && working && session.hasDesktop && <span className="overlay__mode">Full access</span>}
          </p>
        )}

        {/* What the agent is saying while it works: the "why" behind the caption's "what". */}
        {say && !approval && !nudge && (
          <p className="say" data-below={dest.to.y - area.y < 200 || undefined} aria-live="polite">
            <span className="say__text">{say}</span>
          </p>
        )}
        {approval && <ApprovalBubble who={session.name} approval={approval} side={bubbleOnLeft ? 'left' : 'right'} />}
        {nudge && !approval && <NudgeBubble nudge={nudge} tip={tip} below={dest.to.y - area.y < 200} />}
      </div>
    </>
  )
}

/** How far to move a box that spans [start, end] so it sits inside [MARGIN, size - MARGIN]. Pure. */
export function bubbleShift(start: number, end: number, size: number): number {
  if (start < MARGIN) return MARGIN - start
  if (end > size - MARGIN) return Math.max(MARGIN - start, size - MARGIN - end)
  return 0
}

function ApprovalBubble({ who, approval, side }: { who: string; approval: ApprovalRequest; side: 'left' | 'right' }) {
  const seconds = useCountdown(approval.expiresAt)
  const ref = useRef<HTMLDivElement>(null)
  const [busy, setBusy] = useState<'approve' | 'decline' | null>(null)
  const remainingMs = Math.max(0, approval.expiresAt - Date.now())

  // Keep the bubble fully on the agent's display, 8 px from every edge.
  const [shift, setShift] = useState({ x: 0, y: 0 })
  useLayoutEffect(() => setBusy(null), [approval.id])
  // Measured again whenever the agent under it moves (it may still be gliding into place), from where the bubble
  // would be without the shift, so a correction never feeds itself.
  useLayoutEffect(() => {
    const measure = () => {
      const el = ref.current
      if (!el) return
      const r = el.getBoundingClientRect()
      setShift((cur) => {
        const left = r.left - cur.x
        const top = r.top - cur.y
        const next = { x: bubbleShift(left, left + r.width, window.innerWidth), y: bubbleShift(top, top + r.height, window.innerHeight) }
        return next.x === cur.x && next.y === cur.y ? cur : next
      })
    }
    measure()
    const t = setInterval(measure, 250)
    window.addEventListener('resize', measure)
    return () => {
      clearInterval(t)
      window.removeEventListener('resize', measure)
    }
  }, [approval.id, side])

  const answer = (approved: boolean) => {
    setBusy(approved ? 'approve' : 'decline')
    void window.kirogo.resolveApproval(approval.id, approved)
  }

  return (
    <div ref={ref} className="bubble" data-side={side} data-hit role="alertdialog" aria-labelledby={`bubble-${approval.id}`} aria-describedby={`bubble-reason-${approval.id}`} style={{ translate: `${shift.x}px ${shift.y}px` }}>
      <p className="bubble__who">{who} asks</p>
      <p className="bubble__title" id={`bubble-${approval.id}`}>
        {describeAction(approval.action)}?
      </p>
      <p className="bubble__reason" id={`bubble-reason-${approval.id}`}>
        {approval.reason}
      </p>
      {approval.preview !== undefined && <ApprovalPreview kind={previewKind(approval.action)} text={approval.preview} compact />}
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
