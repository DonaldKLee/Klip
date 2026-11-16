import { useEffect, useState } from 'react'
import type { AppSnapshot } from '@shared/ipc'
import { mergeTails } from '@shared/message-tail'

/** The latest app snapshot from the main process, or null until the first one arrives. */
export function useSnapshot(): AppSnapshot | null {
  const [snapshot, setSnapshot] = useState<AppSnapshot | null>(null)
  useEffect(() => {
    let live = true
    let held: AppSnapshot | null = null
    let refetching = false
    // The panel may be sent only the changed end of a chat; put it after what is held, or fetch the whole snapshot.
    // A failed fetch clears the flag and tries once more, so a later mismatch is never silently ignored.
    const refetch = (retry = true) => {
      if (refetching) return
      refetching = true
      window.kirogo
        .getSnapshot()
        .then((s) => {
          refetching = false
          if (!live) return
          held = s
          setSnapshot(s)
        }, () => {
          refetching = false
          if (live && retry) refetch(false)
        })
    }
    const off = window.kirogo.onSnapshot((s) => {
      if (!live) return
      const merged = mergeTails(held, s)
      if (!merged) return refetch()
      held = merged
      setSnapshot(merged)
    })
    void window.kirogo.getSnapshot().then((s) => {
      if (!live || held) return
      held = s
      setSnapshot(s)
    }, () => {
      if (live && !held) refetch()
    })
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
