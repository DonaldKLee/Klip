/**
 * Agent signals (docs/10-proactive-mode-lld.md, section 4): Klip's hook script writes one
 * small file per event into the spool folder from the user's own Claude Code or Codex
 * sessions. Every file is deleted as it is read, valid or not; at most 60 a minute are
 * read and the rest deleted unread. Signals from Klip's own helpers never arrive: the
 * script exits when KIROGO_HELPER is set, which Klip sets for every agent CLI it runs.
 */

import { readFileSync, readdirSync, rmSync, statSync, watch, type FSWatcher } from 'node:fs'
import { join } from 'node:path'
import { MAX_SIGNAL_BYTES, parseSignal, workingAgents, type AgentEntry, type AgentSignal } from '@shared/signals'

// Several sessions each send prompt, notification and stop: 20 a minute dropped real stops (agent-signal-reliability).
const PER_MINUTE = 60
// The folder watcher reads each file as it lands; this poll only catches one the watcher missed,
// so it need not wake the Mac every two seconds (docs/23-energy.md).
const POLL_MS = 15_000

export interface SignalSource {
  start(): void
  stop(): void
  /** External agent sessions working now. */
  working(now: number): number
  /** Delete every spool file and forget the per-session map. */
  wipe(): void
}

export class SignalWatcher implements SignalSource {
  private watcher: FSWatcher | null = null
  private poll: ReturnType<typeof setInterval> | null = null
  private sessions = new Map<number, AgentEntry>()
  private read: number[] = []

  constructor(
    private dir: string,
    private onSignal: (s: AgentSignal) => void,
    private log: (code: string) => void,
  ) {}

  start(): void {
    if (this.poll) return
    try {
      this.watcher = watch(this.dir, () => this.drain())
    } catch {
      this.log('spool_watch_failed')
    }
    this.poll = setInterval(() => this.drain(), POLL_MS)
    this.drain()
  }

  stop(): void {
    this.watcher?.close()
    this.watcher = null
    if (this.poll) clearInterval(this.poll)
    this.poll = null
  }

  working(now: number): number {
    return workingAgents(this.sessions, now)
  }

  wipe(): void {
    this.sessions = new Map()
    this.read = []
    for (const f of this.files()) rmSync(join(this.dir, f), { force: true })
  }

  /** Read and delete what is in the spool folder now. */
  drain(now = Date.now()): void {
    for (const f of this.files()) {
      const path = join(this.dir, f)
      this.read = this.read.filter((t) => now - t < 60_000)
      if (this.read.length >= PER_MINUTE) {
        rmSync(path, { force: true })
        this.log('spool_flood')
        continue
      }
      this.read.push(now)
      let text = ''
      try {
        if (statSync(path).size <= MAX_SIGNAL_BYTES) text = readFileSync(path, 'utf8')
      } catch {
        // gone already
      }
      rmSync(path, { force: true })
      const r = parseSignal(text, Math.floor(now / 1000))
      if (!r.ok) {
        this.log('signal_invalid')
        continue
      }
      const s = r.value
      if (s.event === 'session_end') this.sessions.delete(s.pid)
      else this.sessions.set(s.pid, { agent: s.agent, event: s.event, at: now })
      this.onSignal(s)
    }
  }

  private files(): string[] {
    try {
      // The script writes `.sig.XXXXXX`, then renames it to `.sig.XXXXXX.json` when complete.
      return readdirSync(this.dir).filter((f) => f.endsWith('.json'))
    } catch {
      return []
    }
  }
}
