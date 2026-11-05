import Link from 'next/link'

import { Footer } from './Footer'
import { Klip } from './Klip'
import { TopBar } from './TopBar'
import { LEGAL_UPDATED, type LookId } from '@/lib/site'

type Props = { title: string; summary: string; look: LookId; children: React.ReactNode }

/** Shared frame for the Terms and Privacy pages: one plain reading frame on the canvas. */
export function LegalPage({ title, summary, look, children }: Props) {
  return (
    <>
      <TopBar links={false} />
      <main id="main" className="legal">
        <article className="frame legal__frame">
          <header className="legal__head">
            <Klip look={look} size={72} float />
            <h1 className="h2">{title}</h1>
            <p className="legal__updated">Last updated {LEGAL_UPDATED}</p>
            <p className="lead">{summary}</p>
          </header>
          <div className="prose">{children}</div>
          <p className="legal__back">
            <Link href="/">Back to Klip</Link>
          </p>
        </article>
      </main>
      <Footer />
    </>
  )
}
