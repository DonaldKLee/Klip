/**
 * Voice in: runs `python -m ghost_hands --dictate` on first use and relays its transcript.
 * The default engine is a small speech model on this Mac (faster-whisper, int8, CPU), which
 * needs only microphone access. KLIP_DICTATION_ENGINE=apple uses macOS Speech Recognition.
 *
 * Two owners share the one helper: the panel and the quick bar (`ui`, push to talk) and
 * Klip's voice (`voice`, listening for a short answer). A `ui` start takes the microphone
 * from `voice`. Dictation only produces text for Klip itself; it never types into other
 * apps, so it needs no policy decision.
 */

import { spawn, type ChildProcess } from 'node:child_process'
import { systemPreferences } from 'electron'
import type { DictationEvent } from '@shared/ipc'
import { childEnv } from './env'
import { ghostHandsDir, pythonEnv } from './ghost-hands'

/** `wake` (waiting for "Hey Klip") gives way to `voice` (an answer Klip asked for), which gives way to `ui` (push to talk). */
export type DictationOwner = 'ui' | 'voice' | 'wake'
const RANK: Record<DictationOwner, number> = { wake: 0, voice: 1, ui: 2 }

export interface ListenOptions {
  /** Stop on a pause, and give up after `waitS` if nobody speaks. */
  endpoint?: boolean
  waitS?: number
  /** How long a pause ends the message (default 1.3 s). */
  pauseS?: number
  maxS?: number
}

const IDLE: DictationEvent = { state: 'idle', text: '', level: 0, final: false, error: null }

export class DictationHost {
  private child: ChildProcess | null = null
  private event: DictationEvent = IDLE
  private owner: DictationOwner = 'ui'
  /** A takeover sent `cancel`: the idle that answers it belongs to the old owner. */
  private swallowIdle = 0

  constructor(
    private uv: () => string | null,
    private onEvent: (event: DictationEvent, owner: DictationOwner) => void,
    /** Tidies the user's own dictation (owner `ui`) before it is shown and sent. Must not throw. */
    private refine?: (text: string) => Promise<string>,
  ) {}

  /** Lines are handled one after another, so a transcript being tidied never lets a later line pass it. */
  private lines: Promise<void> = Promise.resolve()
  /** Bumped by a cancel or a new start, so a transcript still being tidied is dropped. */
  private epoch = 0
  private refining = false

  get busy(): boolean {
    return this.event.state === 'listening' || this.event.state === 'starting' || this.event.state === 'finishing'
  }

  get currentOwner(): DictationOwner | null {
    return this.busy ? this.owner : null
  }

  async start(options: ListenOptions = {}, owner: DictationOwner = 'ui'): Promise<void> {
    if (this.busy) {
      // Push to talk always wins over Klip waiting for an answer, and that over waiting for the wake phrase.
      if (RANK[owner] <= RANK[this.owner]) return
      this.swallowIdle += 1
      this.send({ cmd: 'cancel' })
    }
    this.owner = owner
    this.epoch++
    // Electron asks for the microphone itself, so macOS names Klip in the prompt.
    if (systemPreferences.getMediaAccessStatus('microphone') === 'not-determined') await systemPreferences.askForMediaAccess('microphone')
    if (systemPreferences.getMediaAccessStatus('microphone') !== 'granted') {
      this.push({ ...IDLE, error: 'Klip can’t use the microphone. Allow it in System Settings, Privacy & Security, Microphone.' })
      return
    }
    const child = this.ensure()
    if (!child) return
    this.push({ ...IDLE, state: 'starting' })
    this.send({ cmd: 'start', ...(options.endpoint ? { endpoint: true, waitS: options.waitS ?? 8, maxS: options.maxS ?? 20, ...(options.pauseS ? { pauseS: options.pauseS } : {}) } : {}) })
  }

  stop(owner?: DictationOwner): void {
    if (owner && owner !== this.owner) return
    if (this.event.state === 'listening' || this.event.state === 'starting') this.send({ cmd: 'stop' })
  }

  /** With an owner, only that owner's listening is cancelled. */
  cancel(owner?: DictationOwner): void {
    if (owner && owner !== this.owner) return
    this.epoch++
    if (this.refining) {
      // The words were heard and are being tidied: dropping them leaves nothing for Python to answer.
      this.refining = false
      this.push(IDLE)
      return
    }
    if (this.event.state !== 'idle') this.send({ cmd: 'cancel' })
  }

  dispose(): void {
    this.child?.kill()
    this.child = null
  }

  private send(msg: Record<string, unknown>): void {
    this.child?.stdin?.write(JSON.stringify(msg) + '\n')
  }

  private push(event: DictationEvent): void {
    this.event = event
    this.onEvent(event, this.owner)
  }

  private ensure(): ChildProcess | null {
    if (this.child) return this.child
    const uv = this.uv()
    if (!uv) {
      this.push({ ...IDLE, error: 'Voice needs Klip’s desktop tools. Finish setup first.' })
      return null
    }
    const dir = ghostHandsDir()
    const apple = process.env.KLIP_DICTATION_ENGINE === 'apple'
    // `--extra voice` installs the speech model's packages into ghost-hands' environment on first use.
    const args = ['run', '--quiet', '--directory', dir, ...(apple ? [] : ['--extra', 'voice']), 'python', '-m', 'ghost_hands', '--dictate', ...(apple ? ['--engine=apple'] : [])]
    // PYTHONPATH as for the MCP server: some setups hide the venv's editable-install .pth file.
    const child = spawn(uv, args, { env: childEnv({ ...pythonEnv(), HF_HUB_DISABLE_TELEMETRY: '1', HF_HUB_DISABLE_PROGRESS_BARS: '1' }), stdio: ['pipe', 'pipe', 'pipe'] })
    this.child = child
    let buffer = ''
    child.stdout!.setEncoding('utf8')
    child.stdout!.on('data', (chunk: string) => {
      buffer += chunk
      if (buffer.length > 1_000_000) buffer = ''
      let nl: number
      while ((nl = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, nl)
        buffer = buffer.slice(nl + 1)
        this.receive(line)
      }
    })
    child.stderr!.resume()
    child.on('error', () => {})
    child.on('close', (code, signal) => {
      if (this.child !== child) return
      this.child = null
      this.swallowIdle = 0
      // The helper leaves on its own after a few quiet minutes to free the model's memory.
      if (this.event.state !== 'idle' || signal) {
        // macOS ends a process that asks for speech access without a usage description.
        const blocked = signal === 'SIGABRT' || signal === 'SIGKILL'
        this.push({ ...IDLE, error: blocked ? 'macOS didn’t let Klip use the microphone or speech recognition. Allow it in System Settings, Privacy & Security, then try again.' : `Voice stopped unexpectedly${code ? ` (code ${code})` : ''}.` })
      }
    })
    return child
  }

  private receive(line: string): void {
    this.lines = this.lines.then(() => this.onLine(line)).catch(() => {})
  }

  private onLine(line: string): Promise<void> | void {
    let msg: Record<string, unknown>
    try {
      msg = JSON.parse(line)
    } catch {
      return
    }
    if (!msg || typeof msg !== 'object') return
    const text = typeof msg.text === 'string' ? msg.text.slice(0, 4000) : ''
    switch (msg.type) {
      case 'state':
        if (msg.state === 'listening' || msg.state === 'finishing' || msg.state === 'idle') {
          if (msg.state === 'idle' && this.swallowIdle > 0) {
            this.swallowIdle -= 1
            return
          }
          // "idle" right after a final keeps the final text visible until the next start.
          this.push({ ...this.event, state: msg.state, level: msg.state === 'listening' ? this.event.level : 0, final: msg.state === 'idle' ? this.event.final : false })
        }
        break
      case 'note':
        this.push({ ...this.event, note: text.slice(0, 200) })
        break
      case 'partial':
        this.push({ ...this.event, text, final: false, error: null })
        break
      case 'final': {
        const refine = this.refine
        if (!refine || this.owner !== 'ui' || !text.trim()) {
          this.push({ ...this.event, text, final: true, level: 0, note: '' })
          break
        }
        // Show "finishing" while it is tidied; the final text replaces what was heard.
        this.push({ ...this.event, state: 'finishing', text, final: false, level: 0 })
        const epoch = this.epoch
        this.refining = true
        return refine(text)
          .catch(() => text)
          .then((tidy) => {
            if (epoch !== this.epoch) return
            this.refining = false
            this.push({ ...this.event, text: tidy || text, final: true, level: 0, note: '' })
          })
      }
      case 'level':
        if (typeof msg.value === 'number' && Number.isFinite(msg.value)) this.push({ ...this.event, level: Math.min(1, Math.max(0, msg.value)) })
        break
      case 'error':
        this.push({ ...IDLE, error: typeof msg.message === 'string' ? msg.message.slice(0, 300) : 'Voice failed.' })
        break
    }
  }
}
