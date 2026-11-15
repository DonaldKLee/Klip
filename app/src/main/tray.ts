/**
 * The menu bar icon: every helper's status, Open, Stop all, Hide, proactive mode, and Quit. A Mac app
 * whose window is closed should still be reachable from the menu bar. The icon is Klip's
 * outline (tray-icon.ts), a template image, so macOS tints it for light and dark menu bars.
 */

import { Menu, Tray, nativeImage } from 'electron'
import { WORKING } from '@shared/ghost-state'
import type { AppSnapshot } from '@shared/ipc'
import { TRAY_ICON_1X, TRAY_ICON_2X } from './tray-icon'

export interface TrayActions {
  open: (sessionId?: string) => void
  stopAll: () => void
  setPaused: (on: boolean) => void
  setAllHidden: (hidden: boolean) => void
  /** No nudges for an hour, or back on sooner. */
  setQuiet: (quiet: boolean) => void
  /** Turning proactive mode off wipes what it noticed; turning it on needs the pact, so it opens Settings. */
  setProactive: (on: boolean) => void
  wipeProactive: () => void
  clearDoodles: () => void
  quit: () => void
}

function status(s: AppSnapshot['sessions'][number]): string {
  if (s.approval) return 'needs you'
  if (WORKING.has(s.ghost.status)) return s.hasDesktop ? 'using your Mac' : 'working'
  if (s.unread) return 'new reply'
  return 'idle'
}

export class MenuBar {
  private tray: Tray | null = null
  private last = ''

  constructor(private actions: TrayActions) {}

  create(): void {
    const icon = nativeImage.createFromDataURL(TRAY_ICON_1X)
    icon.addRepresentation({ scaleFactor: 2, dataURL: TRAY_ICON_2X })
    icon.setTemplateImage(true)
    this.tray = new Tray(icon)
    this.tray.setToolTip('Klip')
  }

  /** Rebuild the menu when what it shows changed. */
  update(snap: AppSnapshot): void {
    if (!this.tray) return
    const anyWorking = snap.sessions.some((s) => s.taskRunning)
    const asking = snap.sessions.some((s) => s.approval)
    const p = snap.proactive.settings
    const quiet = p.on && p.pausedUntil !== null && p.pausedUntil > Date.now()
    const key = JSON.stringify([snap.sessions.map((s) => [s.id, s.name, status(s)]), snap.allHidden, snap.doodle !== null, anyWorking, snap.shortcuts.stopAll, snap.paused, snap.shortcuts.pauseAgents, p.on, quiet])
    if (key === this.last) return
    this.last = key
    this.tray.setTitle(asking ? ' !' : quiet ? ' zz' : '')
    const menu = Menu.buildFromTemplate([
      { label: 'Helpers', enabled: false },
      ...snap.sessions.map((s) => ({ label: `${s.name}: ${status(s)}`, click: () => this.actions.open(s.id) })),
      { type: 'separator' },
      { label: 'Open Klip', accelerator: snap.shortcuts.panel ?? undefined, click: () => this.actions.open() },
      { label: snap.paused ? 'Resume every agent' : 'Pause every agent', enabled: anyWorking, accelerator: snap.shortcuts.pauseAgents ?? undefined, click: () => this.actions.setPaused(!snap.paused) },
      { label: 'Stop every agent', enabled: anyWorking, accelerator: snap.shortcuts.stopAll ?? undefined, click: () => this.actions.stopAll() },
      ...(snap.doodle ? [{ label: 'Clear doodles', click: () => this.actions.clearDoodles() }] : []),
      { label: snap.allHidden ? 'Show agents' : 'Hide agents', click: () => this.actions.setAllHidden(!snap.allHidden) },
      { type: 'separator' },
      { label: 'Proactive nudges', type: 'checkbox', checked: p.on, click: () => this.actions.setProactive(!p.on) },
      { label: quiet ? 'Resume nudges' : 'Quiet for an hour', enabled: p.on, accelerator: snap.shortcuts.pause ?? undefined, click: () => this.actions.setQuiet(!quiet) },
      { label: 'Wipe proactive memory', enabled: p.on, click: () => this.actions.wipeProactive() },
      { type: 'separator' },
      { label: 'Quit Klip', accelerator: 'Command+Q', click: () => this.actions.quit() },
    ])
    this.tray.setContextMenu(menu)
  }

  dispose(): void {
    this.tray?.destroy()
    this.tray = null
  }
}
