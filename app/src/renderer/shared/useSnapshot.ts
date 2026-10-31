import { useEffect, useState } from 'react'
import type { AppSnapshot } from '@shared/ipc'

/** The latest app snapshot from the main process, or null until the first one arrives. */
export function useSnapshot(): AppSnapshot | null {
  const [snapshot, setSnapshot] = useState<AppSnapshot | null>(null)
  useEffect(() => {
    let live = true
    const off = window.kirogo.onSnapshot((s) => live && setSnapshot(s))
    void window.kirogo.getSnapshot().then((s) => live && setSnapshot((prev) => prev ?? s))
    return () => {
      live = false
      off()
    }
  }, [])
  return snapshot
}

/** Seconds left until `expiresAt`, updated every second. */
export function useCountdown(expiresAt: number | null): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (expiresAt === null) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [expiresAt])
  return expiresAt === null ? 0 : Math.max(0, Math.ceil((expiresAt - now) / 1000))
}
