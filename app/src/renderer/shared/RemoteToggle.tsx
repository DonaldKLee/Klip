/**
 * Remote control: whether a helper may use the mouse and keyboard. One switch, in the chat
 * and the quick bar, for what used to be two steps in two places: the helper's own
 * look-only setting, and the macOS permissions behind it. Turning it on opens whatever
 * macOS still needs, and Klip notices when the user has flipped it.
 */

import { useSyncExternalStore } from 'react'
import type { AppSnapshot, Permissions, SessionView } from '@shared/ipc'
import { needsRemoteNotice } from '@shared/remote-notice'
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

// The agent the notice is waiting on. Each window (panel, quick bar) has its own copy of this
// module, so the notice shows in the window where the user asked.
export interface PendingNotice {
  id: string
  /** Opened from the offer under a reply: after "I understand", send the task again too. */
  andContinue: boolean
}
let pending: PendingNotice | null = null
const listeners = new Set<() => void>()
function setPending(p: PendingNotice | null): void {
  pending = p
  listeners.forEach((l) => l())
}
export function usePendingRemoteNotice(): PendingNotice | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => void listeners.delete(l)
    },
    () => pending,
  )
}
export function closeRemoteNotice(): void {
  setPending(null)
}

/** Turn Remote control on, after the first-use notice unless the user has dismissed it for good. */
export function enableRemote(snap: AppSnapshot, s: SessionView): void {
  if (needsRemoteNotice(snap.remoteNoticeSeen, true)) setPending({ id: s.id, andContinue: false })
  else void window.kirogo.enableRemoteControl(s.id)
}

/** The button under a reply that needs Remote control: turn it on, then send the task again. Same first-use notice. */
export function remoteAndContinue(snap: AppSnapshot, s: SessionView): void {
  if (needsRemoteNotice(snap.remoteNoticeSeen, true)) setPending({ id: s.id, andContinue: true })
  else void window.kirogo.enableRemoteAndContinue(s.id)
}

export function toggleRemote(snap: AppSnapshot, s: SessionView): void {
  if (remoteOn(snap, s)) void window.kirogo.setGhostLookOnly(s.id, true)
  else enableRemote(snap, s)
}

/** What macOS still has to allow for Remote control, in words, or null when nothing is missing. */
export function remoteNeeds(snap: AppSnapshot, s: SessionView): string | null {
  const needs = missingPermissions(snap).map((k) => NAMES[k])
  return needs.length > 0 && !s.lookOnly ? `Needs ${needs.join(' and ')}. Click to open System Settings.` : null
}

export function RemoteToggle({ snap, session, className, off = false, disabled = false, withHelp = false, onToggle }: { snap: AppSnapshot; session: SessionView; className: string; off?: boolean; disabled?: boolean; withHelp?: boolean; onToggle?: () => void }) {
  const needs = missingPermissions(snap).map((k) => NAMES[k])
  const on = remoteOn(snap, session) && !off
  // The same one line as everywhere else, unless macOS still has to allow something.
  const title = remoteNeeds(snap, session) ?? toolInfo('remote').help
  return (
    <button type="button" className={className} aria-pressed={on} disabled={disabled} data-needs={needs.length > 0 || undefined} title={withHelp ? undefined : title} onClick={onToggle ?? (() => toggleRemote(snap, session))}>
      <ToolIcon id="remote" />
      {withHelp ? (
        <span className="tool__text">
          <span className="tool__name">
            {toolInfo('remote').name}
            {needs.length > 0 && !session.lookOnly && <span className="tool__state">Needs permission</span>}
          </span>
          <span className="tool__help">{title}</span>
        </span>
      ) : null}
      {withHelp ? (
        // Its state as a switch at the right of the row, not a word after the name.
        <span className="tool__switch" data-on={on || undefined} aria-hidden="true" />
      ) : (
        <> {toolInfo('remote').name}</>
      )}
    </button>
  )
}
