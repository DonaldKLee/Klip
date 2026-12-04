import type { Metadata, Viewport } from 'next'
import { M_PLUS_Rounded_1c } from 'next/font/google'

import { Loader } from '@/components/Loader'
import { SITE_URL } from '@/lib/site'
import './globals.css'

// Downloaded at build time and served from this site: visitors never contact Google.
// Rounded and heavy like Klip's wordmark and the app's SF Pro Rounded headings.
const display = M_PLUS_Rounded_1c({ subsets: ['latin'], weight: ['500', '700', '800'], variable: '--font-display', display: 'swap' })

const description = 'Clippy is back, and this time it does the work. Little agents offer help, then click and type in your real Mac apps while you watch. Anything risky waits for your OK.'

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: 'Klip: the desktop helper, back and actually useful', template: '%s · Klip' },
  description,
  applicationName: 'Klip',
  openGraph: {
    type: 'website',
    siteName: 'Klip',
    title: 'Klip: it looks like you’re busy. Want a hand?',
    description,
  },
  twitter: { card: 'summary_large_image', title: 'Klip', description },
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#eeecf4' },
    { media: '(prefers-color-scheme: dark)', color: '#15121f' },
  ],
  colorScheme: 'light dark',
}

const CONTRACT = `<!--
THESIS: Klip's site is a shared design canvas the Klips are working in, like collaborators in Figma: they move, select, comment, nudge and do the demo task in front of you. Refuses the hero-plus-feature-grid SaaS page.
OWN-WORLD: light dotted canvas (dark at night), white rounded frames with small frame labels, drenched frames in Klip's look colors (dusk violet, amber), chunky buttons with a pressed edge, the app's own name tags, nudges and approval bubbles, multiplayer cursors in look colors, layered SVG Klips.
STORY: the visitor sees a helper notice, offer, do the task and ask before submitting; learns it's Clippy done right; dresses one up; presses Esc to take control back; downloads.
FIRST VIEWPORT: file-style top bar with the crew facepile and Download; left, "It looks like you're busy. Want a hand?" with a selection box on "busy", lead, Download; right, the live expense demo.
FORM: brief-pinned multiplayer canvas (user named Figma, OpenClaw, Duolingo); no roll.
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
-->`

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={display.variable}>
      <body>
        <div hidden dangerouslySetInnerHTML={{ __html: CONTRACT }} />
        <a className="skip" href="#main">
          Skip to content
        </a>
        <Loader />
        {children}
      </body>
    </html>
  )
}
