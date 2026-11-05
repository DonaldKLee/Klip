/**
 * Klip, drawn as layers instead of one sprite: the paperclip tail (so it can wag and
 * wave), the body, the eyes (so they can blink, look and change expression), then hair
 * and costume on top. Same shapes as app/scripts/klip-sprites.py, in its 256 x 256 units,
 * so the app's costume art (lib/klip/costume.tsx) sits where it does in the app.
 */

import type { CSSProperties } from 'react'

import { CostumeLayer, HairLayer } from '@/lib/klip/costume'
import { KLIP_GEOMETRY } from '@/lib/klip/geometry'
import { LOOKS, type CostumeId, type HairId, type LookId } from '@/lib/site'

export type Eyes = 'open' | 'wide' | 'happy' | 'blink' | 'asleep' | 'dizzy'
export type Mark = 'alert' | 'sleep' | null

const INK = '#1b1530'
const EYE_X = [72, 126]
const EYE_Y = 124

const BODY: [number, number, number, number, number][] = [
  [14, 70, 184, 200, 64],
  [14, 130, 184, 206, 12],
  [18, 170, 60, 232, 21],
  [72, 170, 122, 244, 25],
  [134, 170, 168, 224, 17],
]

/** The paperclip in its own units: outer loop on top, inner loop at the bottom. */
const CLIP = 'M0 340V70A70 70 0 0 1 140 70V400A46 46 0 0 1 48 400V150'

type Props = {
  look: LookId
  size: number
  eyes?: Eyes
  mark?: Mark
  costume?: CostumeId | null
  hair?: HairId | null
  /** Wags the tail, which reads as a wave. */
  wave?: boolean
  /** Bobs up and down. */
  float?: boolean
  /** Faces left. */
  flip?: boolean
  /** Eyes follow the pointer (components/Gaze.tsx moves them). */
  gaze?: boolean
  className?: string
  style?: CSSProperties
  /** Spoken name; Klip is decorative without one. */
  label?: string
}

export function Klip({ look, size, eyes = 'open', mark = null, costume = null, hair = null, wave, float, flip, gaze = true, className, style, label }: Props) {
  const { body, clip } = LOOKS[look]
  const g = KLIP_GEOMETRY
  return (
    <span
      className={`klip ${className ?? ''}`}
      data-wave={wave || undefined}
      data-float={float || undefined}
      data-flip={flip || undefined}
      data-gaze={gaze && (eyes === 'open' || eyes === 'wide') ? '' : undefined}
      style={{ width: size, height: size, '--body': body, '--clip': clip, ...style } as CSSProperties}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <svg className="klip__svg" viewBox="0 0 256 256" width={size} height={size}>
        <g className="klip__pose">
          <CostumeLayer id={costume} layer="back" g={g} />
          <HairLayer id={hair} layer="back" g={g} />
          <g className="klip__tail">
            <g transform="translate(190 184) rotate(78) scale(0.21) translate(-70 -223)">
              <path d={CLIP} fill="none" stroke={clip} strokeWidth="40" strokeLinecap="round" strokeLinejoin="round" />
            </g>
          </g>
          <g fill={body}>
            {BODY.map(([x0, y0, x1, y1, r]) => (
              <rect key={`${x0}-${y0}`} x={x0} y={y0} width={x1 - x0} height={y1 - y0} rx={r} />
            ))}
          </g>
          {/* Rosy cheeks when it's asleep or happy. */}
          {(eyes === 'asleep' || eyes === 'happy') && (
            <g fill={look === 'rose' ? '#d83c78' : '#ff8fb8'} opacity={look === 'rose' ? 0.4 : 0.55}>
              <ellipse cx={EYE_X[0] - 12} cy={EYE_Y + 30} rx="13" ry="7.5" />
              <ellipse cx={EYE_X[1] + 12} cy={EYE_Y + 30} rx="13" ry="7.5" />
            </g>
          )}
          <g className="klip__eyes">{EYE_X.map((cx) => <Eye key={cx} kind={eyes} cx={cx} cy={EYE_Y} />)}</g>
          {mark && <MarkArt mark={mark} />}
          <HairLayer id={hair} layer="front" g={g} />
          <CostumeLayer id={costume} layer="front" g={g} />
        </g>
      </svg>
    </span>
  )
}

function Eye({ kind, cx, cy }: { kind: Eyes; cx: number; cy: number }) {
  switch (kind) {
    case 'open':
    case 'wide': {
      const [w, h] = kind === 'wide' ? [16, 30] : [14, 26]
      return (
        <g className="klip__eye" style={{ transformOrigin: `${cx}px ${cy}px` }}>
          <rect x={cx - w} y={cy - h} width={w * 2} height={h * 2} rx={w} fill={INK} />
          <rect x={cx + 1} y={cy - h + 6} width="8" height="8" rx="2" fill="#fff" />
        </g>
      )
    }
    case 'blink':
      return <rect x={cx - 15} y={cy + 6} width="30" height="8" rx="4" fill={INK} />
    case 'happy':
      return <path d={`M${cx - 16.4} ${cy + 4.6}A17 17 0 0 1 ${cx + 16.4} ${cy + 4.6}`} fill="none" stroke={INK} strokeWidth="7" strokeLinecap="round" />
    case 'asleep':
      // Closed and content: a soft curve with a lash at the outer corner.
      return (
        <g fill="none" stroke={INK} strokeWidth="6.5" strokeLinecap="round">
          <path d={`M${cx - 15} ${cy + 4}Q${cx} ${cy + 18} ${cx + 15} ${cy + 4}`} />
          <path d={cx < 100 ? `M${cx - 13} ${cy + 7}L${cx - 20} ${cy + 12}` : `M${cx + 13} ${cy + 7}L${cx + 20} ${cy + 12}`} strokeWidth="4.5" />
        </g>
      )
    case 'dizzy':
      return <path d={`M${cx - 12} ${cy - 12}L${cx + 12} ${cy + 12}M${cx - 12} ${cy + 12}L${cx + 12} ${cy - 12}`} stroke={INK} strokeWidth="7" strokeLinecap="round" />
  }
}

function MarkArt({ mark }: { mark: NonNullable<Mark> }) {
  if (mark === 'alert') {
    return (
      <g className="klip__mark" fill={INK}>
        <rect x="214" y="40" width="10" height="36" rx="5" />
        <circle cx="219" cy="88" r="6" />
      </g>
    )
  }
  // Asleep: a snore bubble by the cheek, and rounded z's drifting up.
  return (
    <>
      <circle className="klip__snore" cx="156" cy="164" r="15" />
      <g className="klip__zz" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M190 74h14l-14 14h14M212 40h22l-22 22h22" stroke="#fff" strokeWidth="10" />
        <path d="M190 74h14l-14 14h14M212 40h22l-22 22h22" stroke={INK} strokeWidth="5" />
      </g>
    </>
  )
}
