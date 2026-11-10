/**
 * Mood overlays, drawn in the sprite's own 256 × 256 coordinates (like costumes), so they
 * scale with Klip and sit on its measured eyes (mascot-geometry.ts).
 *
 * - energetic: sparkles by the head
 * - ok: nothing
 * - exhausted: drawn as ok (Ghost.tsx); a tired face is a downer, so low energy is text only
 * - bored: half-closed eyelids
 *
 * The "…" thought bubble isn't a mood: it shows only while the agent is working on something
 * and hasn't said anything yet (`busy`), so it always means "running".
 * - sleeping: closed eyes and sharp z's drifting up
 *
 * Eyelids are drawn only where the eyes were measured well (`eyes.lids`). Every mood is
 * also said in text next to the helper.
 */

import type { Mood } from '@shared/usage'
import type { Eye, MascotGeometry } from './mascot-geometry'

const LASH = '#2a2238'

/** One eyelid: skin covering the top `cover` of the eye, with a lash line at its edge. */
function Lid({ e, cover, droop, tilt, skin, id }: { e: Eye; cover: number; droop: number; tilt: number; skin: string; id: string }) {
  // A little larger than the eye, so no dark rim shows around the lid.
  const rx = e.w / 2 + 1.5
  const ry = e.h / 2 + 1.5
  const edge = e.y - ry + cover * 2 * ry
  return (
    <g transform={`rotate(${tilt + droop} ${e.x} ${e.y})`}>
      <clipPath id={id}>
        <ellipse cx={e.x} cy={e.y} rx={rx} ry={ry} />
      </clipPath>
      <g clipPath={`url(#${id})`}>
        <rect x={e.x - rx - 1} y={e.y - ry - 1} width={rx * 2 + 2} height={edge - (e.y - ry) + 1} fill={skin} />
      </g>
      {cover >= 0.98 ? (
        // Closed: a flat line where the eye was.
        <path d={`M ${e.x - rx * 0.8} ${e.y + ry * 0.2} H ${e.x + rx * 0.8}`} fill="none" stroke={LASH} strokeWidth={Math.max(2, e.w * 0.14)} strokeLinecap="round" />
      ) : (
        <line x1={e.x - rx * Math.sqrt(Math.max(0, 1 - ((edge - e.y) / ry) ** 2))} y1={edge} x2={e.x + rx * Math.sqrt(Math.max(0, 1 - ((edge - e.y) / ry) ** 2))} y2={edge} stroke={LASH} strokeWidth={Math.max(1.8, e.w * 0.1)} strokeLinecap="round" clipPath={`url(#${id})`} />
      )}
    </g>
  )
}

const LIDS: Partial<Record<Mood, { cover: number; droop: number }>> = {
  bored: { cover: 0.5, droop: 0 },
  exhausted: { cover: 0.62, droop: 9 },
  sleeping: { cover: 1, droop: 0 },
}

let uid = 0

/** An italic Z, k wide and tall, top-left at (x, y): the top bar leans right. */
function zPath(x: number, y: number, k: number): string {
  const s = k * 0.3
  return `M${x + s} ${y}h${k}L${x} ${y + k}h${k}`
}

/** Eyelids: drawn over the sprite, under hair and costumes. */
export function MoodLids({ mood, g }: { mood: Mood | null | undefined; g: MascotGeometry }) {
  const lid = mood ? LIDS[mood] : undefined
  if (!lid || !g.eyes.lids) return null
  const id = `lid${++uid}`
  return (
    <svg viewBox="0 0 256 256" className="mood mood--lids" aria-hidden="true">
      {/* The outer corners droop: left eye turns one way, right the other. */}
      <Lid e={g.eyes.l} cover={lid.cover} droop={-lid.droop} tilt={g.face.tilt} skin={g.eyes.skin} id={`${id}l`} />
      <Lid e={g.eyes.r} cover={lid.cover} droop={lid.droop} tilt={g.face.tilt} skin={g.eyes.skin} id={`${id}r`} />
    </svg>
  )
}

function Sparkle({ x, y, r, delay }: { x: number; y: number; r: number; delay: number }) {
  const k = r * 0.28
  return (
    <path
      className="mood__sparkle"
      style={{ animationDelay: `${delay}s`, transformOrigin: `${x}px ${y}px` }}
      d={`M ${x} ${y - r} Q ${x + k} ${y - k} ${x + r} ${y} Q ${x + k} ${y + k} ${x} ${y + r} Q ${x - k} ${y + k} ${x - r} ${y} Q ${x - k} ${y - k} ${x} ${y - r} Z`}
      fill="#ffd84d"
      stroke="#f0a400"
      strokeWidth={1.5}
      strokeLinejoin="round"
    />
  )
}

/** A cartoon sweat drop: the tip at (x, y), the round end below it. */
function SweatDrop({ x, y, size: d }: { x: number; y: number; size: number }) {
  return (
    <path
      className="mood__drop"
      d={`M ${x} ${y} Q ${x + d * 0.5} ${y + d * 0.7} ${x + d * 0.5} ${y + d * 1.05} A ${d * 0.5} ${d * 0.5} 0 1 1 ${x - d * 0.5} ${y + d * 1.05} Q ${x - d * 0.5} ${y + d * 0.7} ${x} ${y} Z`}
      fill="#9bdcff"
      stroke="#2f86c9"
      strokeWidth={2}
      strokeLinejoin="round"
    />
  )
}

/** A small sweat drop on the face, at the temple beside the outer eye, sized from the eye. */
function FaceDrop({ g }: { g: MascotGeometry }) {
  const eye = g.eyes.r.x >= g.eyes.l.x ? g.eyes.r : g.eyes.l
  const d = Math.max(10, eye.h * 0.45)
  // Just past the eye's outer edge, kept inside the head.
  const x = Math.min(eye.x + eye.w / 2 + d * 0.7, g.sides.r - d * 0.6)
  return <SweatDrop x={x} y={eye.y - eye.h * 0.55} size={d} />
}

/** Effects around the helper: over everything, and allowed outside the sprite box. */
export function MoodEffects({ mood, g, leaving = false, busy = false }: { mood: Mood | null | undefined; g: MascotGeometry; leaving?: boolean; busy?: boolean }) {
  if (!busy && (!mood || mood === 'ok' || mood === 'bored')) return null
  const { head, face } = g
  const right = head.x + head.w / 2
  const left = head.x - head.w / 2
  // Sized from the head, so effects read at the size of the whole helper.
  const unit = Math.max(70, Math.min(110, head.w * 0.7))
  return (
    <svg viewBox="0 0 256 256" className="mood mood--fx" data-mood={mood} data-leaving={leaving || undefined} aria-hidden="true">
      {mood === 'energetic' && (
        <>
          <Sparkle x={right + unit * 0.1} y={head.top + unit * 0.3} r={unit * 0.36} delay={0} />
          <Sparkle x={left - unit * 0.12} y={head.top + unit * 0.7} r={unit * 0.26} delay={0.5} />
          <Sparkle x={right + unit * 0.42} y={head.top + unit * 1.0} r={unit * 0.2} delay={1} />
        </>
      )}
      {mood === 'exhausted' && <FaceDrop g={g} />}
      {busy && (
        <g className="mood__dots">
          {/* A thought bubble: … */}
          <rect x={right - unit * 0.25} y={head.top - unit * 0.12} width={unit * 1.05} height={unit * 0.5} rx={unit * 0.25} fill="#ffffff" stroke={LASH} strokeWidth={3} />
          {[0, 1, 2].map((i) => (
            <circle key={i} cx={right - unit * 0.02 + i * unit * 0.29} cy={head.top + unit * 0.13} r={unit * 0.08} fill={LASH} style={{ animationDelay: `${i * 0.35}s` }} />
          ))}
        </g>
      )}
      {mood === 'sleeping' && (
        <>
          {/* Sharp, slanted z's with square ends, drifting up and away. */}
          {[0, 1, 2].map((i) => {
            const k = unit * (0.22 + i * 0.08)
            const x = right - unit * 0.05 + i * unit * 0.36
            const y = head.top + unit * 0.2 - i * unit * 0.42
            const d = zPath(x, y, k)
            return (
              <g key={i} className="mood__z" style={{ animationDelay: `${i * 0.7}s`, transformOrigin: `${x}px ${y}px` }}>
                <path d={d} fill="none" stroke="#ffffff" strokeWidth={k * 0.42} strokeLinecap="square" strokeLinejoin="miter" />
                <path d={d} fill="none" stroke={LASH} strokeWidth={k * 0.22} strokeLinecap="square" strokeLinejoin="miter" />
              </g>
            )
          })}
        </>
      )}
    </svg>
  )
}
