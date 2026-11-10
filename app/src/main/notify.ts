/**
 * The "needs you" signal: a soft system sound and a macOS notification. The sound is Apple's own
 * Tink, played by afplay with a fixed argument list (no shell). Both are best effort.
 */

import { execFile } from 'node:child_process'
import { Notification } from 'electron'

const CHIME = '/System/Library/Sounds/Tink.aiff'

export function playChime(): void {
  execFile('/usr/bin/afplay', [CHIME], () => {})
}

export function showBanner(title: string, body: string, onClick: () => void): void {
  if (!Notification.isSupported()) return
  const n = new Notification({ title, body, silent: true })
  n.on('click', onClick)
  n.show()
}
