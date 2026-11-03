import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

import { ImageResponse } from 'next/og'

export const dynamic = 'force-static'
export const alt = 'Five friendly ghosts floating in a night sky under the words: Back from the dead. Now it does the work.'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

const GHOSTS: { look: string; size: number; flip?: boolean; y: number }[] = [
  { look: 'frost', size: 150, y: 20 },
  { look: 'moss', size: 128, y: 44 },
  { look: 'ember', size: 172, y: 0, flip: true },
  { look: 'dusk', size: 128, y: 40, flip: true },
  { look: 'rose', size: 120, y: 52, flip: true },
]

/** The share image, drawn at build time from the same ghost art the app uses. */
export default async function OgImage() {
  const art = await Promise.all(GHOSTS.map(async (g) => `data:image/png;base64,${(await readFile(join(process.cwd(), 'public/ghosts', `${g.look}.png`))).toString('base64')}`))

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          paddingTop: 64,
          background: 'radial-gradient(90% 60% at 50% 115%, #8a4a4a 0%, rgba(58,37,70,0) 70%), linear-gradient(180deg, #1b1630 0%, #3a2546 100%)',
          color: '#f3f0fb',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ fontSize: 34, color: '#c4bdd9', letterSpacing: 1 }}>Klip</div>
        <div style={{ marginTop: 14, fontSize: 76, fontWeight: 700, lineHeight: 1.05 }}>Back from the dead.</div>
        <div style={{ fontSize: 76, fontWeight: 700, lineHeight: 1.05, color: '#fdb27f' }}>Now it does the work.</div>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 28, marginTop: 40 }}>
          {GHOSTS.map((g, i) => (
            <img key={g.look} src={art[i]} width={g.size} height={g.size} style={g.flip ? { marginTop: g.y, transform: 'scaleX(-1)' } : { marginTop: g.y }} />
          ))}
        </div>
      </div>
    ),
    size,
  )
}
