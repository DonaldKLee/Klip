import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { AppSnapshot, KiroGoApi } from '@shared/ipc'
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
  sendPrompt: (id, text) => ipcRenderer.invoke(CH.sendPrompt, id, text),
  stop: (id) => ipcRenderer.invoke(CH.stop, id),
  resolveApproval: (id, approved) => ipcRenderer.invoke(CH.resolveApproval, id, approved),
  selectBackend: (id) => ipcRenderer.invoke(CH.selectBackend, id),
  recheckSetup: () => ipcRenderer.invoke(CH.recheckSetup),
  openPermissionSettings: (kind) => ipcRenderer.invoke(CH.openPermissionSettings, kind),
  acceptDisclosure: () => ipcRenderer.invoke(CH.acceptDisclosure),
  setApprovalMode: (mode) => ipcRenderer.invoke(CH.setApprovalMode, mode),
  equipCostume: (id, costumeId) => ipcRenderer.invoke(CH.equipCostume, id, costumeId),
  clearHistory: (id) => ipcRenderer.invoke(CH.clearHistory, id),
  renameGhost: (id, name) => ipcRenderer.invoke(CH.renameGhost, id, name),
  setGhostHidden: (id, hidden) => ipcRenderer.invoke(CH.setGhostHidden, id, hidden),
  setAllHidden: (hidden) => ipcRenderer.invoke(CH.setAllHidden, hidden),
  openGhost: (id) => ipcRenderer.invoke(CH.openGhost, id),
  setOverlayInteractive: (interactive) => ipcRenderer.send(CH.overlayInteractive, interactive),
  moveGhostHome: (id, x, y) => ipcRenderer.send(CH.moveGhostHome, id, x, y),
}

contextBridge.exposeInMainWorld('kirogo', api)
