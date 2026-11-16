# chat-composer-fixes: design

## Overview

Mostly renderer changes. New pure logic goes in `app/src/shared` with tests. One new IPC call is not needed: Edit only fills the composer, and the existing `sendPrompt` sends.

## Components and interfaces

### Requirement 1: send error

`Chat.tsx`, `send()`. Split the `try` so each failure has its own message, and add a composer-level error next to the attachment error:

```tsx
const [sendError, setSendError] = useState<string | null>(null)

setSending(true)
setSendError(null)
let attachments: AttachmentPayload[] | undefined
try {
  const looksOnly = !running && (mode === 'glance' || mode === 'study')
  attachments = att.files.length && !looksOnly ? await att.payload() : undefined
} catch {
  att.setError('Couldn’t read one of the files. Remove it and try again.')
  setSending(false)
  return
}
try {
  await window.kirogo.sendPrompt(session.id, t, { /* unchanged */ })
  if (mode !== 'crew') setMode(null)
  setDraft('')
  att.clear()
} catch {
  setSendError('Couldn’t send that. Try again.')
} finally {
  setSending(false)
}
```

The error line already exists (`p.composer__error[role="alert"]`). Show `att.error ?? sendError ?? dictation.event.error`. Clear `sendError` in `setDraft` and when `att.files` changes.

Check `QuickBar.tsx` for the same pattern and fix it the same way.

### Requirement 2: drafts

New pure file `app/src/shared/drafts.ts`:

```ts
export const MAX_DRAFTS = 20
export const MAX_DRAFT_CHARS = 4000
export interface SavedDraft { key: string; text: string; at: number }

/** Strict parse of what storage holds; anything off-schema yields []. */
export function parseDrafts(raw: string | null): SavedDraft[]
/** Set or remove (empty text) one draft, newest first, capped. */
export function putDraft(list: readonly SavedDraft[], key: string, text: string, now: number): SavedDraft[]
/** Drop drafts whose key is not in `liveKeys`. */
export function pruneDrafts(list: readonly SavedDraft[], liveKeys: ReadonlySet<string>): SavedDraft[]
export function draftKey(sessionId: string, chatId: string): string   // `${sessionId}:${chatId}`
```

New hook `app/src/renderer/shared/useDraft.ts`:

- Storage key `klip.drafts.v1` in `localStorage` (the panel already uses `localStorage` for the tip; same try/catch pattern).
- Reads once at module load into the existing in-memory `Map`, so switching chats stays instant.
- `setDraft` updates the map at once and writes to storage on a 400 ms trailing debounce. Flush on `pagehide` and on `visibilitychange` to hidden.
- Takes `persist: boolean`. `Chat.tsx` passes `false` when `runOf(snap.proactive.offRecord[session.id])` is set.
- On load, prune against the live keys built from `snap.sessions` and each session's `chats`.

Why `localStorage` and not the SQLite store: a draft is a view convenience, needs no IPC round trip per keystroke, and is already private to the sandboxed panel origin. Cost: "Delete everything" must also clear this key. Add that to the delete path, or expose a `clearDrafts()` the Settings page calls.

### Requirement 3: practice card

`Chat.tsx`:

```tsx
const out = isOut(snap, session.backend ?? snap.setup.selected ?? null, now)
const practiceCard = snap.setup.practice === 'offered' && !onlyLooks && !out
```

`isOut` and `now` are already imported or available (`useNow`). The starter list filter that hides the practice starter keys off `practiceCard`; when the card is hidden for being out of limit, also hide the practice starter, so there is no second route to the same failure:

```tsx
const starters = practiceCard || out ? allStarters.filter((s) => !isPracticeStarter(s)) : allStarters
```

### Requirement 4: actions on sent messages

Markup in the `m.role === 'user'` branch:

```tsx
<div className="message__mine" tabIndex={0} aria-label={`You said: ${m.text}`}>
  {/* files, bubble: unchanged */}
  <div className="message__actions message__actions--mine">
    <CopyReply text={m.text} label="Copy message" />
    <button type="button" className="message__copy" onClick={() => onEdit(m.text)} aria-label="Edit and send again">
      <PencilIcon /> Edit
    </button>
  </div>
</div>
```

Layout:

```
                                   ┌───────────────────────────────┐
                                   │ Copy the totals from the      │
                                   │ receipt into the expense form │
                                   └───────────────────────────────┘
                                                    ⧉ Copy   ✎ Edit      ← shows on hover or focus
```

- The actions row sits under the bubble, right-aligned with it, `gap: var(--space-2)`, `margin-top: var(--space-1)`.
- It reserves its height always (`min-height: 24px`) and fades in (`opacity: 0` to `1`, `transition: opacity var(--dur-fast)`), so nothing shifts on hover. Shown when `.message__mine:hover`, `.message__mine:focus-within`, or on the newest user message always.
- Buttons reuse `.message__copy` (the same small ghost buttons replies have). No new colors.
- `PencilIcon`: a new 16 px icon in `shared/icons.tsx`, same stroke width as `CopyIcon`.
- Under reduced motion: no fade, just shown or hidden.

Replace confirm (Requirement 4.4): reuse the inline pattern, not a system dialog. A small bar above the composer:

```
┌──────────────────────────────────────────────────────────────┐
│ Replace what you've typed?                 [Cancel] [Replace]│
└──────────────────────────────────────────────────────────────┘
```

`role="alertdialog"`, focus on Cancel, Esc cancels. Class `.composer__confirm`, styled like `.composer__wait` with two `btn btn--small` buttons.

### Requirement 5: live region

- Remove `aria-live="polite" aria-relevant="additions"` from `.chat__list`.
- Add one `<div className="sr-only" aria-live="polite" aria-atomic="true">{announce}</div>` at the end of `.chat`.
- New pure function in `app/src/shared/announce.ts`:

```ts
/** What to say when the message list changes from `prev` to `next`, or null for nothing. */
export function announcement(prev: readonly ChatMessage[], next: readonly ChatMessage[], agentName: string): string | null
```

  Rules: a ghost message that was `streaming` in `prev` and is not in `next` → `"{agent} replied: {first 200 chars, Markdown stripped}"`. A new system message → its text. A new user message → null. Several changes at once → the newest that qualifies. Use the plain-text path of `shared/markdown.ts` to strip Markdown.
- `Chat.tsx` keeps the previous messages in a ref and sets `announce` in an effect.
- Leave `who__status` (`aria-live="polite"` in `Panel.tsx`) as it is: it changes a few times per task, which is useful.

### Requirement 6: close confirm

`GhostSwitcher` in `Panel.tsx`. Replace the 3-second timer with a state that stays until answered:

```
Before:  [● Wisp           👁  ✕]
Confirm: ┌─────────────────────────────────────────┐
         │ Close Wisp and delete its 3 chats?      │
         │                    [Cancel] [Close agent]│
         └─────────────────────────────────────────┘
```

- The confirm replaces the tab row's content in place and may grow the row to two lines. In the narrow layout, where tabs are a horizontal strip, it renders as a popover under the tab (`position: absolute`, `top: 100%`, `min-width: 240px`, `z-index` above the chat, `box-shadow: var(--shadow-2)`).
- "Close agent" is `btn btn--danger btn--small`. Cancel is `btn btn--secondary btn--small` and gets focus.
- Remove the `useEffect` that clears `confirmClose` after 3,000 ms. Clear it when `snap.selectedId` changes.
- The panel's chat-view Esc handler already skips when `[role="alertdialog"]` is in the document, so Requirement 6.4 holds once the confirm has that role. Add a test for it.

## Error handling

- Storage quota or a disabled `localStorage`: caught, falls back to memory (Requirement 2.7).
- A corrupt `klip.drafts.v1` value: `parseDrafts` returns `[]` and the next write replaces it.
- Clipboard unavailable on Copy: silent, as today; the text stays selectable.

## Security and privacy check

- Drafts stay in the panel's own storage on this Mac. They are never sent anywhere until the user sends the message.
- No draft is saved for incognito runs (Requirement 2.6).
- The announcement text is the reply's own text, already on screen.
- Nothing here changes policy, approvals or the bridge.

## Testing

- `shared/drafts.test.ts`: unit tests for the cap, ordering and removal; properties: `parseDrafts(JSON.stringify(list))` round-trips for valid lists and returns `[]` for anything else; `putDraft` never returns more than 20 or a text over 4,000 characters; `pruneDrafts` output keys are a subset of `liveKeys`.
- `shared/announce.test.ts`: each rule above; property: a list that only grows by user messages always yields null.
- Component tests (after spec 05 adds a DOM): the two send errors; the practice card hidden when out; Edit fills the composer and asks when a draft exists; the close confirm does not time out and takes Esc.
- Manual: with VoiceOver on, send a message and confirm one announcement when the reply ends; quit and reopen with a draft; try Edit with and without a draft.
