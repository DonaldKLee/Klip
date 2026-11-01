/**
 * Three windows:
 * - overlay: transparent, click-through, covers the primary display, sits above
 *   full-screen apps on every Space. It never takes focus, so clicking the ghost or its
 *   approval bubble leaves the app the ghost is working in focused.
 * - panel: an ordinary window for chat, activity, wardrobe and settings.
 * - quick bar: a floating, non-activating bar summoned by a global shortcut, for asking
 *   a ghost something (typed or spoken) without leaving the app the user is in.
 */

import { join } from 'node:path'
import { BrowserWindow, screen, type Rectangle } from 'electron'
import type { AppSnapshot } from '@shared/ipc'

const PANEL_WIDTH = 400
const PANEL_HEIGHT = 640
const QUICK_WIDTH = 640
const QUICK_MIN_HEIGHT = 64
const QUICK_MAX_HEIGHT = 520
const GHOST_SIZE = 72
const EDGE = 24

function preloadPath(): string {
  return join(__dirname, '../preload/index.js')
}

function load(win: BrowserWindow, page: 'overlay' | 'panel' | 'quickbar'): void {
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
  quickBar: BrowserWindow | null = null
  private quickBarLoaded = false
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
      // Glass: the native sidebar blur, tinted by the renderer with the selected ghost's color.
      transparent: true,
      backgroundColor: '#00000000',
      vibrancy: 'under-window',
      visualEffectState: 'active',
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

  createQuickBar(): BrowserWindow {
    const win = new BrowserWindow({
      width: QUICK_WIDTH,
      height: QUICK_MIN_HEIGHT,
      show: false,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      vibrancy: 'popover',
      visualEffectState: 'active',
      roundedCorners: true,
      hasShadow: true,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      // NSPanel, non-activating: typing works while the user's app stays the active one.
      type: 'panel',
      webPreferences,
    })
    win.setAlwaysOnTop(true, 'pop-up-menu')
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
    // Same as the other windows: KiroGo stays out of screenshots, including Glance's.
    win.setContentProtection(true)
    // Like Spotlight: clicking anywhere else puts it away.
    win.on('blur', () => win.hide())
    win.webContents.once('did-finish-load', () => {
      this.quickBarLoaded = true
    })
    load(win, 'quickbar')
    this.quickBar = win
    return win
  }

  showQuickBar(onShown: () => void): void {
    const win = this.quickBar ?? this.createQuickBar()
    const wa = screen.getPrimaryDisplay().workArea
    const [w] = win.getSize() as [number, number]
    win.setPosition(Math.round(wa.x + (wa.width - w) / 2), Math.round(wa.y + wa.height * 0.18))
    win.show()
    win.focus()
    if (this.quickBarLoaded) onShown()
    else win.webContents.once('did-finish-load', onShown)
  }

  hideQuickBar(): void {
    if (this.quickBar?.isVisible()) this.quickBar.hide()
  }

  quickBarVisible(): boolean {
    return Boolean(this.quickBar?.isVisible())
  }

  /** The quick bar grows with its reply. */
  resizeQuickBar(height: number): void {
    const win = this.quickBar
    if (!win || win.isDestroyed()) return
    const h = Math.round(Math.min(QUICK_MAX_HEIGHT, Math.max(QUICK_MIN_HEIGHT, height)))
    const [w, current] = win.getContentSize() as [number, number]
    if (current !== h) win.setContentSize(w, h)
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

  broadcast(channel: string, payload: AppSnapshot | unknown): void {
    for (const win of [this.overlay, this.panel, this.quickBar]) {
      if (win && !win.isDestroyed()) win.webContents.send(channel, payload)
    }
  }
}
