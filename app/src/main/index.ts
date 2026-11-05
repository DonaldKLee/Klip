import { app, ipcMain, powerMonitor, shell, type IpcMainInvokeEvent } from 'electron'
import { join } from 'node:path'
import { CH } from './channels'
import { Controller } from './controller'
import { cleanProactiveLeftovers } from './proactive/cleanup'

app.setName('Klip')
// Data stays in the folder from before the rename, so chats, settings and the agent hook script keep working.
app.setPath('userData', join(app.getPath('appData'), 'KiroGo'))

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
  cleanProactiveLeftovers(app.getPath('userData'))
  controller = new Controller()
  const c = controller

  // Proactive context is wiped first thing on each of these, before any other work (section 8.6).
  powerMonitor.on('suspend', () => c.proactive.wipe('sleep'))
  powerMonitor.on('lock-screen', () => c.proactive.wipe('lock'))
  powerMonitor.on('shutdown', () => c.proactive.wipe('shutdown'))
  powerMonitor.on('resume', () => c.proactive.resume())
  powerMonitor.on('unlock-screen', () => c.proactive.resume())

  handle(CH.getSnapshot, () => c.snapshot())
  handle(CH.setProactive, (_e, patch) => c.proactive.setSettings(patch))
  handle(CH.acceptPact, () => c.proactive.acceptPact())
  handle(CH.wipeProactive, () => c.proactive.wipe('user'))
  handle(CH.clearSnoozes, () => c.proactive.clearSnoozes())
  handle(CH.chooseNudge, (_e, id, choice) => c.proactive.choose(id, choice))
  handle(CH.dismissNudge, (_e, id) => c.proactive.dismiss(id))
  handle(CH.saveRecipe, (_e, recipe) => c.proactive.saveRecipe(recipe))
  handle(CH.setRecipeEnabled, (_e, id, on) => c.proactive.setRecipeEnabled(id, on))
  handle(CH.deleteRecipe, (_e, id) => c.proactive.deleteRecipe(id))
  handle(CH.resolveRecipeCard, (_e, id, approved, auto) => c.resolveRecipeCard(id, approved, auto))
  handle(CH.installAgentHooks, (_e, agent) => c.prepareAgentHooks(agent))
  handle(CH.confirmAgentHooks, (_e, id) => c.confirmAgentHooks(id))
  handle(CH.removeAgentHooks, (_e, agent) => c.removeAgentHooks(agent))
  handle(CH.createGhost, (_e, templateId) => void c.createGhost(true, templateId))
  handle(CH.closeGhost, (_e, id) => c.closeGhost(id))
  handle(CH.selectGhost, (_e, id) => c.selectGhost(id))
  handle(CH.reorderGhosts, (_e, ids) => c.reorderGhosts(ids))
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
  handle(CH.seenStyle, () => c.seenStyle())
  handle(CH.setPersonality, (_e, id, personality) => c.setPersonality(id, personality))
  handle(CH.setGhostBackend, (_e, id, backendId) => c.setGhostBackend(id, backendId))
  handle(CH.setGhostModel, (_e, id, choice) => c.setGhostModel(id, choice))
  handle(CH.setGhostAsk, (_e, id, ask) => c.setGhostAsk(id, ask))
  handle(CH.setGhostRole, (_e, id, role) => c.setGhostRole(id, role))
  handle(CH.setGhostLookOnly, (_e, id, lookOnly) => c.setGhostLookOnly(id, lookOnly))
  handle(CH.enableRemoteControl, (_e, id) => c.enableRemoteControl(id))
  handle(CH.stopAll, () => c.stopAll())
  handle(CH.refreshUsage, (_e, agent) => c.refreshUsage(agent))
  handle(CH.refreshModels, (_e, agent, force) => c.refreshModels(agent, force))
  handle(CH.clearHistory, (_e, id) => c.clearHistory(id))
  handle(CH.renameGhost, (_e, id, name) => c.renameGhost(id, name))
  handle(CH.setGhostLook, (_e, id, look) => c.setGhostLook(id, look))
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
  ipcMain.on(CH.overlayInteractive, (e, v) => trusted(e) && c.setOverlayInteractive(e.sender.id, v))
  ipcMain.on(CH.dockGhosts, (e, x, y) => trusted(e) && c.dockGhosts(x, y))

  await c.start()

  // Development aid: KIROGO_CAPTURE_DIR=/some/dir saves screenshots of Klip's own
  // windows (not the desktop) a few seconds after launch, for UI review.
  const captureDir = process.env.KIROGO_CAPTURE_DIR
  if (captureDir && !app.isPackaged) {
    const { writeFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const { BrowserWindow } = await import('electron')
    // KIROGO_CAPTURE_GHOSTS=n makes sure at least n ghosts exist before the capture.
    const wanted = Math.min(5, Number(process.env.KIROGO_CAPTURE_GHOSTS ?? 0))
    for (let i = c.snapshot().sessions.length; i < wanted; i++) c.createGhost(false)
    // KIROGO_CAPTURE_HOME=x,y docks the ghosts at that point (global points) for the capture,
    // then puts them back, to check overlays on other displays.
    // KIROGO_CAPTURE_NUDGE="text" shows a sample proactive bubble above the proactive agent.
    if (process.env.KIROGO_CAPTURE_NUDGE) setTimeout(() => c.proactive.previewNudge(process.env.KIROGO_CAPTURE_NUDGE!), Number(process.env.KIROGO_CAPTURE_DELAY ?? 5000) - 1500)
    const at = process.env.KIROGO_CAPTURE_HOME?.split(',').map(Number)
    const first = c.snapshot().sessions[0]
    if (at?.length === 2 && first) c.dockGhosts(at[0], at[1])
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
      let overlays = 0
      for (const win of BrowserWindow.getAllWindows()) {
        const url = win.webContents.getURL()
        const name = url.includes('overlay') ? `overlay-${overlays++}` : url.includes('quickbar') ? 'quickbar' : 'panel'
        if (!name.startsWith('overlay') && !win.isVisible()) win.showInactive()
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
        // KIROGO_CAPTURE_CONTACT=1 shows the costume contact sheet instead of the panel.
        if (name === 'panel' && process.env.KIROGO_CAPTURE_CONTACT) {
          await win.loadURL(`${process.env.ELECTRON_RENDERER_URL}/panel.html#${process.env.KIROGO_CAPTURE_CONTACT === 'moods' ? 'moods' : 'contact'}`)
          await new Promise((r) => setTimeout(r, 2500))
        }
        // KIROGO_CAPTURE_CLICK=<css selector> clicks something in the panel first (to open a
        // menu or a view). Several selectors separated by " ;; " are clicked in turn.
        if (name === 'panel' && process.env.KIROGO_CAPTURE_CLICK) {
          for (const sel of process.env.KIROGO_CAPTURE_CLICK.split(' ;; ')) {
            await win.webContents.executeJavaScript(`document.querySelector(${JSON.stringify(sel)})?.click()`)
            await new Promise((r) => setTimeout(r, 400))
          }
        }
        // KIROGO_CAPTURE_SHOW=<css selector> shows hover-only elements (hover cards), since a
        // capture can't hover. Set through the DOM, so the CSP is untouched.
        if (name === 'panel' && process.env.KIROGO_CAPTURE_SHOW) {
          await win.webContents.executeJavaScript(`document.querySelectorAll(${JSON.stringify(process.env.KIROGO_CAPTURE_SHOW)}).forEach((el) => { el.style.display = 'grid' })`)
          await new Promise((r) => setTimeout(r, 200))
        }
        // KIROGO_CAPTURE_SCROLL=<css selector> scrolls it into view before the capture.
        if (name === 'panel' && process.env.KIROGO_CAPTURE_SCROLL) {
          await win.webContents.executeJavaScript(`document.querySelector(${JSON.stringify(process.env.KIROGO_CAPTURE_SCROLL)})?.scrollIntoView({ block: 'start' })`)
          await new Promise((r) => setTimeout(r, 300))
        }
        const image = await win.webContents.capturePage()
        writeFileSync(join(captureDir, `${name}.png`), image.toPNG())
        if (name.startsWith('overlay')) {
          const info = await win.webContents.executeJavaScript(
            `JSON.stringify({ inner: [innerWidth, innerHeight], screen: [screenX, screenY], shift: document.querySelector('.overlay')?.style.transform ?? null, ghosts: [...document.querySelectorAll('.overlay__ghost')].map((g) => g.style.transform) })`,
          )
          writeFileSync(join(captureDir, `${name}.json`), JSON.stringify({ dom: JSON.parse(info), window: win.getBounds() }))
        }
      }
      if (at?.length === 2 && first) c.dockGhosts(first.home.x, first.home.y)
      // KIROGO_CAPTURE_CLICKS="sel1;sel2": click each CSS selector in the panel, then save panel-1.png, panel-2.png…
      const clicks = process.env.KIROGO_CAPTURE_CLICKS?.split(';').filter(Boolean) ?? []
      const panel = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('panel'))
      for (const [i, sel] of clicks.entries()) {
        if (!panel) break
        // "scroll:<selector>" scrolls that element into view instead of clicking it.
        // "js:<code>" runs that code in the panel (dev only), e.g. to paste a test file.
        const js = sel.startsWith('js:') ? sel.slice(3) : sel.startsWith('scroll:') ? `document.querySelector(${JSON.stringify(sel.slice(7))})?.scrollIntoView({ block: 'center' })` : `document.querySelector(${JSON.stringify(sel)})?.click(); document.querySelector('.panel__body')?.scrollTo(0, 0)`
        await panel.webContents.executeJavaScript(js)
        await new Promise((r) => setTimeout(r, 600))
        writeFileSync(join(captureDir, `panel-${i + 1}.png`), (await panel.webContents.capturePage()).toPNG())
      }
    }, Number(process.env.KIROGO_CAPTURE_DELAY ?? 5000))
  }
})

app.on('second-instance', () => controller?.togglePanel())
app.on('activate', () => controller?.togglePanel())
app.on('before-quit', () => {
  controller?.proactive.wipe('quit')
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
