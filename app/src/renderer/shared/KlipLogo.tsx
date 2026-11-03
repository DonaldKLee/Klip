/**
 * The Klip logo: the app icon beside the wordmark. The wordmark is the same rounded
 * strokes app/scripts/klip-sprites.py draws for the logo files, in units where the letters
 * stand 330 tall and the p's tail reaches 440. It takes the text color; the i's dot is
 * Klip's purple.
 */

import appIcon from '../assets/klip/app-icon.png'

const LETTERS = 330
const FULL = 440

/** "Klip", with its letters `height` px tall (the p's tail hangs below). */
export function Wordmark({ height }: { height: number }) {
  return (
    <svg className="wordmark" viewBox={`0 0 770 ${FULL}`} height={(height * FULL) / LETTERS} aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="60" strokeLinecap="round" strokeLinejoin="round">
        <path d="M30 30V300M45 205L195 30M105 135L200 300" />
        <path d="M310 30V240A60 60 0 0 0 370 300" />
        <path d="M480 150V300" />
        <path d="M590 150V410" />
        <circle cx="665" cy="225" r="75" />
      </g>
      <circle cx="480" cy="45" r="36" fill="var(--klip-dot)" />
    </svg>
  )
}

/** The icon and the wordmark, `size` px tall. Read out as "Klip". */
export function KlipLogo({ size }: { size: number }) {
  return (
    <span className="klip-logo" role="img" aria-label="Klip">
      <img src={appIcon} width={size} height={size} alt="" draggable={false} />
      <Wordmark height={Math.round(size * 0.62)} />
    </span>
  )
}
