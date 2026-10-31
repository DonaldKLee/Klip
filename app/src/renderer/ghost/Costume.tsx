/**
 * Costume accessories, drawn to sit on the sticker-sheet ghost sprites.
 * Coordinates use the sprite's own 256 x 256 box: the head's crown is near (150, 6),
 * the eyes near y = 95, and the body's right edge near x = 248.
 * Each costume has a back layer (behind the sprite) and/or a front layer.
 */

import type { CostumeId } from '@shared/achievements'

const VIEW = '0 0 256 256'

function WitchHat() {
  return (
    <svg viewBox={VIEW} aria-hidden="true">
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
        <path d="M117 42 C 140 46, 168 46, 186 41 L 190 50 C 168 56, 138 56, 112 50 Z" fill="#fd925f" />
        {/* Brim */}
        <ellipse cx="151" cy="52" rx="58" ry="11" fill="#2f2664" />
        <ellipse cx="151" cy="49" rx="52" ry="7" fill="#4a3d93" />
      </g>
    </svg>
  )
}

function Bolts() {
  const bolt = (x: number, flip: boolean) => (
    <g transform={`translate(${x} 112) ${flip ? 'scale(-1 1)' : ''}`}>
      <rect x="0" y="-7" width="14" height="14" rx="3" fill="#8d87a8" />
      <rect x="12" y="-11" width="9" height="22" rx="3" fill="#b3aecb" />
      <rect x="14" y="-11" width="3" height="22" rx="1.5" fill="#d6d2e6" />
    </g>
  )
  return (
    <svg viewBox={VIEW} aria-hidden="true">
      {bolt(26, true)}
      {bolt(236, false)}
    </svg>
  )
}

/** Drawn behind the sprite: only the parts outside the ghost's outline show. */
function CapeBack() {
  return (
    <svg viewBox={VIEW} aria-hidden="true">
      <path d="M40 92 C 30 60, 70 42, 84 58 L 150 74 L 222 54 C 244 46, 262 76, 252 104 C 262 160, 252 214, 234 248 C 200 236, 120 240, 70 250 C 40 220, 24 150, 40 92 Z" fill="#2a2340" />
      <path d="M58 70 C 70 54, 84 58, 92 66 L 76 112 Z M234 60 C 246 66, 250 80, 246 96 L 218 82 Z" fill="#c2405a" />
    </svg>
  )
}

function CapeFront() {
  return (
    <svg viewBox={VIEW} aria-hidden="true">
      {/* Clasp at the throat */}
      <circle cx="176" cy="150" r="9" fill="#fdc36d" />
      <circle cx="176" cy="150" r="4" fill="#c2405a" />
    </svg>
  )
}

function Pumpkin() {
  return (
    <svg viewBox={VIEW} aria-hidden="true">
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
    </svg>
  )
}

export function CostumeLayer({ id, layer }: { id: CostumeId | null; layer: 'back' | 'front' }) {
  if (!id) return null
  if (layer === 'back') return id === 'cape' ? <CapeBack /> : null
  switch (id) {
    case 'witch-hat':
      return <WitchHat />
    case 'bolts':
      return <Bolts />
    case 'cape':
      return <CapeFront />
    case 'pumpkin':
      return <Pumpkin />
  }
}
