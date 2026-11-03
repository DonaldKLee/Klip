'use client'

import Link from 'next/link'

import { clockFor, useNight } from '@/lib/night'
import { DOWNLOAD_URL } from '@/lib/site'

type Props = { links?: boolean }

/** The site's navigation, drawn as the Mac menu bar. Its clock is the night's progress. */
export function MenuBar({ links = true }: Props) {
  const t = useNight()
  const clock = clockFor(t)

  return (
    <header className="menubar">
      <nav className="menubar__inner" aria-label="Main">
        <Link href="/" className="menubar__brand">
          <img src="/ghosts/mist.png" alt="" width={22} height={22} />
          <span>Klip</span>
        </Link>
        {links && (
          <ul className="menubar__links">
            <li><a href="/#how">How it works</a></li>
            <li><a href="/#safety">Safety</a></li>
            <li><a href="/#crew">The crew</a></li>
            <li><a href="/#faq">FAQ</a></li>
          </ul>
        )}
        <div className="menubar__right">
          <a className="menubar__download" href={links ? '/#download' : DOWNLOAD_URL}>
            Download
          </a>
          <time className="menubar__clock" dateTime={clock.iso} aria-label={`${clock.day}, ${clock.time}`}>
            <span className="menubar__day">{clock.day}</span>
            <span>{clock.time}</span>
          </time>
        </div>
      </nav>
    </header>
  )
}
