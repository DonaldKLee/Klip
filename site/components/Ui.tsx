'use client'

/**
 * Pieces of the real app's interface, redrawn for the site: the name tag above each
 * helper, the multiplayer cursor, status badges, the proactive nudge and the approval
 * bubble. Styles in globals.css under "App UI".
 */

import type { CSSProperties, ReactNode } from 'react'

import { AGENTS, LOOKS, type AgentId, type LookId } from '@/lib/site'

export type Status = 'ready' | 'looking' | 'moving' | 'acting' | 'asking' | 'done' | 'stopped' | 'chatting' | 'napping' | 'typing'

export const STATUS_TEXT: Record<Status, string> = {
  ready: 'Ready',
  looking: 'Looking',
  moving: 'Moving',
  acting: 'Using your mouse',
  typing: 'Typing',
  asking: 'Needs you',
  done: 'Done',
  stopped: 'Stopped',
  chatting: 'Chatting',
  napping: 'Napping',
}

/** The pill above a helper: name, which agent it runs on, and what it's doing. */
export function Nametag({ name, agent, status, look, className }: { name: string; agent?: AgentId; status?: Status; look: LookId; className?: string }) {
  return (
    <span className={`nametag ${className ?? ''}`} data-status={status} style={{ '--look': LOOKS[look].body } as CSSProperties}>
      {(status === 'acting' || status === 'typing') && <CursorGlyph />}
      <span className="nametag__name">{name}</span>
      {agent && <span className="nametag__agent">{AGENTS[agent].short}</span>}
      {status && <span className="nametag__state">{STATUS_TEXT[status]}</span>}
    </span>
  )
}

function CursorGlyph() {
  return (
    <svg className="nametag__desk" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
      <path d="M3 1.5v11.2l3.1-2.9 2.1 4.7 2-.9-2.1-4.6h4.3z" fill="currentColor" />
    </svg>
  )
}

/** A multiplayer cursor in a helper's color, with an optional label like Figma's. */
export function Cursor({ look, label, click, className, style }: { look: LookId | 'you'; label?: string; click?: boolean; className?: string; style?: CSSProperties }) {
  const color = look === 'you' ? '#1b1530' : LOOKS[look].body
  return (
    <span className={`cursor ${className ?? ''}`} data-click={click || undefined} style={{ '--c': color, ...style } as CSSProperties} aria-hidden="true">
      <svg viewBox="0 0 24 24" width="22" height="22">
        <path d="M4 2.5v17.2l4.7-4.4 3.2 7.1 3.1-1.4-3.2-7h6.6z" fill="var(--c)" stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" />
      </svg>
      {label && <span className="cursor__label">{label}</span>}
    </span>
  )
}

export type Badge = 'look' | 'live' | 'ask' | 'done' | 'stop'

/** The status badge on a helper's corner, in the app's state hues. */
export function StatusBadge({ kind, className }: { kind: Badge; className?: string }) {
  return (
    <span className={`badge badge--${kind} ${className ?? ''}`} aria-hidden="true">
      {kind === 'done' && (
        <svg viewBox="0 0 16 16">
          <path d="M4 8.4l2.6 2.6L12 5.4" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
      {kind === 'stop' && (
        <svg viewBox="0 0 16 16">
          <path d="M6 5v6M10 5v6" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      )}
    </span>
  )
}

/** The proactive nudge: plain text, its choices, and a dismiss button. Never takes focus in the app. */
export function NudgeCard({ children, choices, onChoose, onDismiss, timer, className, style }: {
  children: ReactNode
  choices: string[]
  onChoose?: (i: number) => void
  onDismiss?: () => void
  /** Milliseconds until it hides itself; draws the countdown bar. */
  timer?: number
  className?: string
  style?: CSSProperties
}) {
  return (
    <div className={`nudge ${className ?? ''}`} style={style}>
      <p className="nudge__text">{children}</p>
      <div className="nudge__actions">
        {choices.map((c, i) => (
          <button key={c} type="button" className={`chip ${i === 0 ? 'chip--primary' : ''}`} onClick={() => onChoose?.(i)} tabIndex={onChoose ? undefined : -1}>
            {c}
          </button>
        ))}
        <button type="button" className="nudge__x" aria-label="Dismiss" onClick={onDismiss} tabIndex={onDismiss ? undefined : -1}>
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      {timer ? <span className="nudge__timer" style={{ animationDuration: `${timer}ms` }} aria-hidden="true" /> : null}
    </div>
  )
}

/** The approval bubble a helper shows before anything risky. */
export function ApprovalCard({ title, reason, seconds, onAllow, onDeny, className }: { title: string; reason: string; seconds?: number; onAllow?: () => void; onDeny?: () => void; className?: string }) {
  return (
    <div className={`approval ${className ?? ''}`} role="group" aria-label={title}>
      <p className="approval__title">{title}</p>
      <p className="approval__reason">{reason}</p>
      <div className="approval__actions">
        {seconds !== undefined && <span className="approval__timer">{seconds} s</span>}
        <button type="button" className="chip" onClick={onDeny} tabIndex={onDeny ? undefined : -1}>
          Decline
        </button>
        <button type="button" className="chip chip--primary" onClick={onAllow} tabIndex={onAllow ? undefined : -1}>
          Approve
        </button>
      </div>
    </div>
  )
}

/** A Figma frame label: the small name above a frame on the canvas. */
export function FrameLabel({ children, id }: { children: ReactNode; id?: string }) {
  return (
    <p className="frame-label" id={id}>
      <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
        <path d="M5 1.5v13M11 1.5v13M1.5 5h13M1.5 11h13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
      {children}
    </p>
  )
}
