/**
 * A read made visible (docs/02-high-level-design.md, D60). While an agent looks at the screen,
 * reads a page or reads a document, ghost-hands tells Klip which window it is looking at, and
 * how far through it is when that is really known (pages read of pages). The ghost sweeps that
 * window while the action is in flight, and the chat panel fades so the window shows through.
 * The sweep is bound to the action: it starts with it, follows its real progress where there is
 * one, and ends with its result. It is geometry only, never content, and it moves nothing of
 * the user's (the real mouse and keyboard are not used to read). Pure.
 */

export interface ScanRegion {
  x: number
  y: number
  width: number
  height: number
}

export interface ScanState {
  region: ScanRegion
  /** 0..1 when the progress is real (pages read so far), null while it is not known. */
  fraction: number | null
  /** "page 3 of 12". Short, from ghost-hands, never page text. */
  label: string | null
}

export const MAX_SCAN_LABEL = 40
const COORD = 100_000

const isNum = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max

/** A scan from a progress message (untrusted: a child process). Anything malformed is null, never partly used. */
export function parseScan(data: unknown): ScanState | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null
  const d = data as Record<string, unknown>
  const r = d.region as Record<string, unknown> | undefined
  if (!r || typeof r !== 'object') return null
  if (!isNum(r.x, -COORD, COORD) || !isNum(r.y, -COORD, COORD) || !isNum(r.width, 1, COORD) || !isNum(r.height, 1, COORD)) return null
  if (d.fraction !== undefined && !isNum(d.fraction, 0, 1)) return null
  let label: string | null = null
  if (d.label !== undefined) {
    if (typeof d.label !== 'string' || d.label.length > MAX_SCAN_LABEL) return null
    // eslint-disable-next-line no-control-regex
    label = d.label.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim() || null
  }
  return { region: { x: r.x, y: r.y, width: r.width, height: r.height }, fraction: d.fraction === undefined ? null : (d.fraction as number), label }
}

export function regionCenter(r: ScanRegion): { x: number; y: number } {
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
}

/**
 * Where the ghost's centre is `t` ms into the scan. With real progress it reads down the
 * window, line by line, at the height the progress has reached. Without it, it loops around
 * the window in a slow figure of eight. Always inside the region, kept off its very edge.
 */
export function scanPosition(scan: ScanState, t: number): { x: number; y: number } {
  const { x, y, width, height } = scan.region
  const inset = Math.min(28, width / 4, height / 4)
  const left = x + inset
  const top = y + inset
  const w = Math.max(1, width - inset * 2)
  const h = Math.max(1, height - inset * 2)
  if (scan.fraction !== null) {
    const f = Math.min(1, Math.max(0, scan.fraction))
    return { x: left + w * (0.5 + 0.42 * Math.sin(t / 260)), y: top + h * f }
  }
  const a = t / 650
  return { x: left + w * (0.5 + 0.4 * Math.sin(a)), y: top + h * (0.5 + 0.38 * Math.sin(a * 2 + 0.6) * Math.cos(a * 0.5)) }
}

/** Any of these sessions is scanning: the panel fades so what is being read shows through. */
export function anyScanning(sessions: ReadonlyArray<{ ghost: { scan: ScanState | null } }>): boolean {
  return sessions.some((s) => s.ghost.scan !== null)
}

/** The panel's opacity while a scan runs, and normally. */
export const PANEL_OPACITY_SCANNING = 0.45
