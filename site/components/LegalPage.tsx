import Link from 'next/link'

import { Footer } from './Footer'
import { Ghost } from './Ghost'
import { MenuBar } from './MenuBar'
import { LEGAL_UPDATED } from '@/lib/site'
import type { LookId } from '@/lib/site'

type Props = { title: string; summary: string; look: LookId; children: React.ReactNode }

/** Shared frame for the Terms and Privacy pages: plain reading layout on the night sky. */
export function LegalPage({ title, summary, look, children }: Props) {
  return (
    <>
      <MenuBar links={false} />
      <main id="main" className="legal">
        <header className="legal__head">
          <Ghost look={look} size={64} />
          <h1 className="h1">{title}</h1>
          <p className="legal__updated">Last updated {LEGAL_UPDATED}</p>
          <p className="lead">{summary}</p>
        </header>
        <article className="prose">{children}</article>
        <p className="legal__back">
          <Link href="/">Back to Klip</Link>
        </p>
      </main>
      <Footer />
    </>
  )
}
