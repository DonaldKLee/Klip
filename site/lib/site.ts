/** Facts the site states in more than one place. Change them here. */

export const VERSION = '0.1.0'
export const REPO_URL = 'https://github.com/DonaldKLee/Klip'
export const RELEASES_URL = `${REPO_URL}/releases`
export const ISSUES_URL = `${REPO_URL}/issues`
export const DMG_NAME = `Klip-${VERSION}-arm64.dmg`
/** GitHub serves the newest release's asset with this name. Upload the .dmg to a release under it. */
export const DOWNLOAD_URL = `${RELEASES_URL}/latest/download/${DMG_NAME}`
export const DMG_SIZE = '128 MB'
/** Where the site is hosted, for share previews. Set NEXT_PUBLIC_SITE_URL when you deploy. */
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:5310'
export const LEGAL_UPDATED = 'November 2, 2026'

export type LookId = 'mist' | 'frost' | 'ember' | 'moss' | 'dusk' | 'rose'

/** The six looks from the app, with the names the site's demo crew uses. */
export const CREW: readonly { look: LookId; name: string; hue: string }[] = [
  { look: 'frost', name: 'Wisp', hue: '#7ed5fc' },
  { look: 'moss', name: 'Bramble', hue: '#9eea90' },
  { look: 'ember', name: 'Cinder', hue: '#fdc36d' },
  { look: 'dusk', name: 'Hollow', hue: '#b996fb' },
  { look: 'rose', name: 'Pip', hue: '#f9a8c9' },
  { look: 'mist', name: 'Mallow', hue: '#c9b8fb' },
]

export type Badge = 'dot-cyan' | 'live' | 'dot-violet' | 'check' | 'pause' | 'ring-green' | 'alert'
