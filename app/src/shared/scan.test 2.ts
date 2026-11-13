import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { MAX_SCAN_LABEL, anyScanning, parseScan, regionCenter, scanPosition, type ScanState } from './scan'
import { parseInbound } from './protocol'

const region = fc.record({ x: fc.integer({ min: -2000, max: 4000 }), y: fc.integer({ min: -2000, max: 4000 }), width: fc.integer({ min: 40, max: 3000 }), height: fc.integer({ min: 40, max: 2000 }) })
const scanArb: fc.Arbitrary<ScanState> = fc.record({ region, fraction: fc.option(fc.double({ min: 0, max: 1, noNaN: true })), label: fc.option(fc.constant('page 1 of 3')) })

describe('parseScan', () => {
  it('accepts a region with optional progress and a label', () => {
    expect(parseScan({ region: { x: 1, y: 2, width: 300, height: 200 }, fraction: 0.5, label: 'page 2 of 4' })).toEqual({ region: { x: 1, y: 2, width: 300, height: 200 }, fraction: 0.5, label: 'page 2 of 4' })
    expect(parseScan({ region: { x: 1, y: 2, width: 300, height: 200 } })).toEqual({ region: { x: 1, y: 2, width: 300, height: 200 }, fraction: null, label: null })
  })

  it('rejects anything malformed whole (property)', () => {
    for (const bad of [null, 5, [], {}, { region: null }, { region: { x: 1, y: 2, width: 0, height: 5 } }, { region: { x: 'a', y: 2, width: 3, height: 5 } }, { region: { x: 1, y: 2, width: 3, height: 5 }, fraction: 1.5 }, { region: { x: 1, y: 2, width: 3, height: 5 }, label: 'x'.repeat(MAX_SCAN_LABEL + 1) }, { region: { x: 1, y: 2, width: 3, height: 5 }, label: 5 }, { region: { x: 1e12, y: 2, width: 3, height: 5 } }]) {
      expect(parseScan(bad), JSON.stringify(bad)).toBeNull()
    }
    fc.assert(
      fc.property(fc.anything(), (v) => {
        const r = parseScan(v)
        if (r) {
          expect(r.region.width).toBeGreaterThan(0)
          expect(r.fraction === null || (r.fraction >= 0 && r.fraction <= 1)).toBe(true)
          expect(r.label === null || r.label.length <= MAX_SCAN_LABEL).toBe(true)
        }
      }),
    )
  })

  it('strips control characters from a label', () => {
    expect(parseScan({ region: { x: 0, y: 0, width: 10, height: 10 }, label: 'a\u0007b\nc' })?.label).toBe('a b c')
  })
})

describe('scanPosition', () => {
  it('stays inside the window it is reading, at any time (property)', () => {
    fc.assert(
      fc.property(scanArb, fc.integer({ min: 0, max: 600_000 }), (scan, t) => {
        const p = scanPosition(scan, t)
        expect(p.x).toBeGreaterThanOrEqual(scan.region.x)
        expect(p.x).toBeLessThanOrEqual(scan.region.x + scan.region.width)
        expect(p.y).toBeGreaterThanOrEqual(scan.region.y)
        expect(p.y).toBeLessThanOrEqual(scan.region.y + scan.region.height)
      }),
    )
  })

  it('with real progress, the height follows it and never goes back up (property)', () => {
    fc.assert(
      fc.property(region, fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true }), fc.integer({ min: 0, max: 10_000 }), (r, a, b, t) => {
        const lo = Math.min(a, b)
        const hi = Math.max(a, b)
        expect(scanPosition({ region: r, fraction: hi, label: null }, t).y).toBeGreaterThanOrEqual(scanPosition({ region: r, fraction: lo, label: null }, t).y)
      }),
    )
  })

  it('without progress it keeps moving', () => {
    const scan: ScanState = { region: { x: 0, y: 0, width: 800, height: 600 }, fraction: null, label: null }
    const seen = new Set([0, 500, 1000, 1500, 2000].map((t) => JSON.stringify(scanPosition(scan, t))))
    expect(seen.size).toBeGreaterThan(3)
    expect(regionCenter(scan.region)).toEqual({ x: 400, y: 300 })
  })
})

describe('anyScanning', () => {
  it('is true exactly when some ghost has a scan', () => {
    const idle = { ghost: { scan: null } }
    const busy = { ghost: { scan: { region: { x: 0, y: 0, width: 1, height: 1 }, fraction: null, label: null } } }
    expect(anyScanning([])).toBe(false)
    expect(anyScanning([idle, idle])).toBe(false)
    expect(anyScanning([idle, busy])).toBe(true)
  })
})

describe('the bridge carries a scan', () => {
  const msg = (data: unknown, phase = 'scanning') => parseInbound({ type: 'action.progress', id: 'r1', phase, data })

  it('a scanning progress needs a valid region and is rebuilt from checked fields only', () => {
    const r = msg({ region: { x: 0, y: 0, width: 500, height: 400 }, fraction: 0.25, label: 'page 1 of 4', extra: 'ignored' })
    expect(r.ok && r.value.type === 'action.progress' && r.value.scan).toEqual({ region: { x: 0, y: 0, width: 500, height: 400 }, fraction: 0.25, label: 'page 1 of 4' })
    expect(msg({}).ok).toBe(false)
    expect(msg({ region: { x: 0, y: 0, width: -1, height: 400 } }).ok).toBe(false)
  })

  it('other phases never carry a scan', () => {
    const r = msg({ region: { x: 0, y: 0, width: 500, height: 400 } }, 'moving')
    expect(r.ok && r.value.type === 'action.progress' && 'scan' in r.value).toBe(false)
  })
})
