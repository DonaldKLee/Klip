# Design Document

## Overview

Mostly renderer changes. Pure rules go in `app/src/shared` with tests; components stay thin. The work is grouped as in the requirements: real bugs (1 to 6), a calmer panel (7 to 15) and small polish (16 to 21). Nothing here touches the protocol, the policy engine, the bridge or ghost-hands.

## Architecture

```mermaid
flowchart LR
    shared["shared/ (pure rules + tests)"] --> panel["renderer/panel (thin components)"]
    tokens["renderer/styles/tokens.css"] --> panel
    main["main (unchanged)"] -. "existing IPC only" .-> panel
```

## Components and Interfaces

### Group 1: Real bugs

- **Usage bars (Req 1)**: `Settings.tsx` computes fill from `remainingPct`. The low-energy color rule stays.
- **Scroll (Req 2)**: `shared/scroll.ts` adds `shouldStick(scrollTop, clientHeight, scrollHeight, threshold = 40): boolean`. `Chat.tsx` records `stuck` in an `onScroll` handler (a ref). The layout effect scrolls only if `stuck.current`, or if the last message is the user's own. A "Jump to latest" button shows when `!stuck && newContent`.
- **Focus (Req 3)**: `ApprovalCard` receives `composerEmpty` (from the draft state) and focuses only when it is true.
- **Starters (Req 4)**: starters come from the template. A custom role gets the two neutral starters. `EXAMPLES` shows only when the agent has the Errands role.
- **Drop while busy (Req 5)**: `onDrop` keeps its `running` guard. It sets a `dropNote` state that renders "You can attach files once this task is done." and clears after a timeout or when the task ends.
- **Markdown gap (Req 6)**: `shared/markdown.ts` marks a line break that precedes a bold label or list. `Markdown.tsx` renders a small gap there. The sanitizing rules are untouched.

### Group 2: Calmer panel

- **Composer (Req 7)**: a "+" menu in `Chat.tsx` holds Remote control and Team up, leaving attach, mic and send always visible. The "+" button shows a dot when either is on. Existing shortcut handlers are reused.
- **Full access (Req 8, 9)**: `.composer[data-mode='run_free']` (the mode is read from `session.mode`) sets a danger border token. The Settings switch uses the danger variant. The Approvals page adds the "Paused while Full access is on." line and keeps the selected radio.
- **Limit (Req 10)**: the gallery renders a limit message and an agent list with Close buttons when five agents exist. The sidebar row gets `aria-disabled`.
- **Header (Req 11)**: the `who` button renders name, status and battery. Traits and CLI move to `title` and the profile.
- **Settings pages (Req 12)**: `SETTINGS_PAGES` becomes six entries. Merged pages become sections or tabs in their parent. Links by page id are updated with a mapping from old ids to new ones.
- **Chats list (Req 13)**: the sidebar renders the Chats section only when `view === 'chat'`.
- **Routines (Req 14)**: `shared/routine-summary.ts` adds `summarize(r)` and `plainPlaceholders(text)`. `summarize` never emits a `{placeholder}`. Steps sit behind a "Details" disclosure.
- **Usage labels (Req 15)**: `capitalizeLabel(label)` for CLI labels; the "Checked … ago" line moves to the page footer.

### Group 3: Small polish

- **Style grid (Req 16)**: costume cards use a fixed-height grid row with the progress bar inside.
- **Copy (Req 17)**: a copy button on each reply copies the reply text with Markdown stripped through the parser's `plainText` path. It is a `<button>` with an accessible label.
- **Close confirm (Req 18)**: `closeConfirmText(chats)` in `shared/chats.ts` (pure), taking the chat list so it can use the real count and correct singular.
- **Low battery (Req 19)**: `shared/usage.ts` `lowBatteryText(w, now, history, locale)` builds the "2% left · full at 11 PM" string from the usage window and the refill time; the header uses it when the percentage is low.
- **One word (Req 20)**: user-visible strings in `renderer/` are changed from "ghost" and "helper" to "agent".
- **Profile duplicate (Req 21)**: the profile row reads and writes the same session state as the composer control, so both stay in sync.

## Data Models

No stored data changes. The pure helpers these requirements rely on:

```ts
// shared/scroll.ts
export const STICK_THRESHOLD_PX = 40
export function shouldStick(scrollTop: number, clientHeight: number, scrollHeight: number, threshold?: number): boolean

// shared/chats.ts
export function closeConfirmText(chats: readonly { title: string }[]): string

// shared/usage.ts
export function capitalizeLabel(label: string): string
export function lowBatteryText(w: UsageWindow, now: number, history: readonly number[], locale?: string): string | null

// shared/routine-summary.ts
export function summarize(r: Pick<Recipe, 'when' | 'conditions' | 'steps' | 'cooldownMin'>): string
export function plainPlaceholders(text: string): string

// shared/markdown.ts
export function startsLabel(after: string): boolean   // gap after a line break (Req 6)
export function plainText(blocks: Block[]): string     // reply copy (Req 17)
```

## Error Handling

- A missing refill time shows only the percentage (Req 19.2): `lowBatteryText` returns the percentage-only string.
- An unknown settings page id falls back to Approvals.
- A copy failure leaves the button label unchanged and does not throw.

## Testing Strategy

- Property tests (fast-check) for `shouldStick` (true iff within the threshold, `shared/scroll.test.ts`), `closeConfirmText` (real count, correct singular, `shared/chats.test.ts`), the usage helpers (`shared/usage.test.ts`) and `summarize` / `plainPlaceholders` (no `{` or `}` in output, `shared/routine-summary.test.ts`).
- Existing markdown safety tests pass unchanged (`shared/markdown.test.ts`).
- `docs-facts.test.ts` keeps passing.
- Manual check of each requirement in `npm run dev`.

## Out of Scope

- Approval text preview, `read_page`, `watch_screen`, `save_note`.
- The quick bar and desktop overlay.
- Accounts, payments, new costumes.
