/**
 * Development aid (unpackaged builds, KIROGO_DEBUG_SNAPSHOT=1): how many snapshots go to each
 * kind of window, how big they are, and how long building one takes. Sizes and times only,
 * never content. JSON length stands in for the structured-clone cost IPC really pays.
 */
import type { WindowKind } from '@shared/project'

interface Stat {
  sends: number
  bytes: number
  maxBytes: number
}

export class SnapshotMeter {
  private stats = new Map<WindowKind, Stat>()
  private buildMs = 0
  private builds = 0
  private since = Date.now()

  constructor(private log: (line: string) => void = (l) => console.log(l)) {}

  build(ms: number): void {
    this.builds += 1
    this.buildMs += ms
  }

  send(kind: WindowKind, payload: unknown): void {
    const bytes = JSON.stringify(payload).length
    const s = this.stats.get(kind) ?? { sends: 0, bytes: 0, maxBytes: 0 }
    s.sends += 1
    s.bytes += bytes
    s.maxBytes = Math.max(s.maxBytes, bytes)
    this.stats.set(kind, s)
    if (Date.now() - this.since >= 10_000) this.report()
  }

  private report(): void {
    const secs = (Date.now() - this.since) / 1000
    const rows = [...this.stats.entries()].map(([k, s]) => `${k}: ${(s.sends / secs).toFixed(1)}/s, avg ${Math.round(s.bytes / s.sends / 1024)} KB, max ${Math.round(s.maxBytes / 1024)} KB`)
    this.log(`snapshot (${secs.toFixed(0)} s) build ${this.builds ? (this.buildMs / this.builds).toFixed(1) : '0'} ms avg x${this.builds} | ${rows.join(' | ')}`)
    this.stats.clear()
    this.buildMs = 0
    this.builds = 0
    this.since = Date.now()
  }
}
