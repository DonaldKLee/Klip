/**
 * The Klip logo: the app icon beside the wordmark. The wordmark is the rounded strokes
 * app/scripts/klip-sprites.py draws (app/src/renderer/shared/KlipLogo.tsx), in units
 * where the letters stand 330 tall and the p's tail reaches 440. It takes the text color;
 * the i's dot is Klip's purple.
 */

import { BASE_PATH } from '@/lib/site'

export function Wordmark({ height, className }: { height: number; className?: string }) {
  return (
    <svg className={`wordmark ${className ?? ''}`} viewBox="0 0 770 440" height={(height * 440) / 330} aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="60" strokeLinecap="round" strokeLinejoin="round">
        <path d="M30 30V300M45 205L195 30M105 135L200 300" />
        <path d="M310 30V240A60 60 0 0 0 370 300" />
        <path d="M480 150V300" />
        <path d="M590 150V410" />
        <circle cx="665" cy="225" r="75" />
      </g>
      <circle cx="480" cy="45" r="36" fill="#9877ee" />
    </svg>
  )
}

/** Icon and wordmark, `size` px tall, read out as "Klip". */
export function Logo({ size }: { size: number }) {
  return (
    <span className="logo" role="img" aria-label="Klip">
      <img src={`${BASE_PATH}/klip/icon-256.png`} width={size} height={size} alt="" draggable={false} />
      <Wordmark height={Math.round(size * 0.6)} />
    </span>
  )
}
