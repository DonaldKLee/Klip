/**
 * Remote control: whether a helper may use the mouse and keyboard. One switch, in the chat
 * and the quick bar, for what used to be two steps in two places: the helper's own
 * look-only setting, and the macOS permissions behind it. Turning it on opens whatever
 * macOS still needs, and Klip notices when the user has flipped it.
 */

import type { AppSnapshot, Permissions, SessionView } from '@shared/ipc'
import { toolInfo } from '@shared/tools'
import { ToolIcon } from './ToolIcon'

const NAMES: Record<keyof Permissions, string> = { accessibility: 'Accessibility', screenRecording: 'Screen Recording' }

/** What macOS still has to allow before a helper can see or use the screen. */
export function missingPermissions(snap: AppSnapshot): (keyof Permissions)[] {
  const p = snap.setup.permissions
  if (!p) return []
  return (['accessibility', 'screenRecording'] as const).filter((k) => !p[k])
}

export function remoteOn(snap: AppSnapshot, s: SessionView): boolean {
  return !s.lookOnly && missingPermissions(snap).length === 0
}

export function toggleRemote(snap: AppSnapshot, s: SessionView): void {
  if (remoteOn(snap, s)) void window.kirogo.setGhostLookOnly(s.id, true)
  else void window.kirogo.enableRemoteControl(s.id)
}

/** What macOS still has to allow for Remote control, in words, or null when nothing is missing. */
export function remoteNeeds(snap: AppSnapshot, s: SessionView): string | null {
  const needs = missingPermissions(snap).map((k) => NAMES[k])
  return needs.length > 0 && !s.lookOnly ? `Needs ${needs.join(' and ')}. Click to open System Settings.` : null
}

export function RemoteToggle({ snap, session, className, off = false, disabled = false, onToggle }: { snap: AppSnapshot; session: SessionView; className: string; off?: boolean; disabled?: boolean; onToggle?: () => void }) {
  const needs = missingPermissions(snap).map((k) => NAMES[k])
  const on = remoteOn(snap, session) && !off
  // The same one line as everywhere else, unless macOS still has to allow something.
  const title = remoteNeeds(snap, session) ?? toolInfo('remote').help
  return (
    <button type="button" className={className} aria-pressed={on} disabled={disabled} data-needs={needs.length > 0 || undefined} title={title} onClick={onToggle ?? (() => toggleRemote(snap, session))}>
      <ToolIcon id="remote" /> {toolInfo('remote').name}
    </button>
  )
}
