/**
 * Two windows:
 * - overlay: transparent, click-through, covers the primary display, sits above
 *   full-screen apps on every Space. It never takes focus, so clicking the ghost or its
 *   approval bubble leaves the app the ghost is working in focused.
 * - panel: an ordinary window for chat, activity, wardrobe and settings.
 */

import { join } from 'node:path'
import { BrowserWindow, screen, type Rectangle } from 'electron'
import type { AppSnapshot } from '@shared/ipc'

const PANEL_WIDTH = 400
const PANEL_HEIGHT = 640
const GHOST_SIZE = 72
const EDGE = 24

function preloadPath(): string {
  return join(__dirname, '../preload/index.js')
}

function load(win: BrowserWindow, page: 'overlay' | 'panel'): void {
  const devUrl = process.env.ELECTRON_RENDERER_URL
  if (devUrl) void win.loadURL(`${devUrl}/${page}.html`)
  else void win.loadFile(join(__dirname, `../renderer/${page}.html`))
}

const webPreferences = {
  preload: preloadPath(),
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
  spellcheck: false,
  backgroundThrottling: false,
}

export class Windows {
  overlay: BrowserWindow | null = null
  panel: BrowserWindow | null = null
  private interactive = false
  private forceClickThrough = false

  /** `getAnchor` gives the selected ghost's position, so the panel opens beside it. */
  constructor(private getAnchor: () => { x: number; y: number } | null) {}

  displayBounds(): Rectangle {
    return screen.getPrimaryDisplay().bounds
  }

  /** Resting spot for the nth ghost: along the bottom edge, from the right corner leftwards. */
  defaultHome(index = 0): { x: number; y: number } {
    const d = screen.getPrimaryDisplay()
    const wa = d.workArea
    return { x: wa.x + wa.width - GHOST_SIZE - EDGE - d.bounds.x - index * (GHOST_SIZE + 40), y: wa.y + wa.height - GHOST_SIZE - EDGE - d.bounds.y }
  }

  /** Keep a saved position on the current display. */
  fitHome(saved: { x: number; y: number } | null, index: number): { x: number; y: number } {
    const b = this.displayBounds()
    if (saved && saved.x >= 0 && saved.y >= 0 && saved.x <= b.width - GHOST_SIZE && saved.y <= b.height - GHOST_SIZE) return saved
    return this.defaultHome(index)
  }

  home(): { x: number; y: number } {
    return this.getAnchor() ?? this.defaultHome()
  }

  createOverlay(): BrowserWindow {
    const b = this.displayBounds()
    const win = new BrowserWindow({
      x: b.x,
      y: b.y,
      width: b.width,
      height: b.height,
      transparent: true,
      backgroundColor: '#00000000',
      frame: false,
      hasShadow: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      focusable: false,
      skipTaskbar: true,
      show: false,
      type: 'panel',
      enableLargerThanScreen: true,
      webPreferences,
    })
    win.setAlwaysOnTop(true, 'screen-saver')
    // Keep the ghosts out of screenshots and screen recordings (NSWindowSharingNone).
    win.setContentProtection(true)
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
    win.setIgnoreMouseEvents(true, { forward: true })
    win.once('ready-to-show', () => win.showInactive())
    load(win, 'overlay')
    this.overlay = win

    const fit = () => {
      const nb = this.displayBounds()
      win.setBounds(nb)
    }
    screen.on('display-metrics-changed', fit)
    screen.on('display-added', fit)
    screen.on('display-removed', fit)
    return win
  }

  createPanel(): BrowserWindow {
    const win = new BrowserWindow({
      width: PANEL_WIDTH,
      height: PANEL_HEIGHT,
      minWidth: 360,
      minHeight: 520,
      show: false,
      title: 'KiroGo',
      titleBarStyle: 'hiddenInset',
      trafficLightPosition: { x: 16, y: 18 },
      fullscreenable: false,
      backgroundColor: '#17151f',
      webPreferences,
    })
    win.on('close', (e) => {
      // Closing hides the panel; quitting goes through the app menu.
      if (!(globalThis as { kirogoQuitting?: boolean }).kirogoQuitting) {
        e.preventDefault()
        win.hide()
      }
    })
    load(win, 'panel')
    this.panel = win
    return win
  }

  private placePanel(): void {
    const win = this.panel
    if (!win) return
    const b = this.displayBounds()
    const wa = screen.getPrimaryDisplay().workArea
    const home = this.home()
    const [w, h] = win.getSize() as [number, number]
    // Beside the ghost, on the side with more room.
    const left = home.x + b.x > wa.x + wa.width / 2
    const x = left ? home.x + b.x - w - 12 : home.x + b.x + GHOST_SIZE + 12
    const y = Math.min(Math.max(home.y + b.y + GHOST_SIZE - h, wa.y + 8), wa.y + wa.height - h - 8)
    win.setPosition(Math.round(Math.max(wa.x + 8, Math.min(x, wa.x + wa.width - w - 8))), Math.round(y))
  }

  showPanel(focus = true): void {
    const win = this.panel ?? this.createPanel()
    if (!win.isVisible()) this.placePanel()
    if (focus) win.show()
    else win.showInactive()
  }

  togglePanel(): void {
    const win = this.panel
    if (win && win.isVisible() && win.isFocused()) win.hide()
    else this.showPanel(true)
  }

  panelOpen(): boolean {
    return Boolean(this.panel?.isVisible() && this.panel.isFocused())
  }

  /** Move an open panel next to the newly selected ghost. */
  followSelection(): void {
    if (this.panel?.isVisible()) this.placePanel()
  }

  /** The renderer reports when the pointer is over the ghost or its bubble. */
  setInteractive(interactive: boolean): void {
    this.interactive = interactive
    this.applyMouse()
  }

  /** While the ghost possesses the cursor, every click must pass through the overlay. */
  setForceClickThrough(force: boolean): void {
    if (this.forceClickThrough === force) return
    this.forceClickThrough = force
    this.applyMouse()
  }

  private applyMouse(): void {
    const win = this.overlay
    if (!win || win.isDestroyed()) return
    if (this.interactive && !this.forceClickThrough) win.setIgnoreMouseEvents(false)
    else win.setIgnoreMouseEvents(true, { forward: true })
  }

  broadcast(channel: string, payload: AppSnapshot): void {
    for (const win of [this.overlay, this.panel]) {
      if (win && !win.isDestroyed()) win.webContents.send(channel, payload)
    }
  }
}
