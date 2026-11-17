/**
 * Costume accessories, copied from app/src/renderer/ghost/Costume.tsx. Each is drawn once, on the original Kiro ghost in its 256 x 256
 * box, and moved onto Klip through Klip's anchors (mascot-geometry.ts, generated from
 * the sprites), so a hat sits on Klip's head. Each costume has a back layer (behind the
 * sprite) and/or a front layer. Hair sits between the sprite and the costume, so hats
 * go on over it.
 */

import type { CostumeId, HairId } from '@/lib/site'
import { REFERENCE_GEOMETRY, type MascotGeometry } from './geometry'

const VIEW = '0 0 256 256'

/** The art below is drawn on the original Kiro ghost. Each piece is moved onto Klip by anchor. */
const REF = REFERENCE_GEOMETRY

type Anchor = 'head' | 'face' | 'neck' | 'hand'

/**
 * Maps a point on the reference ghost onto the same part of mascot `g`: hats follow the
 * top of the head and scale with its width, shades follow the eyes, scarves the neck,
 * and so on. Tilt follows the line between the eyes.
 */
export function anchorTransform(kind: Anchor, g: MascotGeometry, tune: Tune = {}): string {
  const tilt = (g.face.tilt - REF.face.tilt).toFixed(2)
  const dx = tune.dx ?? 0
  const dy = tune.dy ?? 0
  const t = tune.k ?? 1
  switch (kind) {
    case 'head': {
      const k = ((g.head.w / REF.head.w) * t).toFixed(4)
      return `translate(${g.head.x + dx} ${g.head.y + dy}) rotate(${tilt}) scale(${k}) translate(${-REF.head.x} ${-REF.head.y})`
    }
    case 'face': {
      const k = ((g.face.span / REF.face.span) * t).toFixed(4)
      return `translate(${g.face.x + dx} ${g.face.y + dy}) rotate(${tilt}) scale(${k}) translate(${-REF.face.x} ${-REF.face.y})`
    }
    case 'neck': {
      const k = (Math.min(1.3, g.neck.w / REF.neck.w) * t).toFixed(4)
      return `translate(${g.neck.x + dx} ${g.neck.y + dy}) scale(${k}) translate(${-REF.neck.x} ${-REF.neck.y})`
    }
    case 'hand':
      return `translate(${g.hand.x - REF.hand.x + dx} ${g.hand.y - REF.hand.y + dy})`
  }
}

/** A hand-tuned nudge on top of the anchors: shift in sprite units, and extra scale. */
interface Tune {
  dx?: number
  dy?: number
  k?: number
}

/**
 * Adjustments for Klip, checked by eye on the contact sheet (#contact in dev builds).
 * The art is drawn on the ghost's round dome; Klip's flatter head needs hats and hair
 * lifted onto its top edge. Its neck is measured across the paperclip tail, so neck
 * pieces move back to the middle of the body (and shrink to its width, except the cape,
 * which has to stay wider than Klip to show).
 */
const TUNE: Partial<Record<CostumeId | HairId, Tune>> = {
  'bow-tie': { dx: -28, k: 0.76 },
  scarf: { dx: -28, k: 0.76 },
  cape: { dx: -28 },
  'witch-hat': { dy: -22, k: 1.05 },
  'baseball-cap': { dy: 6, dx: -8 },
  mustache: { dy: 24, k: 0.75 },
  'santa-hat': { dy: -8, dx: -4 },
  antlers: { dy: 14, k: 1.05 },
  'xmas-lights': { dx: -28, k: 0.76 },
  laptop: { k: 1.1, dx: -4 },
  shades: { k: 1.2 },
  'middle-part': { dy: -24, k: 0.92 },
  quiff: { dy: -16 },
  'curly-bob': { dy: -20, k: 0.9 },
  'space-buns': { dy: -16 },
  mohawk: { dy: -6 },
  'long-waves': { dy: -24, k: 0.78 },
}

const COSTUME_ANCHOR: Record<CostumeId, Anchor> = {
  'witch-hat': 'head',
  'top-hat': 'head',
  horns: 'head',
  halo: 'head',
  crown: 'head',
  headphones: 'head',
  shades: 'face',
  'bow-tie': 'neck',
  scarf: 'neck',
  cape: 'neck',
  bolts: 'neck',
  pumpkin: 'hand',
  'baseball-cap': 'head',
  mustache: 'face',
  laptop: 'hand',
  'santa-hat': 'head',
  antlers: 'head',
  'candy-cane': 'hand',
  'xmas-lights': 'neck',
  'lab-coat': 'neck',
  suit: 'neck',
}

function WitchHat({ t }: { t: string }) {
  return (
    <svg viewBox={VIEW} aria-hidden="true">
      <g transform={t}>
      <defs>
        <linearGradient id="hat-cone" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#5a4aa8" />
          <stop offset="1" stopColor="#3a2f78" />
        </linearGradient>
      </defs>
      <g transform="rotate(8 150 40)">
        {/* Cone, with the tip bent over */}
        <path d="M112 50 C 128 34, 138 2, 168 -14 C 176 -18, 190 -14, 186 -6 C 176 -6, 168 6, 170 22 L 190 50 Z" fill="url(#hat-cone)" />
        {/* Band */}
        <path d="M117 42 C 140 46, 168 46, 186 41 L 190 50 C 168 56, 138 56, 112 50 Z" fill="#f5b23e" />
        {/* Brim */}
        <ellipse cx="151" cy="52" rx="58" ry="11" fill="#2f2664" />
        <ellipse cx="151" cy="49" rx="52" ry="7" fill="#4a3d93" />
      </g>
      </g>
    </svg>
  )
}

function Bolts({ g }: { g: MascotGeometry }) {
  const r = REF.sides
  const bolt = (x: number, flip: boolean) => (
    <g transform={`translate(${x} ${g.sides.y + (112 - r.y)}) ${flip ? 'scale(-1 1)' : ''}`}>
      <rect x="0" y="-7" width="14" height="14" rx="3" fill="#8d87a8" />
      <rect x="12" y="-11" width="9" height="22" rx="3" fill="#b3aecb" />
      <rect x="14" y="-11" width="3" height="22" rx="1.5" fill="#d6d2e6" />
    </g>
  )
  return (
    <svg viewBox={VIEW} aria-hidden="true">
      {bolt(g.sides.l + (26 - r.l), true)}
      {bolt(g.sides.r + (236 - r.r), false)}
    </svg>
  )
}

/** Drawn behind the sprite: only the parts outside the ghost's outline show. */
function CapeBack({ t }: { t: string }) {
  return (
    <svg viewBox={VIEW} aria-hidden="true">
      <g transform={t}>
      <path d="M40 92 C 30 60, 70 42, 84 58 L 150 74 L 222 54 C 244 46, 262 76, 252 104 C 262 160, 252 214, 234 248 C 200 236, 120 240, 70 250 C 40 220, 24 150, 40 92 Z" fill="#2a2340" />
      <path d="M58 70 C 70 54, 84 58, 92 66 L 76 112 Z M234 60 C 246 66, 250 80, 246 96 L 218 82 Z" fill="#c2405a" />
      </g>
    </svg>
  )
}

function CapeFront({ t }: { t: string }) {
  return (
    <svg viewBox={VIEW} aria-hidden="true">
      <g transform={t}>
      {/* Clasp at the throat */}
      <circle cx="176" cy="150" r="9" fill="#fdc36d" />
      <circle cx="176" cy="150" r="4" fill="#c2405a" />
      </g>
    </svg>
  )
}

function Pumpkin({ t }: { t: string }) {
  return (
    <svg viewBox={VIEW} aria-hidden="true">
      <g transform={t}>
      {/* Handle */}
      <path d="M176 168 C 176 136, 236 136, 236 168" fill="none" stroke="#3a2f52" strokeWidth="6" strokeLinecap="round" />
      {/* Body with ridges */}
      <ellipse cx="206" cy="196" rx="38" ry="32" fill="#f07d3f" />
      <ellipse cx="206" cy="196" rx="22" ry="32" fill="#fd925f" />
      <ellipse cx="206" cy="196" rx="8" ry="31" fill="#ffa877" />
      <rect x="201" y="160" width="10" height="9" rx="3" fill="#3f8f5a" />
      {/* Face */}
      <path d="M190 188 l 7 -8 l 7 8 Z M210 188 l 7 -8 l 7 8 Z" fill="#3a2230" />
      <path d="M188 203 C 198 214, 216 214, 226 203 C 216 208, 198 208, 188 203 Z" fill="#3a2230" />
      </g>
    </svg>
  )
}

function BowTie({ t }: { t: string }) {
  return (
    <svg viewBox={VIEW} aria-hidden="true">
      <g transform={t}>
      <g transform="translate(178 152) rotate(-6)">
        <path d="M0 0 L -24 -14 C -30 -10, -30 10, -24 14 Z" fill="#e2475f" />
        <path d="M0 0 L 24 -14 C 30 -10, 30 10, 24 14 Z" fill="#e2475f" />
        <path d="M-20 -8 L -6 -2 M -20 8 L -6 2 M 20 -8 L 6 -2 M 20 8 L 6 2" stroke="#b8304a" strokeWidth="2.5" strokeLinecap="round" />
        <rect x="-7" y="-8" width="14" height="16" rx="5" fill="#c23552" />
      </g>
      </g>
    </svg>
  )
}

function Scarf({ t }: { t: string }) {
  return (
    <svg viewBox={VIEW} aria-hidden="true">
      <g transform={t}>
      {/* Band across the body, then a tail with fringe hanging at the back */}
      <path d="M22 138 C 80 156, 180 160, 252 136 L 254 160 C 182 186, 80 182, 24 162 Z" fill="#4fc27a" />
      <path d="M22 142 C 80 160, 180 164, 252 140" fill="none" stroke="#f7f5ee" strokeWidth="5" strokeDasharray="10 12" opacity="0.85" />
      <path d="M58 166 L 46 224 L 74 228 L 82 170 Z" fill="#43a868" />
      <path d="M48 214 L 74 218" stroke="#f7f5ee" strokeWidth="5" opacity="0.85" />
      <path d="M48 228 l -2 10 M 56 229 l -1 10 M 64 230 l 0 10 M 72 230 l 1 10" stroke="#43a868" strokeWidth="3.5" strokeLinecap="round" />
      </g>
    </svg>
  )
}

function Shades({ t }: { t: string }) {
  return (
    <svg viewBox={VIEW} aria-hidden="true">
      <g transform={t}>
      <g transform="rotate(-11 176 92)">
        <path d="M118 84 L 236 84" stroke="#1d1b2b" strokeWidth="6" strokeLinecap="round" />
        <rect x="126" y="80" width="46" height="34" rx="12" fill="#1d1b2b" />
        <rect x="182" y="80" width="44" height="32" rx="12" fill="#1d1b2b" />
        <path d="M134 88 L 146 88 M 190 88 L 202 88" stroke="#8fd8ff" strokeWidth="4" strokeLinecap="round" opacity="0.8" />
      </g>
      </g>
    </svg>
  )
}

function Headphones({ t }: { t: string }) {
  return (
    <svg viewBox={VIEW} aria-hidden="true">
      <g transform={t}>
      <path d="M44 92 C 34 10, 120 -16, 168 -10 C 222 -4, 256 34, 246 84" fill="none" stroke="#3a3550" strokeWidth="12" strokeLinecap="round" />
      <path d="M44 92 C 34 10, 120 -16, 168 -10 C 222 -4, 256 34, 246 84" fill="none" stroke="#5c5578" strokeWidth="4" strokeLinecap="round" />
      <rect x="26" y="70" width="34" height="50" rx="14" fill="#f5b23e" />
      <rect x="34" y="78" width="18" height="34" rx="8" fill="#ffb48a" />
      <rect x="230" y="62" width="30" height="46" rx="13" fill="#f5b23e" />
      <rect x="236" y="70" width="16" height="30" rx="7" fill="#ffb48a" />
      </g>
    </svg>
  )
}

function TopHat({ t }: { t: string }) {
  return (
    <svg viewBox={VIEW} aria-hidden="true">
      <g transform={t}>
      <g transform="rotate(6 152 20)">
        <ellipse cx="152" cy="22" rx="60" ry="12" fill="#1f1c2c" />
        <path d="M114 20 L 118 -54 C 132 -60, 172 -60, 186 -54 L 190 20 Z" fill="#2b2740" />
        <path d="M116 -8 L 188 -8 L 189 8 L 115 8 Z" fill="#9877ee" />
        <ellipse cx="152" cy="-55" rx="34" ry="7" fill="#3a3552" />
      </g>
      </g>
    </svg>
  )
}

function Horns({ t }: { t: string }) {
  const horn = (x: number, tilt: number) => (
    <g transform={`translate(${x} 24) rotate(${tilt})`}>
      <path d="M-14 6 C -14 -16, -6 -34, 8 -44 C 2 -28, 6 -10, 14 6 Z" fill="#e2475f" />
      <path d="M-6 2 C -6 -12, -2 -26, 6 -36" fill="none" stroke="#ff7a8f" strokeWidth="3" strokeLinecap="round" />
    </g>
  )
  return (
    <svg viewBox={VIEW} aria-hidden="true">
      <g transform={t}>
      {horn(108, -14)}
      {horn(200, 12)}
      </g>
    </svg>
  )
}

function Halo({ t }: { t: string }) {
  return (
    <svg viewBox={VIEW} aria-hidden="true">
      <g transform={t}>
      <ellipse cx="156" cy="-16" rx="50" ry="12" fill="none" stroke="#ffe7a3" strokeWidth="12" opacity="0.45" />
      <ellipse cx="156" cy="-16" rx="50" ry="12" fill="none" stroke="#fdc36d" strokeWidth="6" />
      </g>
    </svg>
  )
}

function Crown({ t }: { t: string }) {
  return (
    <svg viewBox={VIEW} aria-hidden="true">
      <g transform={t}>
      <g transform="rotate(6 152 10)">
        <path d="M108 26 L 104 -22 L 128 0 L 152 -32 L 176 0 L 200 -22 L 196 26 Z" fill="#fdc36d" />
        <path d="M108 26 L 196 26 L 197 14 L 107 14 Z" fill="#f0a93c" />
        <circle cx="104" cy="-24" r="6" fill="#fdc36d" />
        <circle cx="152" cy="-34" r="7" fill="#fdc36d" />
        <circle cx="200" cy="-24" r="6" fill="#fdc36d" />
        <circle cx="130" cy="20" r="5" fill="#e2475f" />
        <circle cx="152" cy="20" r="6" fill="#5db8f0" />
        <circle cx="174" cy="20" r="5" fill="#4fc27a" />
      </g>
      </g>
    </svg>
  )
}


function BaseballCap({ t }: { t: string }) {
  return (
    <svg viewBox={VIEW} aria-hidden="true">
      <g transform={t}>
      <g transform="rotate(5 152 20)">
        {/* Brim, pointing the way Klip faces */}
        <path d="M184 30 C 220 24, 258 30, 270 46 C 244 52, 208 50, 182 46 Z" fill="#2c4f9e" />
        <path d="M190 34 C 218 30, 248 34, 262 42" fill="none" stroke="#5b86d6" strokeWidth="3" strokeLinecap="round" />
        {/* Crown */}
        <path d="M98 44 C 94 -4, 130 -24, 158 -22 C 196 -20, 218 12, 214 46 C 180 54, 130 54, 98 44 Z" fill="#4a7bd8" />
        <path d="M158 -22 C 150 4, 150 30, 156 50 M 158 -22 C 176 2, 184 28, 182 50" fill="none" stroke="#3a64b4" strokeWidth="3" strokeLinecap="round" />
        <circle cx="158" cy="-22" r="6" fill="#2c4f9e" />
        {/* Patch on the front */}
        <circle cx="196" cy="22" r="10" fill="#f7f5ee" />
        <path d="M191 22 L 195 26 L 202 17" fill="none" stroke="#e2475f" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      </g>
    </svg>
  )
}

function Mustache({ t }: { t: string }) {
  return (
    <svg viewBox={VIEW} aria-hidden="true">
      <g transform={t}>
      <g transform="rotate(-9 176 130)">
        <path d="M176 120 C 164 106, 138 108, 124 124 C 120 130, 126 136, 134 132 C 146 126, 156 130, 166 140 C 172 136, 180 136, 186 140 C 196 130, 206 126, 218 132 C 226 136, 232 130, 228 124 C 214 108, 188 106, 176 120 Z" fill="#2a2236" />
        <path d="M140 118 C 152 114, 164 116, 172 122 M 184 122 C 192 116, 204 114, 214 118" fill="none" stroke="#5a4c70" strokeWidth="3" strokeLinecap="round" />
      </g>
      </g>
    </svg>
  )
}

function Laptop({ t }: { t: string }) {
  return (
    <svg viewBox={VIEW} aria-hidden="true">
      <g transform={t}>
      <g transform="rotate(-6 206 200)">
        {/* Screen */}
        <rect x="168" y="156" width="78" height="52" rx="7" fill="#c9c6d8" />
        <rect x="174" y="162" width="66" height="40" rx="4" fill="#2b2740" />
        <path d="M180 172 h 26 M 180 180 h 40 M 180 188 h 18 M 204 188 h 24" stroke="#8fd8ff" strokeWidth="3.5" strokeLinecap="round" />
        <path d="M184 196 h 14" stroke="#fdc36d" strokeWidth="3.5" strokeLinecap="round" />
        {/* Base */}
        <path d="M158 208 L 256 208 L 250 220 C 248 223, 246 224, 243 224 L 171 224 C 168 224, 166 223, 164 220 Z" fill="#aaa6c0" />
        <rect x="196" y="208" width="22" height="4" rx="2" fill="#8a86a2" />
      </g>
      </g>
    </svg>
  )
}

function SantaHat({ t }: { t: string }) {
  return (
    <svg viewBox={VIEW} aria-hidden="true">
      <g transform={t}>
      <g transform="rotate(6 152 30)">
        <path d="M98 46 C 102 6, 128 -26, 168 -34 C 192 -38, 220 -26, 234 -2 C 214 -14, 196 -8, 192 8 C 196 24, 208 36, 210 48 Z" fill="#d8394f" />
        <path d="M120 -6 C 134 -18, 150 -26, 168 -28" fill="none" stroke="#f0677b" strokeWidth="4" strokeLinecap="round" />
        <circle cx="236" cy="2" r="15" fill="#f7f5ee" />
        <circle cx="231" cy="-3" r="5" fill="#ffffff" />
        <path d="M92 40 C 130 54, 182 56, 218 42 C 224 50, 224 60, 216 64 C 182 74, 130 72, 94 58 C 86 54, 86 44, 92 40 Z" fill="#f7f5ee" />
        <path d="M108 58 C 140 66, 180 66, 208 58" fill="none" stroke="#e1def0" strokeWidth="3" strokeLinecap="round" />
      </g>
      </g>
    </svg>
  )
}

function Antlers({ t }: { t: string }) {
  const antler = (flip: boolean) => (
    <g transform={flip ? 'translate(304 0) scale(-1 1)' : undefined} fill="none" stroke="#8a5a3a" strokeLinecap="round" strokeLinejoin="round">
      <path d="M116 26 C 106 6, 100 -14, 106 -38" strokeWidth="8" />
      <path d="M104 -10 C 92 -14, 84 -24, 82 -34" strokeWidth="6" />
      <path d="M106 -30 C 118 -34, 124 -44, 124 -54" strokeWidth="6" />
      <path d="M108 -26 C 100 -40, 94 -50, 94 -60" strokeWidth="6" />
      <path d="M116 26 C 106 6, 100 -14, 106 -38" stroke="#b07a52" strokeWidth="2.5" />
    </g>
  )
  return (
    <svg viewBox={VIEW} aria-hidden="true">
      <g transform={t}>
        {antler(false)}
        {antler(true)}
      </g>
    </svg>
  )
}

function CandyCane({ t }: { t: string }) {
  return (
    <svg viewBox={VIEW} aria-hidden="true">
      <g transform={t}>
      <g transform="rotate(8 206 200)">
        <path d="M206 244 L 206 178 C 206 152, 244 152, 244 180" fill="none" stroke="#f7f5ee" strokeWidth="14" strokeLinecap="round" />
        <path d="M206 244 L 206 178 C 206 152, 244 152, 244 180" fill="none" stroke="#e2475f" strokeWidth="14" strokeDasharray="7 9" />
        <path d="M200 240 L 200 180 C 200 158, 214 152, 224 152" fill="none" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" opacity="0.7" />
      </g>
      </g>
    </svg>
  )
}

function XmasLights({ t }: { t: string }) {
  const colors = ['#e2475f', '#fdc36d', '#5db8f0', '#4fc27a']
  const bulbs: [number, number][] = [[44, 150], [78, 160], [112, 166], [146, 169], [180, 168], [214, 162], [244, 150]]
  return (
    <svg viewBox={VIEW} aria-hidden="true">
      <g transform={t}>
      <path d="M22 140 C 80 160, 180 164, 254 140" fill="none" stroke="#2f6b46" strokeWidth="4" strokeLinecap="round" />
      {bulbs.map(([x, y], i) => (
        <g key={i}>
          <rect x={x - 3} y={y - 12} width="6" height="8" rx="2" fill="#2f6b46" />
          <circle cx={x} cy={y + 2} r="13" fill={colors[i % 4]} opacity="0.25" />
          <ellipse cx={x} cy={y + 3} rx="7" ry="9" fill={colors[i % 4]} />
          <ellipse cx={x - 2} cy={y} rx="2" ry="3" fill="#ffffff" opacity="0.75" />
        </g>
      ))}
      </g>
    </svg>
  )
}

/**
 * A coat over Klip's body: lab coat (white) or suit (navy, shirt and tie). Klip is drawn in
 * these same 256 units (KlipArt.tsx), so the coat is drawn straight on its body, not moved
 * by an anchor: body x 14 to 184, chest at y 150, feet from y 170 down.
 */
function Coat({ suit }: { suit: boolean }) {
  const cloth = suit ? '#2f3552' : '#f4f3fa'
  const edge = suit ? '#1d2138' : '#cdc9e2'
  const lapel = suit ? '#3d4568' : '#ffffff'
  return (
    <svg viewBox={VIEW} aria-hidden="true">
      <path d="M18 152 C 64 164, 136 164, 182 150 L 184 212 C 146 224, 58 224, 16 212 Z" fill={cloth} stroke={edge} strokeWidth="3" strokeLinejoin="round" />
      {suit && <path d="M86 156 L 100 210 L 114 156 C 106 164, 94 164, 84 158 Z" fill="#f7f5ee" />}
      {suit && <path d="M94 160 L 106 160 L 109 172 L 100 212 L 91 172 Z" fill="#e2475f" />}
      <path d="M82 156 L 98 212 L 84 216 L 58 160 Z" fill={lapel} stroke={edge} strokeWidth="3" strokeLinejoin="round" />
      <path d="M118 156 L 102 212 L 116 216 L 142 158 Z" fill={lapel} stroke={edge} strokeWidth="3" strokeLinejoin="round" />
      {suit ? (
        <>
          <path d="M34 190 L 56 188" stroke="#f7f5ee" strokeWidth="5" strokeLinecap="round" />
          <circle cx="100" cy="214" r="3" fill="#fdc36d" />
        </>
      ) : (
        <>
          <rect x="26" y="184" width="28" height="26" rx="5" fill="#ffffff" stroke={edge} strokeWidth="3" />
          <rect x="42" y="172" width="5" height="18" rx="2.5" fill="#5db8f0" />
          <rect x="33" y="175" width="5" height="15" rx="2.5" fill="#e2475f" />
          <circle cx="100" cy="186" r="3" fill={edge} />
        </>
      )}
    </svg>
  )
}

export function CostumeLayer({ id, layer, g }: { id: CostumeId | null; layer: 'back' | 'front'; g: MascotGeometry }) {
  if (!id) return null
  const t = anchorTransform(COSTUME_ANCHOR[id], g, TUNE[id])
  if (layer === 'back') return id === 'cape' ? <CapeBack t={t} /> : null
  switch (id) {
    case 'witch-hat':
      return <WitchHat t={t} />
    case 'bolts':
      return <Bolts g={g} />
    case 'cape':
      return <CapeFront t={t} />
    case 'pumpkin':
      return <Pumpkin t={t} />
    case 'bow-tie':
      return <BowTie t={t} />
    case 'scarf':
      return <Scarf t={t} />
    case 'shades':
      return <Shades t={t} />
    case 'headphones':
      return <Headphones t={t} />
    case 'top-hat':
      return <TopHat t={t} />
    case 'horns':
      return <Horns t={t} />
    case 'halo':
      return <Halo t={t} />
    case 'crown':
      return <Crown t={t} />
    case 'baseball-cap':
      return <BaseballCap t={t} />
    case 'mustache':
      return <Mustache t={t} />
    case 'laptop':
      return <Laptop t={t} />
    case 'santa-hat':
      return <SantaHat t={t} />
    case 'antlers':
      return <Antlers t={t} />
    case 'candy-cane':
      return <CandyCane t={t} />
    case 'xmas-lights':
      return <XmasLights t={t} />
    case 'lab-coat':
      return <Coat suit={false} />
    case 'suit':
      return <Coat suit />
  }
}

// ---- Hair -------------------------------------------------------------------
// The head's top edge runs roughly (50, 70) → (150, 4) → (248, 60). The ghost faces
// right, so fringes fall over the right half, above the eyes (y ≈ 70).

const HAIR = '#4a3328'
const HAIR_LIGHT = '#6e4c3b'

function MiddlePart({ t }: { t: string }) {
  return (
    <svg viewBox={VIEW} aria-hidden="true">
      <g transform={t}>
      <path d="M46 96 C 34 34, 92 -4, 152 -2 C 214 0, 258 34, 250 92 C 244 70, 230 52, 210 44 C 194 38, 180 28, 172 16 C 164 30, 148 42, 124 46 C 96 50, 66 66, 46 96 Z" fill={HAIR} />
      <path d="M172 16 C 168 6, 160 2, 150 2" fill="none" stroke={HAIR_LIGHT} strokeWidth="4" strokeLinecap="round" />
      <path d="M86 30 C 110 16, 134 12, 156 12 M 196 22 C 214 28, 232 42, 240 58" fill="none" stroke={HAIR_LIGHT} strokeWidth="4" strokeLinecap="round" opacity="0.8" />
      </g>
    </svg>
  )
}

function Quiff({ t }: { t: string }) {
  return (
    <svg viewBox={VIEW} aria-hidden="true">
      <g transform={t}>
      <path d="M50 70 C 50 30, 96 6, 140 4 C 160 -24, 210 -34, 238 -6 C 222 -12, 206 -8, 200 4 C 228 10, 252 34, 250 64 C 230 40, 190 30, 150 32 C 110 34, 70 48, 50 70 Z" fill={HAIR} />
      <path d="M150 0 C 170 -20, 200 -24, 222 -12 M 120 16 C 140 8, 170 8, 200 14" fill="none" stroke={HAIR_LIGHT} strokeWidth="4" strokeLinecap="round" />
      </g>
    </svg>
  )
}

function CurlyBob({ t }: { t: string }) {
  const curls: [number, number, number][] = [
    [50, 96, 20], [44, 122, 18], [54, 70, 22], [72, 44, 24], [100, 22, 25], [132, 8, 25], [164, 4, 25], [196, 12, 24], [224, 28, 22], [244, 52, 20], [252, 78, 16], [118, 36, 18], [150, 30, 18], [182, 34, 17], [208, 48, 15],
  ]
  return (
    <svg viewBox={VIEW} aria-hidden="true">
      <g transform={t}>
      {curls.map(([cx, cy, r], i) => (
        <circle key={i} cx={cx} cy={cy} r={r} fill={i % 3 === 0 ? HAIR_LIGHT : HAIR} />
      ))}
      </g>
    </svg>
  )
}

function SpaceBuns({ t }: { t: string }) {
  return (
    <svg viewBox={VIEW} aria-hidden="true">
      <g transform={t}>
      <circle cx="96" cy="8" r="28" fill={HAIR} />
      <circle cx="214" cy="6" r="26" fill={HAIR} />
      <path d="M82 0 C 90 -10, 104 -12, 112 -4 M 200 -2 C 208 -12, 222 -12, 230 -4" fill="none" stroke={HAIR_LIGHT} strokeWidth="4" strokeLinecap="round" />
      <path d="M52 70 C 58 30, 104 6, 152 6 C 200 6, 246 30, 248 66 C 230 44, 200 34, 152 34 C 110 34, 72 46, 52 70 Z" fill={HAIR} />
      <path d="M190 34 C 200 42, 206 52, 206 62 M 214 38 C 224 48, 228 58, 226 68" fill="none" stroke={HAIR} strokeWidth="6" strokeLinecap="round" />
      </g>
    </svg>
  )
}

function Mohawk({ t }: { t: string }) {
  return (
    <svg viewBox={VIEW} aria-hidden="true">
      <g transform={t}>
      <path d="M70 44 L 72 2 L 96 26 L 106 -22 L 128 14 L 146 -36 L 160 8 L 182 -30 L 190 12 L 216 -12 L 214 22 L 238 10 L 232 40 C 190 22, 120 22, 70 44 Z" fill="#e2475f" />
      <path d="M106 -10 L 112 16 M 146 -24 L 148 12 M 182 -18 L 182 14" stroke="#ff8aa0" strokeWidth="4" strokeLinecap="round" />
      </g>
    </svg>
  )
}

function LongWavesBack({ t }: { t: string }) {
  return (
    <svg viewBox={VIEW} aria-hidden="true">
      <g transform={t}>
      <path d="M60 30 C 10 70, 30 120, 8 160 C -6 190, 20 220, 6 250 L 70 250 C 60 220, 80 190, 66 160 C 56 130, 76 100, 70 60 Z" fill={HAIR} />
      <path d="M236 30 C 268 60, 248 100, 262 130 L 240 140 C 236 110, 250 80, 226 50 Z" fill={HAIR} />
      <path d="M30 120 C 20 150, 40 180, 24 214" fill="none" stroke={HAIR_LIGHT} strokeWidth="4" strokeLinecap="round" />
      </g>
    </svg>
  )
}

function LongWavesFront({ t }: { t: string }) {
  return (
    <svg viewBox={VIEW} aria-hidden="true">
      <g transform={t}>
      <path d="M44 100 C 30 36, 90 -2, 150 -2 C 212 -2, 256 30, 252 96 C 244 66, 226 46, 200 40 C 170 34, 150 20, 140 10 C 132 30, 112 44, 92 50 C 70 58, 54 76, 44 100 Z" fill={HAIR} />
      <path d="M100 24 C 120 14, 140 10, 160 10 M 190 18 C 214 24, 236 42, 244 64" fill="none" stroke={HAIR_LIGHT} strokeWidth="4" strokeLinecap="round" />
      </g>
    </svg>
  )
}


function MiddlePerm({ t }: { t: string }) {
  // Curtains parted in the middle, in tight curls that spring out at the sides.
  const curls: [number, number, number, boolean][] = [
    [150, 4, 20, false], [124, 8, 22, true], [176, 8, 22, true], [98, 20, 23, false], [202, 20, 23, false], [74, 40, 22, true], [226, 40, 22, true],
    [56, 62, 21, false], [244, 62, 21, false], [46, 86, 18, true], [252, 84, 17, true], [48, 108, 14, false], [248, 104, 13, false],
    [128, 30, 18, false], [172, 30, 18, false], [102, 44, 17, true], [198, 44, 17, true], [80, 64, 15, false], [222, 62, 15, false],
  ]
  return (
    <svg viewBox={VIEW} aria-hidden="true">
      <g transform={t}>
      {curls.map(([cx, cy, r, light], i) => (
        <circle key={i} cx={cx} cy={cy} r={r} fill={light ? HAIR_LIGHT : HAIR} />
      ))}
      {/* The part */}
      <path d="M150 -10 C 148 6, 150 20, 154 34" fill="none" stroke="#2c1d16" strokeWidth="4" strokeLinecap="round" />
      </g>
    </svg>
  )
}

const AFRO_CLOUD: [number, number, number][] = [
  [150, -10, 52], [96, 0, 46], [204, 0, 46], [60, 30, 42], [240, 30, 42], [42, 72, 34], [258, 72, 34], [118, -26, 38], [182, -26, 38], [150, 20, 56],
]

function AfroBack({ t }: { t: string }) {
  return (
    <svg viewBox={VIEW} aria-hidden="true">
      <g transform={t}>
      {AFRO_CLOUD.map(([cx, cy, r], i) => (
        <circle key={i} cx={cx} cy={cy} r={r} fill={HAIR} />
      ))}
      <path d="M96 -40 C 120 -58, 160 -60, 196 -44 M 40 20 C 30 40, 30 60, 38 82" fill="none" stroke={HAIR_LIGHT} strokeWidth="5" strokeLinecap="round" opacity="0.8" />
      </g>
    </svg>
  )
}

function AfroFront({ t }: { t: string }) {
  // The hairline over the forehead: scalloped, so it reads as curls and not as a cap.
  return (
    <svg viewBox={VIEW} aria-hidden="true">
      <g transform={t}>
      <path d="M44 74 C 40 24, 90 -6, 150 -6 C 210 -6, 260 24, 254 74 C 248 56, 238 50, 228 54 C 222 46, 210 46, 204 54 C 196 44, 182 44, 176 54 C 168 44, 152 44, 148 54 C 140 44, 124 44, 118 54 C 110 44, 96 46, 90 54 C 80 48, 68 52, 60 62 C 54 60, 48 64, 44 74 Z" fill={HAIR} />
      <circle cx="86" cy="14" r="9" fill={HAIR_LIGHT} />
      <circle cx="132" cy="2" r="9" fill={HAIR_LIGHT} />
      <circle cx="184" cy="6" r="9" fill={HAIR_LIGHT} />
      <circle cx="226" cy="26" r="8" fill={HAIR_LIGHT} />
      </g>
    </svg>
  )
}

function Sprout({ t }: { t: string }) {
  return (
    <svg viewBox={VIEW} aria-hidden="true">
      <g transform={t}>
      {/* Stem and two leaves */}
      <path d="M150 8 C 148 -8, 152 -22, 150 -36" fill="none" stroke="#3f9a52" strokeWidth="7" strokeLinecap="round" />
      <path d="M150 -30 C 130 -58, 92 -56, 80 -40 C 96 -22, 132 -18, 150 -30 Z" fill="#58c26a" />
      <path d="M150 -30 C 168 -66, 206 -70, 224 -54 C 212 -32, 176 -22, 150 -30 Z" fill="#4fb860" />
      <path d="M144 -32 C 128 -40, 108 -42, 92 -42 M 156 -34 C 174 -48, 194 -56, 212 -56" fill="none" stroke="#2f7d43" strokeWidth="3" strokeLinecap="round" />
      {/* A mound of soil on the head */}
      <path d="M104 24 C 112 2, 130 -2, 150 -2 C 172 -2, 190 4, 198 24 C 170 30, 130 30, 104 24 Z" fill="#6b4a36" />
      <path d="M126 12 h 6 M 160 8 h 8 M 144 20 h 5" stroke="#4a3328" strokeWidth="3" strokeLinecap="round" />
      </g>
    </svg>
  )
}

export function HairLayer({ id, layer, g }: { id: HairId | null; layer: 'back' | 'front'; g: MascotGeometry }) {
  if (!id) return null
  const t = anchorTransform('head', g, TUNE[id])
  if (layer === 'back') return id === 'long-waves' ? <LongWavesBack t={t} /> : id === 'afro' ? <AfroBack t={t} /> : null
  switch (id) {
    case 'middle-part':
      return <MiddlePart t={t} />
    case 'quiff':
      return <Quiff t={t} />
    case 'curly-bob':
      return <CurlyBob t={t} />
    case 'space-buns':
      return <SpaceBuns t={t} />
    case 'mohawk':
      return <Mohawk t={t} />
    case 'long-waves':
      return <LongWavesFront t={t} />
    case 'middle-perm':
      return <MiddlePerm t={t} />
    case 'afro':
      return <AfroFront t={t} />
    case 'sprout':
      return <Sprout t={t} />
  }
}
