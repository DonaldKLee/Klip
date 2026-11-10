/**
 * Voice out with macOS's own `say`: no download, no model in memory, and it uses the
 * voices the user already has (System Settings, Accessibility, Spoken Content adds more).
 * The text goes in on stdin, never on the command line, so nothing in a reply can be read
 * as an option. A fixed argument list, no shell.
 */

import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { parseSayVoices, VOICE_NAME_RE, type VoiceOption } from '@shared/voice'
import type { Speaker } from './voice'

const SAY = '/usr/bin/say'

export class SaySpeaker implements Speaker {
  private child: ChildProcess | null = null

  say(text: string, voice: string | null, rate: number): Promise<void> {
    this.stop()
    return new Promise((resolve) => {
      const args = ['-r', String(Math.round(Math.min(300, Math.max(120, rate)))), ...(voice && VOICE_NAME_RE.test(voice) ? ['-v', voice] : []), '-f', '-']
      const child = spawn(SAY, args, { stdio: ['pipe', 'ignore', 'ignore'] })
      this.child = child
      const end = () => {
        if (this.child === child) this.child = null
        resolve()
      }
      child.on('error', end)
      child.on('close', end)
      child.stdin!.on('error', () => {})
      child.stdin!.end(text.slice(0, 2000))
    })
  }

  stop(): void {
    const c = this.child
    this.child = null
    c?.kill('SIGTERM')
  }
}

export function listVoices(): Promise<VoiceOption[]> {
  return new Promise((resolve) => {
    execFile(SAY, ['-v', '?'], { timeout: 10_000, maxBuffer: 1024 * 1024 }, (err, stdout) => resolve(err ? [] : parseSayVoices(stdout)))
  })
}
