import type { Metadata, Viewport } from 'next'
import { Figtree, Fredoka } from 'next/font/google'

import { Sky } from '@/components/Sky'
import { SITE_URL } from '@/lib/site'
import './globals.css'

// Downloaded at build time and served from this site: visitors never contact Google.
const display = Fredoka({ subsets: ['latin'], weight: ['500', '600'], variable: '--font-display', display: 'swap' })
const body = Figtree({ subsets: ['latin'], weight: ['400', '500', '600', '700'], variable: '--font-body', display: 'swap' })

const description = 'The desktop helper is back as a crew of friendly ghosts. Give one a task and it clicks and types in your real Mac apps while you watch. Anything risky waits for your OK.'

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: 'Klip: ghosts that use your Mac for you', template: '%s · Klip' },
  description,
  applicationName: 'Klip',
  openGraph: {
    type: 'website',
    siteName: 'Klip',
    title: 'Klip: back from the dead, now it does the work',
    description,
  },
  twitter: { card: 'summary_large_image', title: 'Klip', description },
}

export const viewport: Viewport = {
  themeColor: '#15131d',
  colorScheme: 'dark',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`}>
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <Sky />
        {children}
      </body>
    </html>
  )
}
