import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { AppSnapshot, DictationEvent, KiroGoApi } from '@shared/ipc'
import { CH } from '../main/channels'

function subscribe<T>(channel: string, listener: (payload: T) => void): () => void {
  const handler = (_e: IpcRendererEvent, payload: T) => listener(payload)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.removeListener(channel, handler)
}

const api: KiroGoApi = {
  getSnapshot: () => ipcRenderer.invoke(CH.getSnapshot),
  onSnapshot: (listener) => subscribe<AppSnapshot>(CH.snapshot, listener),
  createGhost: () => ipcRenderer.invoke(CH.createGhost),
  closeGhost: (id) => ipcRenderer.invoke(CH.closeGhost, id),
  selectGhost: (id) => ipcRenderer.invoke(CH.selectGhost, id),
  sendPrompt: (id, text, options) => ipcRenderer.invoke(CH.sendPrompt, id, text, options),
  stop: (id) => ipcRenderer.invoke(CH.stop, id),
  resolveApproval: (id, approved) => ipcRenderer.invoke(CH.resolveApproval, id, approved),
  selectBackend: (id) => ipcRenderer.invoke(CH.selectBackend, id),
  recheckSetup: () => ipcRenderer.invoke(CH.recheckSetup),
  openPermissionSettings: (kind) => ipcRenderer.invoke(CH.openPermissionSettings, kind),
  acceptDisclosure: () => ipcRenderer.invoke(CH.acceptDisclosure),
  setApprovalMode: (mode) => ipcRenderer.invoke(CH.setApprovalMode, mode),
  equipCostume: (id, costumeId) => ipcRenderer.invoke(CH.equipCostume, id, costumeId),
  equipHair: (id, hairId) => ipcRenderer.invoke(CH.equipHair, id, hairId),
  buyItem: (itemId) => ipcRenderer.invoke(CH.buyItem, itemId),
  setPersonality: (id, personality) => ipcRenderer.invoke(CH.setPersonality, id, personality),
  setGhostBackend: (id, backendId) => ipcRenderer.invoke(CH.setGhostBackend, id, backendId),
  clearHistory: (id) => ipcRenderer.invoke(CH.clearHistory, id),
  renameGhost: (id, name) => ipcRenderer.invoke(CH.renameGhost, id, name),
  newChat: (id) => ipcRenderer.invoke(CH.newChat, id),
  onPanelShown: (listener) => subscribe<{ view: 'chat' | 'settings' }>(CH.panelShown, listener),
  setLab: (id, on) => ipcRenderer.invoke(CH.setLab, id, on),
  hidePanel: () => ipcRenderer.invoke(CH.hidePanel),
  openChat: (id, chatId) => ipcRenderer.invoke(CH.openChat, id, chatId),
  deleteChat: (id, chatId) => ipcRenderer.invoke(CH.deleteChat, id, chatId),
  setGhostHidden: (id, hidden) => ipcRenderer.invoke(CH.setGhostHidden, id, hidden),
  setAllHidden: (hidden) => ipcRenderer.invoke(CH.setAllHidden, hidden),
  openGhost: (id) => ipcRenderer.invoke(CH.openGhost, id),
  startDictation: () => ipcRenderer.invoke(CH.startDictation),
  stopDictation: () => ipcRenderer.invoke(CH.stopDictation),
  cancelDictation: () => ipcRenderer.invoke(CH.cancelDictation),
  onDictation: (listener) => subscribe<DictationEvent>(CH.dictation, listener),
  hideQuickBar: () => ipcRenderer.send(CH.hideQuickBar),
  resizeQuickBar: (height) => ipcRenderer.send(CH.resizeQuickBar, height),
  openPanel: (id) => ipcRenderer.invoke(CH.openPanel, id),
  onQuickBarShown: (listener) => subscribe<{ listen: boolean }>(CH.quickBarShown, listener),
  setOverlayInteractive: (interactive) => ipcRenderer.send(CH.overlayInteractive, interactive),
  moveGhostHome: (id, x, y) => ipcRenderer.send(CH.moveGhostHome, id, x, y),
}

contextBridge.exposeInMainWorld('kirogo', api)
