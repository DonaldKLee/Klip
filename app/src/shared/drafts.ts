/**
 * Saved drafts: text typed into a composer and not sent. Pure logic only; the panel
 * keeps the list in localStorage (renderer/shared/useDraft.ts). Never saved for incognito runs.
 */
export const MAX_DRAFTS = 20
export const MAX_DRAFT_CHARS = 4000

export interface SavedDraft {
  key: string
  text: string
  at: number
}

/** One draft per agent and chat. */
export function draftKey(sessionId: string, chatId: string): string {
  return `${sessionId}:${chatId}`
}

/** Strict parse of what storage holds. Anything off-schema yields an empty list. */
export function parseDrafts(raw: string | null): SavedDraft[] {
  if (!raw) return []
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return []
  }
  if (!Array.isArray(data) || data.length > MAX_DRAFTS) return []
  const out: SavedDraft[] = []
  for (const d of data) {
    if (typeof d !== 'object' || d === null) return []
    const { key, text, at } = d as Record<string, unknown>
    if (typeof key !== 'string' || key === '' || typeof text !== 'string' || text === '' || text.length > MAX_DRAFT_CHARS) return []
    if (typeof at !== 'number' || !Number.isFinite(at)) return []
    out.push({ key, text, at })
  }
  return out
}

/** Set or remove (empty text) one draft. Newest first, capped in count and length. */
export function putDraft(list: readonly SavedDraft[], key: string, text: string, now: number): SavedDraft[] {
  const rest = list.filter((d) => d.key !== key)
  if (text.trim() === '') return rest.slice(0, MAX_DRAFTS)
  return [{ key, text: text.slice(0, MAX_DRAFT_CHARS), at: now }, ...rest].slice(0, MAX_DRAFTS)
}

/** Drop drafts whose chat or agent no longer exists. */
export function pruneDrafts(list: readonly SavedDraft[], liveKeys: ReadonlySet<string>): SavedDraft[] {
  return list.filter((d) => liveKeys.has(d.key))
}
