import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { ImageResponse } from 'next/og'

export const dynamic = 'force-static'
export const alt = 'Five Klips, small blob helpers with paperclip tails, under the words: It looks like you’re busy. Want a hand?'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

const CREW: { look: string; size: number; y: number }[] = [
  { look: 'frost', size: 150, y: 30 },
  { look: 'moss', size: 130, y: 50 },
  { look: 'dusk', size: 180, y: 0 },
  { look: 'ember', size: 130, y: 50 },
  { look: 'rose', size: 150, y: 30 },
]

/** The share image, drawn at build time from the app's own Klip sprites. */
export default async function OgImage() {
  const art = await Promise.all(CREW.map(async (g) => `data:image/png;base64,${(await readFile(join(process.cwd(), 'public/klip', `${g.look}.png`))).toString('base64')}`))

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          paddingTop: 70,
          backgroundColor: '#eeecf4',
          backgroundImage: 'radial-gradient(#cdc7dd 2px, transparent 2.5px)',
          backgroundSize: '32px 32px',
          color: '#1b1530',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ fontSize: 80, fontWeight: 800, lineHeight: 1.05, letterSpacing: -2 }}>It looks like you’re busy.</div>
        <div style={{ fontSize: 80, fontWeight: 800, lineHeight: 1.05, letterSpacing: -2, color: '#5236c9' }}>Want a hand?</div>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 20, marginTop: 44 }}>
          {CREW.map((g, i) => (
            <img key={g.look} src={art[i]} width={g.size} height={g.size} style={{ marginTop: g.y }} />
          ))}
        </div>
      </div>
    ),
    size,
  )
}
