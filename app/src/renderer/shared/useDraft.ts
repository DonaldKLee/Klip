import { useEffect } from 'react'
import { parseDrafts, pruneDrafts, putDraft, type SavedDraft } from '@shared/drafts'

const STORAGE_KEY = 'klip.drafts.v1'
const WRITE_DELAY_MS = 400

function read(): SavedDraft[] {
  try {
    return parseDrafts(localStorage.getItem(STORAGE_KEY))
  } catch {
    return []
  }
}

// Read once, so switching chats stays instant. If storage is unavailable this is just memory.
let list: SavedDraft[] = read()
let timer: ReturnType<typeof setTimeout> | null = null

function flush(): void {
  if (timer) clearTimeout(timer)
  timer = null
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list))
  } catch {
    /* storage full or off: the draft stays in memory only */
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flush)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush()
  })
}

/** The saved draft for a chat, or ''. */
export function loadDraft(key: string): string {
  return list.find((d) => d.key === key)?.text ?? ''
}

/** Save (or clear, when empty) the draft for a chat. `persist` is false for incognito runs. */
export function saveDraft(key: string, text: string, persist: boolean): void {
  if (!persist) {
    if (list.some((d) => d.key === key)) list = putDraft(list, key, '', Date.now())
    else return
  } else {
    list = putDraft(list, key, text, Date.now())
  }
  if (timer) clearTimeout(timer)
  timer = setTimeout(flush, WRITE_DELAY_MS)
}

/** Forget drafts for chats and agents that no longer exist. */
export function pruneSavedDrafts(liveKeys: ReadonlySet<string>): void {
  const next = pruneDrafts(list, liveKeys)
  if (next.length === list.length) return
  list = next
  flush()
}

/** Prune once the panel knows which chats are live. */
export function usePruneDrafts(liveKeys: ReadonlySet<string> | null): void {
  useEffect(() => {
    if (liveKeys) pruneSavedDrafts(liveKeys)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveKeys && [...liveKeys].join('|')])
}
