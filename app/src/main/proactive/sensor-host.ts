/**
 * Runs `python -m ghost_hands --sense` while proactive mode is on, like DictationHost
 * runs `--dictate`. Every line is checked by parseSensorLine; bad lines are dropped, and
 * five in a row count as a crash. Restarts back off 2, 4, 8, 16, 32, then 60 seconds.
 * Nothing it reads is logged: only error codes.
 */

import { spawn, type ChildProcess } from 'node:child_process'
import { join } from 'node:path'
import { BROWSERS, parseSensorLine, type SensorSample } from '@shared/activity'
import { redactSecrets } from '@shared/text-budget'
import { causeOf, CAUSE_MESSAGES } from '@shared/setup-view'
import { childEnv } from '../env'
import { ghostHandsDir, pythonEnv } from '../ghost-hands'

export interface SensorConfig {
  watch: readonly string[]
  excludePids: readonly number[]
  /** Read calendar event times; the helper asks macOS for access the first time. */
  calendar: boolean
  /** Look at a copy that might be a tracking number, date, address or error. Off unless the Clipboard group and one of its tips are on. */
  clipboard: boolean
  /** On battery: sample less often while the user is idle (docs/23-energy.md). Optional so older fakes still fit. */
  battery?: boolean
  /**
   * Seconds since the last scroll, and the bare domain of a watched browser's front tab. Off
   * (false) unless the user accepted the proactive pact version that names them; main turns
   * them on. Optional so older fakes still fit.
   */
  scroll?: boolean
  domain?: boolean
  /** The Dock names whose badge the helper may read (D83). Empty or absent: the Dock is not looked at. */
  dock?: readonly string[]
}

/** The helper's config line. Only watched browsers ever have their domain read. */
export function configMessage(config: SensorConfig): object {
  return { cmd: 'config', watch: config.watch, exclude_pids: config.excludePids, calendar: config.calendar, clipboard: config.clipboard, battery: config.battery === true, scroll: config.scroll === true, domain: config.domain === true, dock: config.dock ?? [], browsers: BROWSERS }
}

/** What the proactive service needs from a sensor: a fake replaces it in tests. */
export interface SensorSource {
  start(config: SensorConfig): void
  configure(config: SensorConfig): void
  stop(): void
  running(): boolean
  problem(): string | null
}

const BACKOFF_S = [2, 4, 8, 16, 32, 60]

export class SensorHost implements SensorSource {
  private child: ChildProcess | null = null
  private config: SensorConfig = { watch: [], excludePids: [], calendar: false, clipboard: false }
  private wanted = false
  private failures: number[] = []
  private attempt = 0
  private restartTimer: NodeJS.Timeout | null = null
  private badLines = 0
  private problemText: string | null = null
  /** The last stderr lines (redacted), kept so a crash can say WHY and offer Copy details (5.2). Never sample content. */
  private stderrTail: string[] = []

  constructor(
    private uv: () => string | null,
    private onSample: (s: SensorSample) => void,
    private log: (code: string) => void,
  ) {}

  running(): boolean {
    return this.child !== null
  }

  problem(): string | null {
    return this.problemText
  }

  /** The redacted tail of the sensor's own stderr, for a Copy details button. Empty when healthy. */
  details(): string {
    return this.stderrTail.join('\n')
  }

  start(config: SensorConfig): void {
    this.config = config
    this.wanted = true
    if (!this.child && !this.restartTimer) this.spawn()
  }

  configure(config: SensorConfig): void {
    this.config = config
    this.send(configMessage(config))
  }

  /** Synchronous: the helper is killed before this returns, so it holds no sample either. */
  stop(): void {
    this.wanted = false
    if (this.restartTimer) clearTimeout(this.restartTimer)
    this.restartTimer = null
    const child = this.child
    this.child = null
    if (child) {
      try {
        child.stdin?.end()
      } catch {
        // already closed
      }
      child.kill('SIGKILL')
    }
  }

  private send(msg: object): void {
    try {
      this.child?.stdin?.write(`${JSON.stringify(msg)}\n`)
    } catch {
      // the close handler restarts it
    }
  }

  private spawn(): void {
    const uv = this.uv()
    if (!uv) {
      this.problemText = 'Proactive mode needs Klip’s desktop tools. Finish setup first.'
      return
    }
    const dir = ghostHandsDir()
    const child = spawn(uv, ['run', '--quiet', '--directory', dir, 'python', '-m', 'ghost_hands', '--sense'], { env: childEnv(pythonEnv()), stdio: ['pipe', 'pipe', 'pipe'] })
    this.child = child
    this.badLines = 0
    this.send(configMessage(this.config))
    let buffer = ''
    child.stdout!.setEncoding('utf8')
    child.stdout!.on('data', (chunk: string) => {
      buffer += chunk
      if (buffer.length > 64 * 1024) buffer = ''
      let nl: number
      while ((nl = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, nl)
        buffer = buffer.slice(nl + 1)
        if (this.child !== child) return
        const r = parseSensorLine(line)
        if (!r.ok) {
          this.log('sample_invalid')
          if (++this.badLines >= 5) child.kill('SIGKILL')
          continue
        }
        this.badLines = 0
        if (r.value.type === 'sample') {
          this.attempt = 0
          this.problemText = null
          this.stderrTail = []
          this.onSample(r.value)
        }
      }
    })
    // Keep the last 20 stderr lines, redacted, so a crash can name a cause. Never the sample content.
    this.stderrTail = []
    let errBuf = ''
    child.stderr!.setEncoding('utf8')
    child.stderr!.on('data', (chunk: string) => {
      errBuf += chunk
      if (errBuf.length > 16 * 1024) errBuf = errBuf.slice(-16 * 1024)
      const lines = errBuf.split('\n')
      errBuf = lines.pop() ?? ''
      for (const l of lines) {
        const line = redactSecrets(l).trim()
        if (line) this.stderrTail = [...this.stderrTail, line].slice(-20)
      }
    })
    child.on('error', () => {})
    child.on('close', () => {
      if (this.child !== child) return
      this.child = null
      if (!this.wanted) return
      const now = Date.now()
      this.failures = [...this.failures.filter((t) => now - t < 5 * 60_000), now]
      if (this.failures.length >= 3) {
        // Say why, from the sensor's own stderr, instead of a bare "its sensors stopped".
        const detail = this.stderrTail.join('\n')
        const why = /ModuleNotFoundError|ImportError|No module named/i.test(detail)
          ? 'Proactive is paused: Klip’s desktop tools are incomplete. Open setup and run Check again.'
          : /Python|command not found|ENOENT/i.test(detail)
            ? 'Proactive is paused: Klip couldn’t start its Python tools.'
            : CAUSE_MESSAGES[causeOf(detail)] !== CAUSE_MESSAGES.other
              ? `Proactive is paused: ${CAUSE_MESSAGES[causeOf(detail)]}`
              : 'Proactive is paused: its sensors stopped. Klip keeps trying.'
        this.problemText = why
      }
      this.log('sensor_exit')
      const wait = BACKOFF_S[Math.min(this.attempt++, BACKOFF_S.length - 1)]! * 1000
      this.restartTimer = setTimeout(() => {
        this.restartTimer = null
        if (this.wanted) this.spawn()
      }, wait)
    })
  }
}
