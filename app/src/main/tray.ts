/**
 * The menu bar icon: every helper's status, Open, Stop all, Hide, proactive mode, and Quit. A Mac app
 * whose window is closed should still be reachable from the menu bar. The icon is a
 * template image, so macOS tints it for light and dark menu bars.
 */

import { Menu, Tray, nativeImage } from 'electron'
import { WORKING } from '@shared/ghost-state'
import type { AppSnapshot } from '@shared/ipc'

// An 18 pt ghost silhouette, drawn once (1x and 2x PNG).
const ICON_1X = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABIAAAASCAYAAABWzo5XAAABNklEQVR42qWTMUpEMRCGv7yNghZbrBZabmmjR7D2AB5C8R4ewMbSQ9gLgnYKgmClC1oogiB2utmMzWQZshNf4cDw3sz88+dPMgHfBrTNrQUn1wEZWAF2gW0gAvfAJfBpML2r7QNPgFT+Bhz0qS6FQ9OYgKl6Mvljo35hOwA72pCA76o5AT/qAux5ykpwpqCpsy0xtQxc1KrKgUfgUUECnKiLE2fgC1i3HIVoBHwocGLUvqoXmyhmBmwVVdEAxPwPgU3NrWpuQxcdGux8BGJjrkbAlSEFuDY1qW8sNkYhA+MqNza1hWtvEQUju6u24b2GJpE3bJ1zlk2wVP+5JxZPUQCWzTQvaS4ZbNCBDBrH+jwKyZ1Z6QV4+CN+B9ZK/8CQzYBz/d7qKz/V2o0THwHPGgv/tPkN/gKJyWgbaZO05QAAAABJRU5ErkJggg=='
const ICON_2X = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACQAAAAkCAYAAADhAJiYAAACOElEQVR42u2YsWsXMRTHP7k7Z5E6WigU7FZo6STav6FgwUGX0qVLKfYv6N6tcyn+AQ7+CW6OSgdBFFwcpS2itPr75eLyAs80d79cLrrYQLjL+ya577338pIXw/higrYbM1mdOa6SsQZoO7AsciaDiAFsILst79+BSYARIV2EUK2I3Ac2gEfyflfkF8An4A3wCngXGVukeBMsACfApZijr1rgJbA80j2ulUaej4Gv6oMTYCofbqVakU1Uv0tgpxQpT+Z5QKRN0JALiB0Gc2abaUMm9NpwA2uriO3masqvpnviqDaTTEhqCqzK3HWOdl5EVJ9bp/J8HYSEJO0ALAK/lNOGK8jOWGG2Q+6Ah12mq3oIbQK3hIyOV630qToCXh/uf+xpVxyMebwP9+uRQU4+9FbaKyIzibj3zQfSttJ2syJ3DXwM1OyfR6r/UcREXbhTGroA5lJ2Cw/eAc7UJH6iL4FWG5G5BLwNfHEp5japnu594b38rfcRKzIS8HbIikrdhOeVn1TyPq/69eGGEYet0GTaD7ZU/62ID3XhLsVkzUCyDjgG1kS2E1llfXhRDZWoRTWkY5FV4cEMxJOOF0O12IzAi6yyf1ZuCN0Q+q8IuRnYX8GbnlhSjch4U/A6VUNGcvRvKvlz6oRngR/AueDTAbif70qSzqQLCc98u2dP2geejMAPhuZnXnPPgFPgp6RCH4A91W8MXg21tc4aFqX9WUxggruhHNyVutCqC+JZ90MmOIC5wvgf5TcgT1CjSP1aTAAAAABJRU5ErkJggg=='

export interface TrayActions {
  open: (sessionId?: string) => void
  stopAll: () => void
  setAllHidden: (hidden: boolean) => void
  /** Turning proactive mode off wipes what it noticed; turning it on needs the pact, so it opens Settings. */
  setProactive: (on: boolean) => void
  wipeProactive: () => void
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
    const icon = nativeImage.createFromDataURL(ICON_1X)
    icon.addRepresentation({ scaleFactor: 2, dataURL: ICON_2X })
    icon.setTemplateImage(true)
    this.tray = new Tray(icon)
    this.tray.setToolTip('KiroGo')
  }

  /** Rebuild the menu when what it shows changed. */
  update(snap: AppSnapshot): void {
    if (!this.tray) return
    const anyWorking = snap.sessions.some((s) => s.taskRunning)
    const asking = snap.sessions.some((s) => s.approval)
    const p = snap.proactive.settings
    const key = JSON.stringify([snap.sessions.map((s) => [s.id, s.name, status(s)]), snap.allHidden, anyWorking, snap.shortcuts.stopAll, p.on])
    if (key === this.last) return
    this.last = key
    this.tray.setTitle(asking ? ' !' : '')
    const menu = Menu.buildFromTemplate([
      { label: 'Helpers', enabled: false },
      ...snap.sessions.map((s) => ({ label: `${s.name}: ${status(s)}`, click: () => this.actions.open(s.id) })),
      { type: 'separator' },
      { label: 'Open KiroGo', accelerator: snap.shortcuts.panel ?? undefined, click: () => this.actions.open() },
      { label: 'Stop every agent', enabled: anyWorking, accelerator: snap.shortcuts.stopAll ?? undefined, click: () => this.actions.stopAll() },
      { label: snap.allHidden ? 'Show agents' : 'Hide agents', click: () => this.actions.setAllHidden(!snap.allHidden) },
      { type: 'separator' },
      { label: 'Proactive nudges', type: 'checkbox', checked: p.on, click: () => this.actions.setProactive(!p.on) },
      { label: 'Wipe proactive memory', enabled: p.on, click: () => this.actions.wipeProactive() },
      { type: 'separator' },
      { label: 'Quit KiroGo', accelerator: 'Command+Q', click: () => this.actions.quit() },
    ])
    this.tray.setContextMenu(menu)
  }

  dispose(): void {
    this.tray?.destroy()
    this.tray = null
  }
}
