import type { KiroGoApi } from '@shared/ipc'

declare global {
  interface Window {
    kirogo: KiroGoApi
  }
}

export {}
