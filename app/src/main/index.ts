import { app, dialog, ipcMain, powerMonitor, session, shell, type IpcMainInvokeEvent } from 'electron'
import { join } from 'node:path'
import { CH } from './channels'
import { argsFit } from '@shared/ipc-schema'
import { allowedPages, isTrustedUrl, kindFromUrl } from './trust'
import { Controller } from './controller'
import { cleanProactiveLeftovers } from './proactive/cleanup'
import { sweepPracticeKits } from './practice'

app.setName('Klip')
// Data stays in the folder from before the rename, so chats, settings and the agent hook script keep working.
// Development only: KIROGO_USER_DATA=/some/empty/dir runs a separate copy with its own data and its own
// single-instance lock, so a UI review can use every toggle and button without touching real chats or settings.
const sandbox = !app.isPackaged && process.env.KIROGO_USER_DATA ? process.env.KIROGO_USER_DATA : null
app.setPath('userData', sandbox ?? join(app.getPath('appData'), 'KiroGo'))

// A second copy opens the first one's panel (see 'second-instance') and goes away before it creates anything.
if (!app.requestSingleInstanceLock()) {
  app.quit()
  process.exit(0)
}

let controller: Controller | null = null

/** Only Klip's own three pages (panel, overlay, quick bar) may call the API. */
const pages = allowedPages(join(__dirname, '../renderer'), process.env.ELECTRON_RENDERER_URL)
function trusted(e: IpcMainInvokeEvent | Electron.IpcMainEvent): boolean {
  return isTrustedUrl(e.senderFrame?.url, pages)
}

type ChannelKey = keyof typeof CH

/** A call that isn't the shape its channel takes is dropped whole, with a code in the log and nothing else. */
function accepts(key: ChannelKey, args: unknown[]): boolean {
  if (argsFit(key, args)) return true
  console.warn(`ipc: ${key}_invalid`)
  return false
}

function handle(key: ChannelKey, fn: (e: IpcMainInvokeEvent, ...args: unknown[]) => unknown): void {
  ipcMain.handle(CH[key], (e, ...args) => (trusted(e) && controller && accepts(key, args) ? fn(e, ...args) : undefined))
}

function on(key: ChannelKey, fn: (e: Electron.IpcMainEvent, ...args: unknown[]) => void): void {
  ipcMain.on(CH[key], (e, ...args) => {
    if (trusted(e) && controller && accepts(key, args)) fn(e, ...args)
  })
}

/**
 * macOS ties Accessibility and Screen Recording to where an app lives. Run from the .dmg or Downloads,
 * the switches can be on and still not work, so the first launch offers to move Klip to Applications.
 */
function offerMoveToApplications(): boolean {
  if (process.platform !== 'darwin' || !app.isPackaged || app.isInApplicationsFolder()) return false
  const choice = dialog.showMessageBoxSync({
    type: 'question',
    message: 'Move Klip to Applications?',
    detail: 'Klip needs to live in Applications for macOS to remember the permissions you give it.',
    buttons: ['Move to Applications', 'Not now'],
    defaultId: 0,
    cancelId: 1,
  })
  if (choice !== 0) return false
  try {
    return app.moveToApplicationsFolder()
  } catch {
    return false
  }
}

app.whenReady().then(async () => {
  // When the move works Klip relaunches from Applications, so this copy stops here.
  if (offerMoveToApplications()) return
  // No renderer asks for the camera, mic, notifications or anything else; dictation runs in ghost-hands.
  // Copying text from a reply is the one thing a page does ask for.
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => callback(permission === 'clipboard-sanitized-write'))
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => permission === 'clipboard-sanitized-write')
  cleanProactiveLeftovers(app.getPath('userData'))
  sweepPracticeKits(app.getPath('userData'))
  controller = new Controller()
  const c = controller

  // Proactive context is wiped first thing on each of these, before any other work (section 8.6).
  c.setOnBattery(powerMonitor.isOnBatteryPower())
  powerMonitor.on('on-battery', () => c.setOnBattery(true))
  powerMonitor.on('on-ac', () => c.setOnBattery(false))
  powerMonitor.on('suspend', () => c.proactive.wipe('sleep'))
  powerMonitor.on('lock-screen', () => c.proactive.wipe('lock'))
  powerMonitor.on('shutdown', () => c.proactive.wipe('shutdown'))
  powerMonitor.on('resume', () => c.proactive.resume())
  powerMonitor.on('unlock-screen', () => c.proactive.resume())

  handle('getSnapshot', (e) => c.snapshotFor(kindFromUrl(e.senderFrame?.url)))
  handle('setProactive', (_e, patch) => c.proactive.setSettings(patch))
  handle('acceptPact', () => c.proactive.acceptPact())
  handle('wipeProactive', () => c.proactive.wipe('user'))
  handle('getAboutMe', () => c.aboutMe())
  handle('setAboutMe', (_e, raw) => c.setAboutMe(raw))
  handle('forgetReactions', (_e, id) => c.proactive.forgetReactions(id))
  handle('chooseNudge', (_e, id, choice) => c.proactive.choose(id, choice))
  handle('dismissNudge', (_e, id, how) => c.proactive.dismiss(id, how))
  handle('submitNudgeDetails', (_e, id, text) => c.proactive.submitDetails(id, text))
  handle('cancelNudgeDetails', (_e, id) => c.proactive.cancelDetails(id))
  handle('startFocus', (_e, minutes) => c.proactive.startFocus(minutes))
  handle('endFocus', () => c.proactive.endFocus())
  handle('saveRecipe', (_e, recipe) => c.proactive.saveRecipe(recipe))
  handle('setRecipeEnabled', (_e, id, on) => c.proactive.setRecipeEnabled(id, on))
  handle('deleteRecipe', (_e, id) => c.proactive.deleteRecipe(id))
  handle('resolveRecipeCard', (_e, id, approved, auto) => c.resolveRecipeCard(id, approved, auto))
  handle('answerQuestion', (_e, sessionId, id, choice, text) => c.answerQuestion(sessionId, id, choice, text))
  handle('installAgentHooks', (_e, agent) => c.prepareAgentHooks(agent))
  handle('confirmAgentHooks', (_e, id) => c.confirmAgentHooks(id))
  handle('removeAgentHooks', (_e, agent) => c.removeAgentHooks(agent))
  handle('createGhost', (_e, templateId) => void c.createGhost(true, templateId))
  handle('closeGhost', (_e, id) => c.closeGhost(id))
  handle('selectGhost', (_e, id) => c.selectGhost(id))
  handle('reorderGhosts', (_e, ids) => c.reorderGhosts(ids))
  handle('openGhost', (_e, id) => c.openGhost(id))
  handle('sendPrompt', (_e, id, text, options) => c.sendPrompt(id, text, options))
  handle('stop', (_e, id) => c.stop(id))
  handle('retryLast', (_e, id) => c.retryLast(id))
  handle('enableRemoteAndContinue', (_e, id) => c.enableRemoteAndContinue(id))
  handle('openNote', (_e, id, taskId, name) => c.openNote(id, taskId, name, false))
  handle('revealNote', (_e, id, taskId, name) => c.openNote(id, taskId, name, true))
  handle('startPractice', () => c.startPractice())
  handle('skipPractice', () => c.skipPractice())
  handle('clearQueued', (_e, id) => c.clearQueued(id))
  handle('resolveApproval', (_e, id, approved, forTask) => c.resolveApproval(id, approved, forTask))
  handle('clearTaskAllowance', (_e, id, key) => c.clearTaskAllowance(id, key))
  handle('selectBackend', (_e, id) => (id === 'kiro' || id === 'claude' || id === 'codex' ? c.selectBackend(id) : undefined))
  handle('recheckSetup', () => c.recheckSetup())
  handle('getSetupLog', () => c.getSetupLog())
  handle('resetPermissions', () => c.resetPermissions())
  handle('openPermissionSettings', (_e, kind) => (kind === 'accessibility' || kind === 'screenRecording' ? c.openPermissionSettings(kind) : undefined))
  handle('acceptDisclosure', () => c.acceptDisclosure())
  handle('setApprovalMode', (_e, mode) => c.setApprovalMode(mode))
  handle('equipCostume', (_e, id, costumeId) => c.equip(id, costumeId))
  handle('equipHair', (_e, id, hairId) => c.equipHair(id, hairId))
  handle('seenStyle', () => c.seenStyle())
  handle('setPersonality', (_e, id, personality) => c.setPersonality(id, personality))
  handle('setGhostBackend', (_e, id, backendId) => c.setGhostBackend(id, backendId))
  handle('setGhostModel', (_e, id, choice) => c.setGhostModel(id, choice))
  handle('setGhostAsk', (_e, id, ask) => c.setGhostAsk(id, ask))
  handle('setGhostRole', (_e, id, role) => c.setGhostRole(id, role))
  handle('setGhostLookOnly', (_e, id, lookOnly) => c.setGhostLookOnly(id, lookOnly))
  handle('setGhostLocal', (_e, id, on) => c.setGhostLocal(id, on))
  handle('setDefaultLocal', (_e, on) => c.setDefaultLocal(on))
  handle('enableRemoteControl', (_e, id) => c.enableRemoteControl(id))
  handle('stopAll', () => c.stopAll())
  handle('setPaused', (_e, on) => c.setPaused(on))
  handle('refreshUsage', (_e, agent) => c.refreshUsage(agent))
  handle('refreshModels', (_e, agent, force) => c.refreshModels(agent, force))
  handle('clearHistory', (_e, id) => c.clearHistory(id))
  handle('listHistory', (_e, filter) => c.listHistory(filter))
  handle('clearTaskHistory', () => c.clearTaskHistory())
  handle('renameGhost', (_e, id, name) => c.renameGhost(id, name))
  handle('setGhostLook', (_e, id, look) => c.setGhostLook(id, look))
  handle('newChat', (_e, id) => c.newChat(id))
  handle('setLab', (_e, id, on) => c.setLab(id, on))
  handle('setLookWhenVague', (_e, on) => c.setLookWhenVague(on))
  handle('setOpenAtLogin', (_e, on) => c.setOpenAtLogin(on))
  handle('setUseSkills', (_e, on) => c.setUseSkills(on))
  handle('setNotify', (_e, sound, banner) => c.setNotify(sound, banner))
  handle('setHideFromCapture', (_e, on) => c.setHideFromCapture(on))
  handle('checkSkills', () => c.checkSkills())
  handle('hidePanel', () => c.hidePanel())
  handle('openChat', (_e, id, chatId) => c.openChat(id, chatId))
  handle('deleteChat', (_e, id, chatId) => c.deleteChat(id, chatId))
  handle('setGhostHidden', (_e, id, hidden) => c.setGhostHidden(id, hidden))
  handle('clearDoodles', () => c.clearDoodles())
  handle('removeMark', (_e, id) => c.removeMark(id))
  handle('markNext', () => c.markNext())
  handle('setDoodleCalls', (_e, on) => c.setDoodleCalls(on))
  handle('setAllHidden', (_e, hidden) => c.setAllHidden(hidden))
  handle('setPeekEdge', (_e, edge) => c.setPeekEdge(edge))
  handle('setRemoteNoticeSeen', (_e, seen) => c.setRemoteNoticeSeen(seen))
  handle('refreshLocalModels', () => c.refreshLocalModels())
  handle('setLocalRoute', (_e, kind, choice) => c.setLocalRoute(kind, choice))
  handle('setLocalModel', (_e, name) => c.setLocalModel(name))
  handle('installLocalModel', (_e, name) => c.installLocalModel(name))
  handle('cancelLocalInstall', () => c.cancelLocalInstall())
  handle('prepareLocalModel', (_e, name) => c.prepareLocalModel(name))
  handle('openOllama', (_e, what) => c.openOllama(what))
  handle('startDictation', (_e, options) => c.startDictation(options))
  handle('stopDictation', () => c.stopDictation())
  handle('cancelDictation', () => c.cancelDictation())
  handle('setVoice', (_e, patch) => c.setVoice(patch))
  handle('testVoice', () => c.testVoice())
  handle('hushVoice', () => c.hushVoice())
  handle('approveRoutineFile', (_e, id, seen, enable) => c.approveRoutineFile(id, seen, enable))
  handle('setRoutineFileEnabled', (_e, id, on) => c.setRoutineFileEnabled(id, on))
  handle('newRoutineFile', (_e, kind) => c.newRoutineFile(kind))
  handle('readRoutineFile', (_e, id) => c.readRoutineFile(id))
  handle('saveRoutineFile', (_e, id, text, then) => c.saveRoutineFile(id, text, then))
  handle('reloadRoutineFiles', () => c.reloadRoutineFiles())
  handle('openRoutinesFolder', () => c.openRoutinesFolder())
  handle('openRoutineFile', (_e, id) => c.openRoutineFile(id))
  handle('deleteRoutineFile', (_e, id) => c.deleteRoutineFile(id))
  handle('revealRoutineFile', (_e, id) => c.revealRoutineFile(id))
  handle('runRoutineFile', (_e, id, answers) => c.runRoutineFile(id, answers))
  handle('reloadActionFiles', () => c.reloadActionFiles())
  handle('readActionFile', (_e, id) => c.readActionFile(id))
  handle('saveActionFile', (_e, id, text) => c.saveActionFile(id, text))
  handle('approveActionFile', (_e, id, seen) => c.approveActionFile(id, seen))
  handle('deleteActionFile', (_e, id) => c.deleteActionFile(id))
  // The quick bar's Run is logged as such for habit memory; main decides that from the sender, never the renderer.
  handle('runActionFile', (e, id, answers, agentId) => c.runActionFile(id, answers, agentId, kindFromUrl(e.senderFrame?.url) === 'quickbar' ? 'quick_bar' : 'manual'))
  handle('openActionsFolder', () => c.openActionsFolder())
  handle('scheduleActionFile', (_e, id, schedule) => c.scheduleActionFile(id, schedule))
  // Connections (D65): renderer IPC only, from the panel; each is checked again in main.
  handle('addMcpServer', (e, input) => (kindFromUrl(e.senderFrame?.url) === 'panel' ? c.mcp.add(input) : undefined))
  handle('updateMcpServer', (e, id, input) => (kindFromUrl(e.senderFrame?.url) === 'panel' ? c.mcp.update(id, input) : undefined))
  handle('removeMcpServer', (e, id) => (kindFromUrl(e.senderFrame?.url) === 'panel' ? c.mcp.remove(id) : undefined))
  handle('setMcpServerEnabled', (e, id, on) => (kindFromUrl(e.senderFrame?.url) === 'panel' ? c.mcp.setEnabled(id, on) : undefined))
  handle('setMcpServerRule', (e, id, rule) => (kindFromUrl(e.senderFrame?.url) === 'panel' ? c.mcp.setRule(id, rule) : undefined))
  handle('setMcpToolRule', (e, id, tool, rule) => (kindFromUrl(e.senderFrame?.url) === 'panel' ? c.mcp.setToolRule(id, tool, rule) : undefined))
  handle('listMcpTools', (e, id) => (kindFromUrl(e.senderFrame?.url) === 'panel' ? c.listMcpTools(id) : undefined))
  handle('scanMcpImports', (e) => (kindFromUrl(e.senderFrame?.url) === 'panel' ? c.mcp.scanImports() : undefined))
  handle('addMcpImport', (e, id) => (kindFromUrl(e.senderFrame?.url) === 'panel' ? c.mcp.addImport(id) : undefined))
  handle('dismissMcpImports', (e) => (kindFromUrl(e.senderFrame?.url) === 'panel' ? c.mcp.dismissImports() : undefined))
  // Habit memory (D68): the panel only, each checked again in main. Nothing on the bridge or the agent CLI side reaches these.
  const panel = (e: IpcMainInvokeEvent) => kindFromUrl(e.senderFrame?.url) === 'panel'
  handle('habitsState', (e) => (panel(e) ? c.habits.state() : undefined))
  handle('setHabitsOn', (e, on, confirmed) => (panel(e) ? c.habits.setOn(on, confirmed) : undefined))
  handle('forgetEverything', (e) => (panel(e) ? c.habits.forgetEverything() : undefined))
  handle('forgetTheForgotten', (e) => (panel(e) ? c.habits.forgetTheForgotten() : undefined))
  handle('readHabits', (e) => (panel(e) ? c.habits.read() : undefined))
  handle('saveHabits', (e, text) => (panel(e) ? c.habits.saveFile(text) : undefined))
  handle('openHabitsFolder', (e) => (panel(e) ? c.openHabitsFolder() : undefined))
  handle('answerOffer', (e, nudgeId, answer) => (panel(e) ? c.proactive.answerHabitOffer(nudgeId, answer) : undefined))
  handle('writeRoutineForMe', (e, offerId) => (panel(e) ? c.habits.writeRoutine(offerId) : undefined))
  handle('routineLastRun', (e, routineId) => (panel(e) ? c.habits.lastRun(routineId) : undefined))
  handle('readAloud', (_e, sessionId, messageId) => c.readAloud(sessionId, messageId))
  handle('openPanel', (_e, id) => c.openPanel(id))
  on('hideQuickBar', () => c.hideQuickBar())
  on('resizeQuickBar', (_e, h) => c.resizeQuickBar(h as number))
  on('overlayInteractive', (e, v) => c.setOverlayInteractive(e.sender.id, v))
  on('dockGhosts', (_e, x, y) => c.dockGhosts(x, y))

  try {
    await c.start()
  } catch (e) {
    // A start failure (e.g. the bridge socket couldn't listen) otherwise leaves a silent, window-less
    // app running forever. Say what happened and quit (audit #2 B6).
    const reason = e instanceof Error ? e.message : String(e)
    dialog.showErrorBox("Klip couldn't start", `Klip ran into a problem starting up and has to quit.\n\n${reason}`)
    app.quit()
    return
  }

  // Development aid (unpackaged builds only): screenshots of Klip's own windows, in its own module.
  if (!app.isPackaged && process.env.KIROGO_CAPTURE_DIR) void import('./dev-capture').then((m) => m.runCapture(c))
  // Hero-task eval (D66, unpackaged builds only, started by `npm run hero:eval`): checked again inside the module.
  if (!app.isPackaged && process.env.KIROGO_HERO_EVAL && process.argv.includes('--klip-hero-eval')) void import('./hero-eval').then((m) => m.runHeroEval(c))
})

app.on('second-instance', () => controller?.showPanelFromApp())
// Showing the panel activates the app, which fires this too: it must show, never toggle, or the panel closes as it opens.
app.on('activate', () => controller?.showPanelFromApp())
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
