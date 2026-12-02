/**
 * Three windows:
 * - overlay: one per display; transparent, click-through, sits above
 *   full-screen apps on every Space. It never takes focus, so clicking the ghost or its
 *   approval bubble leaves the app the ghost is working in focused.
 * - panel: an ordinary window for chat, activity, wardrobe and settings. It always opens
 *   in the same place, centered on the screen like the quick bar, so it never jumps to
 *   wherever the clicked ghost happens to be.
 * - quick bar: a floating, non-activating bar summoned by a global shortcut, for asking
 *   a ghost something (typed or spoken) without leaving the app the user is in. The user
 *   can drag it anywhere; it opens there again until Klip quits.
 */

import { PANEL_OPACITY_SCANNING } from '@shared/scan'
import { hideOnBlur } from '@shared/quickbar-blur'
import { join } from 'node:path'
import { BrowserWindow, screen, type Rectangle } from 'electron'
import { dockHome, dockSideAt, peekArea, peekEdgeAt, peekHome, type Dock, type Peek } from '@shared/ghosts'
import type { AppSnapshot } from '@shared/ipc'
import type { WindowKind } from '@shared/project'

/** Wide enough for the sidebar layout (ghosts and chats beside the conversation). */
const PANEL_WIDTH = 860
const PANEL_HEIGHT = 720
const PANEL_MARGIN = 48
/** A second open/toggle this soon after the panel showed is ignored. */
const PANEL_SETTLE_MS = 600
const QUICK_WIDTH = 640
const QUICK_MIN_HEIGHT = 64
const QUICK_MAX_HEIGHT = 520
/** The quick bar's top edge, as a share of the work area: low, near where the eye already is. */
const QUICK_TOP = 0.64
const QUICK_BOTTOM_GAP = 24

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
  // Hidden windows (the panel and quick bar, most of the day) slow their timers and stop
  // drawing; snapshots still arrive over IPC. Only the overlay is never throttled: it shows
  // every action as it happens (tenet 1). See docs/23-energy.md.
  backgroundThrottling: true,
}

const overlayPreferences = { ...webPreferences, backgroundThrottling: false }

function contains(r: Rectangle, p: { x: number; y: number }): boolean {
  return p.x >= r.x && p.y >= r.y && p.x < r.x + r.width && p.y < r.y + r.height
}

export interface DisplayRect {
  x: number
  y: number
  width: number
  height: number
}

export class Windows {
  /** One overlay per display, keyed by display id. Each draws every ghost in global coordinates. */
  private overlays = new Map<number, BrowserWindow>()
  panel: BrowserWindow | null = null
  quickBar: BrowserWindow | null = null
  /** Klip's own windows are faded while an agent reads a window (D60). */
  private dimmed = false
  private fades = new Map<BrowserWindow, NodeJS.Timeout>()
  private quickBarLoaded = false
  /** Called whenever the quick bar is put away, by the user or by Klip. */
  onQuickBarHide: (() => void) | null = null
  /** Where the quick bar opened. A long reply only pushes it up as far as it has to. */
  private quickTop: { y: number; bottom: number } = { y: 0, bottom: 0 }
  /** Where the user dragged the quick bar, if they did. */
  private quickMoved: { x: number; y: number } | null = null
  private quickDragging = false
  /**
   * Keep Klip's ghosts and quick bar out of screenshots, screen recordings and screen sharing
   * (NSWindowSharingNone). Also keeps the ghosts out of Klip's own screen looks. Set from the
   * user's "Hide Klip from screenshots" setting; the panel window is never protected.
   */
  private hideFromCapture: boolean
  /** True while a ghost holds the desktop. The quick bar stays open then (quickbar-during-possession). */
  private desktopHeld = false
  /** Overlays (by webContents id) whose pointer is over a ghost or its bubble. */
  private interactive = new Set<number>()
  private forceClickThrough = false
  private watchingDisplays = false
  /** Called after displays are added, removed or rearranged. */
  onDisplaysChanged: () => void = () => {}
  onPanelShownOrHidden: () => void = () => {}

  constructor(hideFromCapture: boolean) {
    this.hideFromCapture = hideFromCapture
  }

  /**
   * The user changed "Hide Klip from screenshots": remember it for windows made later, and apply
   * it to the ghost overlays and the quick bar now, so it takes effect with no restart. The panel
   * is left unprotected.
   */
  setHideFromCapture(on: boolean): void {
    this.hideFromCapture = on
    for (const win of [...this.overlays.values(), this.quickBar]) {
      if (win && !win.isDestroyed()) win.setContentProtection(on)
    }
  }

  displayBounds(): Rectangle {
    return screen.getPrimaryDisplay().bounds
  }

  /** Every display's bounds, in global points (the primary display's top-left is 0, 0). */
  displays(): DisplayRect[] {
    return screen.getAllDisplays().map((d) => ({ ...d.bounds }))
  }

  /** The nth desktop ghost's resting spot, in global points. */
  dockSpot(dock: Dock, slot: number): { x: number; y: number } {
    const d = screen.getAllDisplays().find((x) => x.id === dock.displayId) ?? screen.getPrimaryDisplay()
    return dockHome(d.workArea, dock.side, slot)
  }

  /** The nth agent's spot against its screen edge in peek mode, in global points. */
  peekSpot(peek: Peek, slot: number): { x: number; y: number } {
    const d = screen.getAllDisplays().find((x) => x.id === peek.displayId) ?? screen.getPrimaryDisplay()
    return peekHome(peekArea(d.bounds, d.workArea, peek.edge), peek.edge, slot)
  }

  /** The edge nearest to a point, for an agent dropped there in peek mode. */
  peekAt(x: number, y: number): Peek {
    const d = screen.getDisplayNearestPoint({ x: Math.round(x), y: Math.round(y) })
    return { edge: peekEdgeAt(d.workArea, x, y), displayId: d.id }
  }

  /** The dock nearest to a point, for a ghost dropped there. */
  dockAt(x: number, y: number): Dock {
    const d = screen.getDisplayNearestPoint({ x: Math.round(x), y: Math.round(y) })
    return { side: dockSideAt(d.workArea, x), displayId: d.id }
  }

  /** Create an overlay for each display, and keep them matched as displays come and go. */
  createOverlays(): void {
    this.syncOverlays()
    if (this.watchingDisplays) return
    this.watchingDisplays = true
    const sync = () => this.syncOverlays()
    screen.on('display-metrics-changed', sync)
    screen.on('display-added', sync)
    screen.on('display-removed', sync)
  }

  private syncOverlays(): void {
    const displays = screen.getAllDisplays()
    for (const [id, win] of this.overlays) {
      if (displays.some((d) => d.id === id) && !win.isDestroyed()) continue
      this.interactive.delete(win.webContents.id)
      if (!win.isDestroyed()) win.destroy()
      this.overlays.delete(id)
    }
    for (const d of displays) {
      const win = this.overlays.get(d.id)
      if (win) win.setBounds(d.bounds)
      else this.overlays.set(d.id, this.createOverlay(d.bounds))
    }
    this.onDisplaysChanged()
  }

  private createOverlay(b: Rectangle): BrowserWindow {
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
      // The overlay is never the active window, so without this macOS spends the first
      // click on a ghost or bubble activating it, and only the second one lands.
      acceptFirstMouse: true,
      skipTaskbar: true,
      show: false,
      type: 'panel',
      enableLargerThanScreen: true,
      webPreferences: overlayPreferences,
    })
    win.setAlwaysOnTop(true, 'screen-saver')
    // Keep the ghosts out of screenshots and screen recordings (NSWindowSharingNone), when the setting is on.
    win.setContentProtection(this.hideFromCapture)
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
    win.setIgnoreMouseEvents(true, { forward: true })
    win.once('ready-to-show', () => win.showInactive())
    load(win, 'overlay')
    return win
  }

  /** Fade the chat and the quick bar while an agent scans a window, so what it reads shows through; back to full after. */
  dimPanel(on: boolean): void {
    if (on === this.dimmed) return
    this.dimmed = on
    for (const win of [this.panel, this.quickBar]) this.fadeTo(win, on ? PANEL_OPACITY_SCANNING : 1)
  }

  private fadeTo(win: BrowserWindow | null, to: number): void {
    if (!win || win.isDestroyed()) return
    const prior = this.fades.get(win)
    if (prior) clearInterval(prior)
    const from = win.getOpacity()
    const STEPS = 6
    let step = 0
    const timer = setInterval(() => {
      step++
      if (win.isDestroyed()) {
        clearInterval(timer)
        this.fades.delete(win)
        return
      }
      win.setOpacity(step >= STEPS ? to : from + ((to - from) * step) / STEPS)
      if (step >= STEPS) {
        clearInterval(timer)
        this.fades.delete(win)
      }
    }, 30)
    this.fades.set(win, timer)
  }

  createPanel(): BrowserWindow {
    const size = this.panelSize()
    const win = new BrowserWindow({
      width: size.width,
      height: size.height,
      minWidth: 360,
      minHeight: 520,
      show: false,
      title: 'Klip',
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
    win.on('focus', () => {
      this.panelFocusedAt = Date.now()
    })
    // The overlay hides a finished ghost's bubble while its chat is on screen.
    for (const ev of ['show', 'hide'] as const) win.on(ev as 'show', () => this.onPanelShownOrHidden())
    load(win, 'panel')
    this.panel = win
    if (this.dimmed) win.setOpacity(PANEL_OPACITY_SCANNING)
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
    // Same as the overlay: Klip stays out of screenshots, including Glance's, when the setting is on.
    win.setContentProtection(this.hideFromCapture)
    // Like Spotlight: clicking anywhere else puts it away. While a ghost holds the desktop the
    // bar stays open instead, so the user can add a next step while watching it work (the ghost
    // bringing its target app forward would otherwise blur and dismiss the bar).
    win.on('blur', () => {
      if (hideOnBlur(this.desktopHeld)) win.hide()
    })
    win.on('hide', () => this.onQuickBarHide?.())
    // will-move fires only for the user's own drags, never for setPosition or setBounds.
    win.on('will-move', () => {
      this.quickDragging = true
    })
    win.on('moved', () => {
      if (!this.quickDragging) return
      this.quickDragging = false
      const b = win.getBounds()
      this.quickMoved = { x: b.x, y: b.y }
      this.quickTop = { y: b.y, bottom: this.workBottom(b) }
    })
    win.webContents.once('did-finish-load', () => {
      this.quickBarLoaded = true
    })
    load(win, 'quickbar')
    this.quickBar = win
    if (this.dimmed) win.setOpacity(PANEL_OPACITY_SCANNING)
    return win
  }

  showQuickBar(onShown: () => void): void {
    const win = this.quickBar ?? this.createQuickBar()
    const [w, h] = win.getSize() as [number, number]
    const moved = this.quickMoved
    // Where the user left it, while that spot is still on a display.
    if (moved && screen.getAllDisplays().some((d) => contains(d.workArea, moved))) {
      this.quickTop = { y: moved.y, bottom: this.workBottom({ ...moved, width: w, height: h }) }
      win.setPosition(moved.x, Math.min(this.quickTop.y, this.quickTop.bottom - h))
    } else {
      const wa = screen.getPrimaryDisplay().workArea
      this.quickTop = { y: Math.round(wa.y + wa.height * QUICK_TOP), bottom: wa.y + wa.height - QUICK_BOTTOM_GAP }
      win.setPosition(Math.round(wa.x + (wa.width - w) / 2), Math.min(this.quickTop.y, this.quickTop.bottom - h))
    }
    win.show()
    win.focus()
    if (this.quickBarLoaded) onShown()
    else win.webContents.once('did-finish-load', onShown)
  }

  hideQuickBar(): void {
    if (this.quickBar?.isVisible()) this.quickBar.hide()
  }

  /**
   * Called when a ghost takes or releases the desktop. While held, the quick bar stays open on
   * blur (R1). On release, a bar the user already clicked away from goes away, so releasing the
   * desktop returns it to normal Spotlight-style dismissal.
   */
  setDesktopHeld(held: boolean): void {
    this.desktopHeld = held
    const win = this.quickBar
    if (!held && win && !win.isDestroyed() && win.isVisible() && !win.isFocused()) win.hide()
  }

  /** The lowest the quick bar's bottom edge may go on the display it is on. */
  private workBottom(b: Rectangle): number {
    const wa = screen.getDisplayMatching(b).workArea
    return wa.y + wa.height - QUICK_BOTTOM_GAP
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
    if (current === h) return
    const { x } = win.getBounds()
    win.setBounds({ x, y: Math.min(this.quickTop.y, this.quickTop.bottom - h), width: w, height: h })
  }

  /** The panel's opening size: large, but never more than the screen minus a margin. */
  private panelSize(): { width: number; height: number } {
    const wa = screen.getPrimaryDisplay().workArea
    return {
      width: Math.min(PANEL_WIDTH, wa.width - PANEL_MARGIN * 2),
      height: Math.min(PANEL_HEIGHT, wa.height - PANEL_MARGIN * 2),
    }
  }

  /** Centered on the primary display's work area, every time it opens. */
  private placePanel(): void {
    const win = this.panel
    if (!win) return
    const wa = screen.getPrimaryDisplay().workArea
    const { width, height } = this.panelSize()
    win.setBounds({ x: Math.round(wa.x + (wa.width - width) / 2), y: Math.round(wa.y + (wa.height - height) / 2), width, height })
  }

  /**
   * Open the panel in its fixed spot. With focus, the renderer is told to put the cursor
   * in the message box (and to show `view`), so the user can type straight away.
   */
  showPanel(focus = true, view: 'chat' | 'settings' = 'chat'): void {
    const win = this.panel ?? this.createPanel()
    this.panelShownAt = Date.now()
    if (!win.isVisible()) this.placePanel()
    if (focus) {
      win.show()
      win.focus()
      const send = () => win.webContents.send('kirogo:panel-shown', { view })
      if (win.webContents.isLoading()) win.webContents.once('did-finish-load', send)
      else send()
    } else win.showInactive()
  }

  /** When the panel was last asked to show. */
  private panelShownAt = 0

  /**
   * The panel was shown a moment ago. A second "open" signal in that window (a doubled click, the
   * app activating because the panel took focus, a key repeat) is the same gesture, and treating
   * it as "toggle" would close the panel it just opened.
   */
  panelJustShown(): boolean {
    return Date.now() - this.panelShownAt < PANEL_SETTLE_MS
  }

  /** When the panel last became the focused window. */
  private panelFocusedAt = 0

  /**
   * The panel took focus a moment ago. Pressing on a ghost while another app is in front activates
   * Klip, and macOS hands focus back to the open panel before the click ends: the panel was not
   * open to the user when they clicked, so the click must show it, not close it.
   */
  panelJustFocused(): boolean {
    return Date.now() - this.panelFocusedAt < PANEL_SETTLE_MS
  }

  togglePanel(): void {
    const win = this.panel
    if (this.panelJustShown()) return
    if (win && win.isVisible() && win.isFocused()) win.hide()
    else this.showPanel(true)
  }

  hidePanel(): void {
    if (this.panel?.isVisible()) this.panel.hide()
  }

  panelVisible(): boolean {
    return Boolean(this.panel && !this.panel.isDestroyed() && this.panel.isVisible())
  }

  panelOpen(): boolean {
    return Boolean(this.panel?.isVisible() && this.panel.isFocused())
  }

  /** The panel stays where it is when the selected ghost changes (it used to follow). */
  followSelection(): void {}

  /** An overlay reports when the pointer is over a ghost or its bubble. */
  setInteractive(webContentsId: number, interactive: boolean): void {
    if (interactive) this.interactive.add(webContentsId)
    else this.interactive.delete(webContentsId)
    this.applyMouse()
  }

  /** While the ghost possesses the cursor, every click must pass through the overlay. */
  setForceClickThrough(force: boolean): void {
    if (this.forceClickThrough === force) return
    this.forceClickThrough = force
    this.applyMouse()
  }

  private applyMouse(): void {
    for (const win of this.overlays.values()) {
      if (win.isDestroyed()) continue
      if (this.interactive.has(win.webContents.id) && !this.forceClickThrough) win.setIgnoreMouseEvents(false)
      else win.setIgnoreMouseEvents(true, { forward: true })
    }
  }

  /** Send each window the payload for its kind, built once per kind. */
  broadcastWith(channel: string, make: (kind: WindowKind) => unknown): void {
    const made = new Map<WindowKind, unknown>()
    const get = (k: WindowKind) => (made.has(k) ? made.get(k) : (made.set(k, make(k)), made.get(k)))
    for (const win of this.overlays.values()) if (!win.isDestroyed()) win.webContents.send(channel, get('overlay'))
    if (this.panel && !this.panel.isDestroyed()) this.panel.webContents.send(channel, get('panel'))
    if (this.quickBar && !this.quickBar.isDestroyed()) this.quickBar.webContents.send(channel, get('quickbar'))
  }

  broadcast(channel: string, payload: AppSnapshot | unknown): void {
    for (const win of [...this.overlays.values(), this.panel, this.quickBar]) {
      if (win && !win.isDestroyed()) win.webContents.send(channel, payload)
    }
  }
}
