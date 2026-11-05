'use client'

import { useEffect, useState } from 'react'

import { DMG_NAME, DMG_SIZE, DOWNLOAD_URL } from '@/lib/site'

type Props = { size?: 'm' | 'l'; note?: boolean }

/** Downloads the macOS app. Shows that the download started, since the browser may not. */
export function DownloadButton({ size = 'm', note = true }: Props) {
  const [started, setStarted] = useState(false)

  useEffect(() => {
    if (!started) return
    const id = setTimeout(() => setStarted(false), 6000)
    return () => clearTimeout(id)
  }, [started])

  return (
    <div className={`download download--${size}`}>
      <a className="btn btn--primary btn--download" href={DOWNLOAD_URL} download={DMG_NAME} onClick={() => setStarted(true)} aria-describedby={note ? 'download-note' : undefined}>
        {started ? <Spinner /> : <AppleIcon />}
        <span>{started ? 'Downloading…' : 'Download for Mac'}</span>
      </a>
      {note && (
        <p className="download__note" id="download-note" aria-live="polite">
          {started ? 'Check your Downloads folder. Then open the .dmg and drag Klip to Applications.' : `Apple silicon · macOS 14 or later · ${DMG_SIZE} · Free`}
        </p>
      )}
    </div>
  )
}

function AppleIcon() {
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
      <path
        fill="currentColor"
        d="M13.6 10.6c0-1.9 1.6-2.8 1.6-2.9-.9-1.3-2.3-1.5-2.8-1.5-1.2-.1-2.3.7-2.9.7-.6 0-1.5-.7-2.5-.7-1.3 0-2.5.8-3.2 1.9-1.4 2.4-.4 5.9 1 7.8.6.9 1.4 2 2.4 1.9 1 0 1.3-.6 2.5-.6s1.5.6 2.5.6 1.7-1 2.3-1.9c.7-1.1 1-2.1 1-2.2 0 0-2-.8-1.9-3.1zM11.7 4.9c.5-.7.9-1.6.8-2.5-.8 0-1.7.5-2.3 1.2-.5.6-.9 1.5-.8 2.4.9.1 1.7-.4 2.3-1.1z"
      />
    </svg>
  )
}

function Spinner() {
  return (
    <svg className="spinner" viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
      <circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2.2" />
      <path d="M10 3a7 7 0 0 1 7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  )
}
