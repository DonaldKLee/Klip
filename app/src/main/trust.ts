/** Which pages may call Klip's IPC: only its own three, and nothing else (security hygiene, requirement 4). */
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

export const PAGES = ['panel', 'overlay', 'quickbar'] as const

/** A page URL without its query or hash (the panel uses `#` in development). */
export function pageOf(url: string): string {
  const cut = url.search(/[?#]/)
  return cut < 0 ? url : url.slice(0, cut)
}

/** The exact page URLs a window may load: files under `rendererDir` in a build, the dev server in development. */
export function allowedPages(rendererDir: string, devUrl?: string): Set<string> {
  const out = new Set<string>()
  for (const p of PAGES) {
    out.add(pathToFileURL(join(rendererDir, `${p}.html`)).href)
    if (devUrl) out.add(`${devUrl.replace(/\/+$/, '')}/${p}.html`)
  }
  return out
}

export function isTrustedUrl(url: string | undefined, allowed: ReadonlySet<string>): boolean {
  return typeof url === 'string' && allowed.has(pageOf(url))
}

/** Which kind of window a page URL is, for choosing what snapshot to send it. Unknown pages get the panel's (everything). */
export function kindFromUrl(url: string | undefined): 'overlay' | 'quickbar' | 'panel' {
  const page = pageOf(url ?? '')
  if (page.endsWith('/overlay.html')) return 'overlay'
  if (page.endsWith('/quickbar.html')) return 'quickbar'
  return 'panel'
}
