/**
 * Klip drawn as layers instead of one sprite: the paperclip tail (so it can wave), the
 * body, then the eyes (so they can blink, follow the pointer and change expression). Same
 * shapes and colors as app/scripts/klip-sprites.py, in its 256 × 256 units, so costumes,
 * hair and mood effects (drawn on the measured geometry) sit exactly where they did.
 * Moods show in the eyes themselves: closed with rosy cheeks asleep, half-lidded when bored,
 * drooping when tired.
 */

import type { KlipEyes } from '@shared/ghost-state'
import type { LookId } from '@shared/ghosts'

/** Eyes for idle moods too, drawn in Klip's own shapes rather than as lids over open eyes. */
export type ArtEyes = KlipEyes | 'half' | 'droopy'

const INK = '#1b1530'
const EYE_X = [72, 126]
const EYE_Y = 124

const BODY: readonly [number, number, number, number, number][] = [
  [14, 70, 184, 200, 64],
  [14, 130, 184, 206, 12],
  [18, 170, 60, 232, 21],
  [72, 170, 122, 244, 25],
  [134, 170, 168, 224, 17],
]

/** Body and paperclip per look. The clip is amber, or violet on the amber look. */
const COLORS: Record<LookId, { body: string; clip: string }> = {
  mist: { body: '#cfc6f7', clip: '#f5b23e' },
  frost: { body: '#5db8f0', clip: '#f5b23e' },
  ember: { body: '#f5b23e', clip: '#7b5cf0' },
  moss: { body: '#6cc66a', clip: '#f5b23e' },
  dusk: { body: '#9877ee', clip: '#f5b23e' },
  rose: { body: '#ee7bb0', clip: '#f5b23e' },
}

/** The paperclip in its own units: outer loop on top, inner loop at the bottom. */
const CLIP = 'M0 340V70A70 70 0 0 1 140 70V400A46 46 0 0 1 48 400V150'

export function KlipArt({ look, eyes, className, feet = false }: { look: LookId; eyes: ArtEyes; className?: string; feet?: boolean }) {
  const { body, clip } = COLORS[look]
  return (
    <svg className={className} viewBox="0 0 256 256" aria-hidden="true">
      <g className="klip__tail">
        <g transform="translate(190 184) rotate(78) scale(0.21) translate(-70 -223)">
          <path d={CLIP} fill="none" stroke={clip} strokeWidth="40" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      </g>
      <g fill={body}>
        {BODY.map(([x0, y0, x1, y1, r], i) => {
          const rect = <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} rx={r} />
          // The three drips are its feet: sitting, they dangle and swing from where they join the body.
          return i >= 2 ? (
            <g key={`${x0}-${y0}`} className="klip__drip" data-swing={feet || undefined} data-drip={i - 2}>
              {rect}
            </g>
          ) : (
            <g key={`${x0}-${y0}`}>{rect}</g>
          )
        })}
      </g>
      {/* Rosy cheeks when it's happy. */}
      {(eyes === 'happy' || eyes === 'half') && (
        <g className="klip__blush" fill={look === 'rose' ? '#d83c78' : '#ff8fb8'} opacity={look === 'rose' ? 0.4 : 0.55}>
          <ellipse cx={EYE_X[0]! - 12} cy={EYE_Y + 30} rx="13" ry="7.5" />
          <ellipse cx={EYE_X[1]! + 12} cy={EYE_Y + 30} rx="13" ry="7.5" />
        </g>
      )}
      <g className="klip__eyes">
        {EYE_X.map((cx) => (
          <Eye key={cx} kind={eyes} cx={cx} cy={EYE_Y} />
        ))}
      </g>
    </svg>
  )
}

function Eye({ kind, cx, cy }: { kind: ArtEyes; cx: number; cy: number }) {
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
    case 'half': {
      // Relaxed, not cross: a rounded eye with the top lowered a little, no lash line, and a big glint.
      const lid = cy - 9
      return (
        <g>
          <path d={`M${cx - 14} ${lid + 3}Q${cx - 14} ${lid} ${cx - 11} ${lid}H${cx + 11}Q${cx + 14} ${lid} ${cx + 14} ${lid + 3}V${cy + 12}A14 14 0 0 1 ${cx - 14} ${cy + 12}Z`} fill={INK} />
          <rect x={cx + 1} y={lid + 5} width="8" height="8" rx="2" fill="#fff" />
        </g>
      )
    }
    case 'droopy': {
      const tilt = cx < 100 ? -9 : 9
      const lid = cy - 4
      return (
        <g transform={`rotate(${tilt} ${cx} ${cy})`}>
          <path d={`M${cx - 14} ${lid}V${cy + 12}A14 14 0 0 0 ${cx + 14} ${cy + 12}V${lid}Z`} fill={INK} />
          <rect x={cx + 2} y={lid + 4} width="7" height="7" rx="2" fill="#fff" />
          <path d={`M${cx - 18} ${lid}H${cx + 18}`} stroke={INK} strokeWidth="6" strokeLinecap="round" />
        </g>
      )
    }
    case 'happy':
      return <path d={`M${cx - 16.4} ${cy + 4.6}A17 17 0 0 1 ${cx + 16.4} ${cy + 4.6}`} fill="none" stroke={INK} strokeWidth="7" strokeLinecap="round" />
    case 'asleep':
      // Out cold and unbothered: a flat, heavy bar where the eye was.
      return <path d={`M${cx - 16} ${cy + 8}H${cx + 16}`} stroke={INK} strokeWidth="8" strokeLinecap="round" />
    case 'dizzy':
      return <path d={`M${cx - 12} ${cy - 12}L${cx + 12} ${cy + 12}M${cx - 12} ${cy + 12}L${cx + 12} ${cy - 12}`} stroke={INK} strokeWidth="7" strokeLinecap="round" />
  }
}
