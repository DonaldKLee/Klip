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
  sendPrompt: (text) => ipcRenderer.invoke(CH.sendPrompt, text),
  stop: () => ipcRenderer.invoke(CH.stop),
  resolveApproval: (id, approved) => ipcRenderer.invoke(CH.resolveApproval, id, approved),
  selectBackend: (id) => ipcRenderer.invoke(CH.selectBackend, id),
  recheckSetup: () => ipcRenderer.invoke(CH.recheckSetup),
  openPermissionSettings: (kind) => ipcRenderer.invoke(CH.openPermissionSettings, kind),
  acceptDisclosure: () => ipcRenderer.invoke(CH.acceptDisclosure),
  equipCostume: (id) => ipcRenderer.invoke(CH.equipCostume, id),
  clearHistory: () => ipcRenderer.invoke(CH.clearHistory),
  togglePanel: () => ipcRenderer.invoke(CH.togglePanel),
  setOverlayInteractive: (interactive) => ipcRenderer.send(CH.overlayInteractive, interactive),
  moveGhostHome: (x, y) => ipcRenderer.send(CH.moveGhostHome, x, y),
}

contextBridge.exposeInMainWorld('kirogo', api)
