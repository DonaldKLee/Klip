/**
 * Voice dictation: runs `python -m ghost_hands --dictate` (Apple's Speech framework, on
 * this Mac) on first use and relays its transcript to the panel and the quick bar.
 * Dictation only produces text for the user's own message box; it never types into
 * other apps, so it needs no policy decision.
 */

import { spawn, type ChildProcess } from 'node:child_process'
import { join } from 'node:path'
import { systemPreferences } from 'electron'
import type { DictationEvent } from '@shared/ipc'
import { childEnv } from './env'
import { ghostHandsDir } from './ghost-hands'

const IDLE: DictationEvent = { state: 'idle', text: '', level: 0, final: false, error: null }

export class DictationHost {
  private child: ChildProcess | null = null
  private event: DictationEvent = IDLE

  constructor(
    private uv: () => string | null,
    private onEvent: (event: DictationEvent) => void,
  ) {}

  async start(): Promise<void> {
    if (this.event.state === 'listening' || this.event.state === 'starting') return
    // Electron asks for the microphone itself, so macOS names KiroGo in the prompt.
    if (systemPreferences.getMediaAccessStatus('microphone') === 'not-determined') await systemPreferences.askForMediaAccess('microphone')
    if (systemPreferences.getMediaAccessStatus('microphone') !== 'granted') {
      this.push({ ...IDLE, error: 'KiroGo can’t use the microphone. Allow it in System Settings, Privacy & Security, Microphone.' })
      return
    }
    const child = this.ensure()
    if (!child) return
    this.push({ ...IDLE, state: 'starting' })
    this.send('start')
  }

  stop(): void {
    if (this.event.state === 'listening' || this.event.state === 'starting') this.send('stop')
  }

  cancel(): void {
    if (this.event.state !== 'idle') this.send('cancel')
  }

  dispose(): void {
    this.child?.kill()
    this.child = null
  }

  private send(cmd: string): void {
    this.child?.stdin?.write(JSON.stringify({ cmd }) + '\n')
  }

  private push(event: DictationEvent): void {
    this.event = event
    this.onEvent(event)
  }

  private ensure(): ChildProcess | null {
    if (this.child) return this.child
    const uv = this.uv()
    if (!uv) {
      this.push({ ...IDLE, error: 'Dictation needs KiroGo’s desktop tools. Finish setup first.' })
      return null
    }
    const dir = ghostHandsDir()
    // PYTHONPATH as for the MCP server: some setups hide the venv's editable-install .pth file.
    const child = spawn(uv, ['run', '--quiet', '--directory', dir, 'python', '-m', 'ghost_hands', '--dictate'], { env: childEnv({ PYTHONPATH: join(dir, 'src') }), stdio: ['pipe', 'pipe', 'pipe'] })
    this.child = child
    let buffer = ''
    child.stdout!.setEncoding('utf8')
    child.stdout!.on('data', (chunk: string) => {
      buffer += chunk
      let nl: number
      while ((nl = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, nl)
        buffer = buffer.slice(nl + 1)
        this.onLine(line)
      }
    })
    child.stderr!.resume()
    child.on('error', () => {})
    child.on('close', (code, signal) => {
      if (this.child !== child) return
      this.child = null
      if (this.event.state !== 'idle' || signal) {
        // macOS ends a process that asks for speech access without a usage description.
        const blocked = signal === 'SIGABRT' || signal === 'SIGKILL'
        this.push({ ...IDLE, error: blocked ? 'macOS didn’t let KiroGo use speech recognition. Allow it in System Settings, Privacy & Security, Speech Recognition, then try again.' : `Dictation stopped unexpectedly${code ? ` (code ${code})` : ''}.` })
      }
    })
    return child
  }

  private onLine(line: string): void {
    let msg: Record<string, unknown>
    try {
      msg = JSON.parse(line)
    } catch {
      return
    }
    const text = typeof msg.text === 'string' ? msg.text.slice(0, 4000) : ''
    switch (msg.type) {
      case 'state':
        if (msg.state === 'listening' || msg.state === 'finishing' || msg.state === 'idle') {
          // "idle" right after a final keeps the final text visible until the next start.
          this.push({ ...this.event, state: msg.state, level: msg.state === 'listening' ? this.event.level : 0, final: msg.state === 'idle' ? this.event.final : false })
        }
        break
      case 'partial':
        this.push({ ...this.event, text, final: false, error: null })
        break
      case 'final':
        this.push({ ...this.event, text, final: true, level: 0 })
        break
      case 'level':
        if (typeof msg.value === 'number' && Number.isFinite(msg.value)) this.push({ ...this.event, level: Math.min(1, Math.max(0, msg.value)) })
        break
      case 'error':
        this.push({ ...IDLE, error: typeof msg.message === 'string' ? msg.message.slice(0, 300) : 'Dictation failed.' })
        break
    }
  }
}
