import { app, ipcMain, type IpcMainInvokeEvent } from 'electron'
import { CH } from './channels'
import { Controller } from './controller'

app.setName('KiroGo')

if (!app.requestSingleInstanceLock()) {
  app.quit()
}

let controller: Controller | null = null

/** Only our own bundled pages may call the API. */
function trusted(e: IpcMainInvokeEvent | Electron.IpcMainEvent): boolean {
  const url = e.senderFrame?.url ?? ''
  const dev = process.env.ELECTRON_RENDERER_URL
  return url.startsWith('file://') || (dev !== undefined && url.startsWith(dev))
}

function handle(channel: string, fn: (e: IpcMainInvokeEvent, ...args: unknown[]) => unknown): void {
  ipcMain.handle(channel, (e, ...args) => (trusted(e) && controller ? fn(e, ...args) : undefined))
}

app.whenReady().then(async () => {
  controller = new Controller()
  const c = controller

  handle(CH.getSnapshot, () => c.snapshot())
  handle(CH.sendPrompt, (_e, text) => c.sendPrompt(text))
  handle(CH.stop, () => c.stop())
  handle(CH.resolveApproval, (e, id, approved) => c.resolveApproval(id, approved, !e.senderFrame?.url.includes('overlay')))
  handle(CH.selectBackend, (_e, id) => c.selectBackend(id as 'kiro' | 'codex'))
  handle(CH.recheckSetup, () => c.recheckSetup())
  handle(CH.openPermissionSettings, (_e, kind) => (kind === 'accessibility' || kind === 'screenRecording' ? c.openPermissionSettings(kind) : undefined))
  handle(CH.acceptDisclosure, () => c.acceptDisclosure())
  handle(CH.equipCostume, (_e, id) => c.equip(id))
  handle(CH.clearHistory, () => c.clearHistory())
  handle(CH.togglePanel, () => c.togglePanel())
  ipcMain.on(CH.overlayInteractive, (e, v) => trusted(e) && c.setOverlayInteractive(v))
  ipcMain.on(CH.moveGhostHome, (e, x, y) => trusted(e) && c.setGhostHome(x, y))

  await c.start()

  // Development aid: KIROGO_CAPTURE_DIR=/some/dir saves screenshots of KiroGo's own
  // windows (not the desktop) a few seconds after launch, for UI review.
  const captureDir = process.env.KIROGO_CAPTURE_DIR
  if (captureDir && !app.isPackaged) {
    const { writeFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const { BrowserWindow } = await import('electron')
    setTimeout(async () => {
      for (const win of BrowserWindow.getAllWindows()) {
        const name = win.webContents.getURL().includes('overlay') ? 'overlay' : 'panel'
        if (name === 'panel' && !win.isVisible()) win.showInactive()
        const image = await win.webContents.capturePage()
        writeFileSync(join(captureDir, `${name}.png`), image.toPNG())
        if (name === 'overlay') {
          const info = await win.webContents.executeJavaScript(
            `JSON.stringify({ inner: [innerWidth, innerHeight], ghost: document.querySelector('.overlay__ghost')?.style.transform ?? null, bounds: null })`,
          )
          writeFileSync(join(captureDir, 'overlay.json'), JSON.stringify({ dom: JSON.parse(info), window: win.getBounds() }))
        }
      }
    }, Number(process.env.KIROGO_CAPTURE_DELAY ?? 5000))
  }
})

app.on('second-instance', () => controller?.togglePanel())
app.on('activate', () => controller?.togglePanel())
app.on('before-quit', () => {
  ;(globalThis as { kirogoQuitting?: boolean }).kirogoQuitting = true
  controller?.shutdown()
})
// The ghost lives on without windows focused; only Quit ends the app.
app.on('window-all-closed', () => {})

// Never let a renderer open new windows or navigate away from bundled pages.
app.on('web-contents-created', (_e, contents) => {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  contents.on('will-navigate', (event) => event.preventDefault())
})
