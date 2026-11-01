import { app, ipcMain, shell, type IpcMainInvokeEvent } from 'electron'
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
  handle(CH.createGhost, () => void c.createGhost())
  handle(CH.closeGhost, (_e, id) => c.closeGhost(id))
  handle(CH.selectGhost, (_e, id) => c.selectGhost(id))
  handle(CH.openGhost, (_e, id) => c.openGhost(id))
  handle(CH.sendPrompt, (_e, id, text, options) => c.sendPrompt(id, text, options))
  handle(CH.stop, (_e, id) => c.stop(id))
  handle(CH.resolveApproval, (_e, id, approved) => c.resolveApproval(id, approved))
  handle(CH.selectBackend, (_e, id) => (id === 'kiro' || id === 'claude' || id === 'codex' ? c.selectBackend(id) : undefined))
  handle(CH.recheckSetup, () => c.recheckSetup())
  handle(CH.openPermissionSettings, (_e, kind) => (kind === 'accessibility' || kind === 'screenRecording' ? c.openPermissionSettings(kind) : undefined))
  handle(CH.acceptDisclosure, () => c.acceptDisclosure())
  handle(CH.setApprovalMode, (_e, mode) => c.setApprovalMode(mode))
  handle(CH.equipCostume, (_e, id, costumeId) => c.equip(id, costumeId))
  handle(CH.equipHair, (_e, id, hairId) => c.equipHair(id, hairId))
  handle(CH.buyItem, (_e, itemId) => c.buyItem(itemId))
  handle(CH.setPersonality, (_e, id, personality) => c.setPersonality(id, personality))
  handle(CH.setGhostBackend, (_e, id, backendId) => c.setGhostBackend(id, backendId))
  handle(CH.clearHistory, (_e, id) => c.clearHistory(id))
  handle(CH.renameGhost, (_e, id, name) => c.renameGhost(id, name))
  handle(CH.newChat, (_e, id) => c.newChat(id))
  handle(CH.setLab, (_e, id, on) => c.setLab(id, on))
  handle(CH.hidePanel, () => c.hidePanel())
  handle(CH.openChat, (_e, id, chatId) => c.openChat(id, chatId))
  handle(CH.deleteChat, (_e, id, chatId) => c.deleteChat(id, chatId))
  handle(CH.setGhostHidden, (_e, id, hidden) => c.setGhostHidden(id, hidden))
  handle(CH.setAllHidden, (_e, hidden) => c.setAllHidden(hidden))
  handle(CH.startDictation, () => c.startDictation())
  handle(CH.stopDictation, () => c.stopDictation())
  handle(CH.cancelDictation, () => c.cancelDictation())
  handle(CH.openPanel, (_e, id) => c.openPanel(id))
  ipcMain.on(CH.hideQuickBar, (e) => trusted(e) && c.hideQuickBar())
  ipcMain.on(CH.resizeQuickBar, (e, h) => trusted(e) && typeof h === 'number' && Number.isFinite(h) && c.resizeQuickBar(h))
  ipcMain.on(CH.overlayInteractive, (e, v) => trusted(e) && c.setOverlayInteractive(v))
  ipcMain.on(CH.moveGhostHome, (e, id, x, y) => trusted(e) && c.setGhostHome(id, x, y))

  await c.start()

  // Development aid: KIROGO_CAPTURE_DIR=/some/dir saves screenshots of KiroGo's own
  // windows (not the desktop) a few seconds after launch, for UI review.
  const captureDir = process.env.KIROGO_CAPTURE_DIR
  if (captureDir && !app.isPackaged) {
    const { writeFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const { BrowserWindow } = await import('electron')
    // KIROGO_CAPTURE_GHOSTS=n makes sure at least n ghosts exist before the capture.
    const wanted = Math.min(5, Number(process.env.KIROGO_CAPTURE_GHOSTS ?? 0))
    for (let i = c.snapshot().sessions.length; i < wanted; i++) c.createGhost(false)
    setTimeout(async () => {
      // KIROGO_CAPTURE_OPEN=1 opens the selected ghost's panel the way a ghost click does,
      // then records where the panel sits and what has focus.
      if (process.env.KIROGO_CAPTURE_OPEN) {
        const snap = c.snapshot()
        c.hidePanel()
        c.openGhost(snap.selectedId)
        await new Promise((r) => setTimeout(r, 900))
        const panel = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('panel'))
        if (panel) {
          const focused = await panel.webContents.executeJavaScript(`document.activeElement?.id || document.activeElement?.tagName`)
          const { screen } = await import('electron')
          writeFileSync(join(captureDir, 'open.json'), JSON.stringify({ focused, bounds: panel.getBounds(), workArea: screen.getPrimaryDisplay().workArea, isFocused: panel.isFocused() }))
        }
      }
      // KIROGO_CAPTURE_SYSTEM=1 also takes a system screenshot, to check the ghosts stay out of it.
      if (process.env.KIROGO_CAPTURE_SYSTEM) {
        const { execFile } = await import('node:child_process')
        await new Promise((r) => execFile('/usr/sbin/screencapture', ['-x', '-m', join(captureDir, 'system.png')], () => r(null)))
      }
      for (const win of BrowserWindow.getAllWindows()) {
        const url = win.webContents.getURL()
        const name = url.includes('overlay') ? 'overlay' : url.includes('quickbar') ? 'quickbar' : 'panel'
        if (name !== 'overlay' && !win.isVisible()) win.showInactive()
        // KIROGO_CAPTURE_DRAFT types a draft (\n for new lines) into the panel's composer first.
        const draft = process.env.KIROGO_CAPTURE_DRAFT
        if (name === 'panel' && draft) {
          await win.webContents.executeJavaScript(
            `(() => { const el = document.querySelector('#task-input'); if (!el) return; const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set; set.call(el, ${JSON.stringify(draft.replace(/\\n/g, '\n'))}); el.dispatchEvent(new Event('input', { bubbles: true })) })()`,
          )
          await new Promise((r) => setTimeout(r, 300))
          const h = await win.webContents.executeJavaScript(`JSON.stringify({ style: document.querySelector('#task-input')?.style.height, actual: document.querySelector('#task-input')?.getBoundingClientRect().height, scroll: document.querySelector('#task-input')?.scrollHeight })`)
          writeFileSync(join(captureDir, 'composer.json'), h)
        }
        // KIROGO_CAPTURE_CLICK=<css selector> clicks something in the panel first (to open a menu).
        if (name === 'panel' && process.env.KIROGO_CAPTURE_CLICK) {
          await win.webContents.executeJavaScript(`document.querySelector(${JSON.stringify(process.env.KIROGO_CAPTURE_CLICK)})?.click()`)
          await new Promise((r) => setTimeout(r, 400))
        }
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
  // Links in ghost replies open in the user's browser. Only web and mail links; the
  // renderer's Markdown parser already drops anything else.
  contents.setWindowOpenHandler(({ url }) => {
    if (/^(https?:\/\/|mailto:)/i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  contents.on('will-navigate', (event) => event.preventDefault())
})
