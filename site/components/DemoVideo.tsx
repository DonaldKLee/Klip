'use client'

/**
 * The trailer spot. A click-to-play facade: we show the video's own thumbnail and a play
 * button, and only load YouTube's iframe once the visitor presses play. That keeps the page
 * fast and private (no YouTube cookies or scripts until asked, via youtube-nocookie.com).
 *
 * The video ID comes from lib/site.ts (YOUTUBE_ID / NEXT_PUBLIC_YOUTUBE_ID). When it isn't
 * set yet, this component renders nothing and page.tsx falls back to the live demo, so the
 * site never ships an empty player.
 */

import { useState } from 'react'

import { YOUTUBE_ID } from '@/lib/site'

export function DemoVideo() {
  const [playing, setPlaying] = useState(false)
  const id = YOUTUBE_ID.trim()
  if (!id) return null

  const poster = `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`
  const src = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&modestbranding=1`

  return (
    <div className="video">
      <div className="video__frame">
        {playing ? (
          <iframe
            className="video__player"
            src={src}
            title="Klip product trailer"
            allow="accelerated-sensors; autoplay; encrypted-media; fullscreen; picture-in-picture"
            allowFullScreen
          />
        ) : (
          <button type="button" className="video__play" onClick={() => setPlaying(true)} aria-label="Play the Klip trailer">
            <img className="video__poster" src={poster} alt="" loading="lazy" draggable={false} />
            <span className="video__scrim" aria-hidden="true" />
            <span className="video__btn" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="34" height="34">
                <path d="M8 5.5v13l11-6.5z" fill="currentColor" />
              </svg>
            </span>
            <span className="video__label">Watch the trailer · 2:50</span>
          </button>
        )}
      </div>
    </div>
  )
}
