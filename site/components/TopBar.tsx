import Link from 'next/link'

import { Logo } from './Brand'
import { Klip } from './Klip'
import { BASE_PATH, CREW, DOWNLOAD_URL, DMG_NAME, LOOKS } from '@/lib/site'

/**
 * The site's navigation, drawn as a shared file's header: the logo, the sections, and
 * the faces of who's "in the file" (the crew), then the main action.
 */
export function TopBar({ links = true }: { links?: boolean }) {
  return (
    <header className="topbar">
      <nav className="topbar__inner" aria-label="Main">
        <Link href="/" className="topbar__brand">
          <Logo size={30} />
        </Link>
        {links && (
          <ul className="topbar__links">
            <li><a href={`${BASE_PATH}/#how`}>How it helps</a></li>
            <li><a href={`${BASE_PATH}/#watch`}>Watch it work</a></li>
            <li><a href={`${BASE_PATH}/#tools`}>What it does</a></li>
            <li><a href={`${BASE_PATH}/#clippy`}>Then and now</a></li>
            <li><a href={`${BASE_PATH}/#crew`}>The crew</a></li>
            <li><a href={`${BASE_PATH}/#safety`}>Safety</a></li>
            <li><a href={`${BASE_PATH}/#faq`}>FAQ</a></li>
          </ul>
        )}
        <div className="topbar__right">
          <ul className="facepile" aria-label="The crew on this page">
            {CREW.slice(0, 5).map((c) => (
              <li key={c.name} className="facepile__face" style={{ '--c': LOOKS[c.look].body } as React.CSSProperties} title={c.name}>
                <Klip look={c.look} size={30} gaze={false} />
                <span className="sr-only">{c.name}</span>
              </li>
            ))}
          </ul>
          <a className="btn btn--primary btn--small btn--download" href={links ? `${BASE_PATH}/#download` : DOWNLOAD_URL} download={links ? undefined : DMG_NAME}>
            Download
          </a>
        </div>
      </nav>
    </header>
  )
}
