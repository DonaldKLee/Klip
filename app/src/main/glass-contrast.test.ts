import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Spec 06, requirement 2: the panel stays readable when it is not the active window, which is
 * when macOS turns the blur behind it flat and the desktop shows through. A capture of the
 * window does not include that backdrop, so this works it out: the canvas (--surface-0, which
 * is partly transparent) is laid over a white and a black desktop, for every agent tint, and the
 * text tokens are measured against both results.
 */
type RGBA = [number, number, number, number]
const css = readFileSync(join(__dirname, '../renderer/styles/glass.css'), 'utf8')
const LOOKS = ['#e4dcfb', '#7ed5fc', '#fdc36d', '#aff6a3', '#c8a8fb', '#f9a8c9']

function hex(h: string): RGBA {
  const n = h.replace('#', '')
  return [parseInt(n.slice(0, 2), 16), parseInt(n.slice(2, 4), 16), parseInt(n.slice(4, 6), 16), 1]
}
function color(v: string, tint: string): RGBA {
  v = v.trim()
  if (v.startsWith('#')) return hex(v)
  const rgb = v.match(/^rgb\((\d+) (\d+) (\d+)(?: \/ ([\d.]+))?\)$/)
  if (rgb) return [+rgb[1]!, +rgb[2]!, +rgb[3]!, rgb[4] ? +rgb[4] : 1]
  const mix = v.match(/^color-mix\(in srgb, var\(--tint\) ([\d.]+)%, (.+)\)$/)
  if (mix) {
    // CSS color-mix in srgb: premultiply, interpolate, un-premultiply.
    const p = +mix[1]! / 100
    const a = hex(tint)
    const b = color(mix[2]!, tint)
    const alpha = a[3] * p + b[3] * (1 - p)
    const ch = (i: number) => (a[i]! * a[3] * p + b[i]! * b[3] * (1 - p)) / alpha
    return [ch(0), ch(1), ch(2), alpha]
  }
  throw new Error(`can't read ${v}`)
}
function over(top: RGBA, under: RGBA): RGBA {
  const a = top[3]
  return [top[0] * a + under[0] * (1 - a), top[1] * a + under[1] * (1 - a), top[2] * a + under[2] * (1 - a), 1]
}
function luminance([r, g, b]: RGBA): number {
  const f = (c: number) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}
function contrast(a: RGBA, b: RGBA): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}
function tokens(block: string): Record<string, string> {
  return Object.fromEntries([...block.matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]))
}

const dark = tokens(css.slice(0, css.indexOf('@media (prefers-color-scheme: light)')))
const light = { ...dark, ...tokens(css.slice(css.indexOf('@media (prefers-color-scheme: light)'), css.indexOf('@property'))) }
const WHITE: RGBA = [255, 255, 255, 1]
const BLACK: RGBA = [0, 0, 0, 1]

describe.each([
  ['dark', dark],
  ['light', light],
])('the %s panel over any desktop', (_name, t) => {
  for (const tint of LOOKS) {
    const canvases = [over(color(t['surface-0']!, tint), WHITE), over(color(t['surface-0']!, tint), BLACK)]
    for (const role of ['text-1', 'text-2', 'text-3']) {
      it(`${role} holds 4.5:1 on the canvas, tint ${tint}, over white and black`, () => {
        const ratios = canvases.map((bg) => contrast(over(color(t[role]!, tint), bg), bg))
        for (const r of ratios) expect(r).toBeGreaterThanOrEqual(4.5)
      })
    }
    it(`the desktop moves body-text contrast by at most 0.5, tint ${tint}`, () => {
      const [w, b] = canvases.map((bg) => contrast(over(color(t['text-2']!, tint), bg), bg))
      expect(Math.abs(w! - b!)).toBeLessThanOrEqual(0.5)
    })
  }
})
