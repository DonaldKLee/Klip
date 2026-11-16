import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * The stylesheets take every color from tokens.css (and the mascot's own palette in ghost.css).
 * glass.css defines the glass theme variables, so it is a token file too. A hex color anywhere
 * else is a color that will not follow the theme, so it fails here.
 */
const root = join(__dirname, '..', 'renderer')
const TOKEN_FILES = new Set(['tokens.css', 'glass.css', 'ghost.css'])

function cssFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? cssFiles(join(dir, e.name)) : e.name.endsWith('.css') ? [join(dir, e.name)] : []))
}
const files = cssFiles(root)
const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '')

describe('stylesheets use tokens', () => {
  it('has no hex color outside the token files', () => {
    const found: string[] = []
    for (const f of files) {
      if (TOKEN_FILES.has(f.split('/').at(-1)!)) continue
      strip(readFileSync(f, 'utf8')).split('\n').forEach((line, i) => {
        if (/#[0-9a-fA-F]{3,8}\b/.test(line)) found.push(`${f.slice(root.length + 1)}:${i + 1}: ${line.trim()}`)
      })
    }
    expect(found).toEqual([])
  })

  it('loads every panel style file, in one place', () => {
    const index = readFileSync(join(root, 'panel/panel.css'), 'utf8')
    const imported = [...index.matchAll(/@import '\.\/styles\/([^']+)'/g)].map((m) => m[1]!)
    const onDisk = readdirSync(join(root, 'panel/styles')).filter((n) => n.endsWith('.css')).sort()
    expect(imported).toEqual(onDisk)
  })

  it('keeps each panel style file under 800 lines', () => {
    for (const n of readdirSync(join(root, 'panel/styles'))) expect(readFileSync(join(root, 'panel/styles', n), 'utf8').split('\n').length, n).toBeLessThanOrEqual(800)
  })

  // Every `outline: none` needs a visible focus style on the same control or on the box around it.
  // Each entry is a selector that has one, with where. A new one fails until it is reviewed and added here.
  const REVIEWED = new Map<string, string>([
    ['.approval:focus', 'the same card has .approval:focus-visible'],
    ['.composer__input:focus', 'the whole composer shows .composer:focus-within'],
    ['.mded__input', 'the editor shows .mded:focus-within'],
    ['.aform__input:focus', 'border and ring change on focus'],
    ['.hpact:focus', 'the same box has .hpact:focus-visible'],
    ['.sstep__title', 'a heading focused by code only, and it has :focus-visible'],
    ['.qb__input:focus-visible', 'the quick bar is the focus context, like Spotlight; the caret marks the field'],
  ])
  it('has no unreviewed outline: none', () => {
    const unreviewed: string[] = []
    for (const f of files) {
      for (const m of strip(readFileSync(f, 'utf8')).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        if (!/outline:\s*(none|0)\b/.test(m[2]!)) continue
        const selector = m[1]!.trim().replace(/\s+/g, ' ')
        if (!REVIEWED.has(selector)) unreviewed.push(`${f.slice(root.length + 1)}: ${selector}`)
      }
    }
    expect(unreviewed).toEqual([])
  })
})
