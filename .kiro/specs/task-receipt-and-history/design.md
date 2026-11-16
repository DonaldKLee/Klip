# task-receipt-and-history: design

## Overview

A receipt is derived, by a pure function, from the `ActivityItem` rows of one task plus the task's start and end. Main builds it when the task ends and stores it on a system chat message. History reads audit rows from the store on request, groups them by task with the same pure function, and returns pages. Nothing new goes into the snapshot except the receipt on its message.

```mermaid
flowchart LR
    bridge["bridge events"] --> items["ActivityItem rows (controller.record)"]
    items --> live["liveSteps → SessionView.steps (unchanged)"]
    items --> rc["shared/receipt.ts buildReceipt (pure)"]
    rc --> msg["system ChatMessage { receipt }"]
    msg --> chat["Chat.tsx → Receipt.tsx"]
    items --> db[("actions table")]
    db --> ipc["IPC listHistory / clearHistory"]
    ipc --> hist["History.tsx"]
```

## Data models

New pure file `app/src/shared/receipt.ts`:

```ts
import type { ActivityItem } from './ipc'
import { stepOf, type StepView } from './steps'

export type TaskOutcome = 'done' | 'stopped' | 'failed' | 'limit'

export interface ReceiptCounts {
  steps: number
  approved: number   // decision 'ask' and status 'ok' | 'running' | 'failed'
  declined: number   // status 'declined', summary 'You declined.'
  expired: number    // status 'declined', summary starts 'No answer'
  blocked: number    // status 'denied'
  failed: number     // status 'failed'
}

export interface TaskReceipt {
  taskId: string
  outcome: TaskOutcome
  startedAt: number
  endedAt: number
  counts: ReceiptCounts
  /** At most MAX_RECEIPT_STEPS, oldest first. `more` says earlier ones were cut. */
  steps: StepView[]
  more: boolean
  /** The agent's plan, as intent only. Null when it wrote none. */
  plan: { goal: string; doneWhen: string } | null
}

export const MAX_RECEIPT_STEPS = 60

export function buildReceipt(
  items: readonly ActivityItem[],
  task: { id: string; startedAt: number; endedAt: number; outcome: TaskOutcome; plan: { goal: string; doneWhen: string } | null },
): TaskReceipt | null   // null when items is empty

export function receiptHeadline(r: TaskReceipt): string
// "Done · 14 steps · 1 min 20 s" then " · 2 approved · 1 declined" when non-zero

export function hasSkipped(r: TaskReceipt): boolean
// declined + expired + blocked > 0

export function formatDuration(ms: number): string
// "8 s", "1 min 20 s", "12 min"
```

Rules for `buildReceipt`:

- Only items whose `taskId` equals `task.id` are used.
- Read-only items (`observe`, `read_page`, `read_document`, `watch`, `wait`) count as steps but consecutive ones are merged into one line ("Looked at Safari 3 times") so a receipt is not mostly looking.
- `steps` uses `stepOf(item)` unchanged, so the receipt and the live list always agree.
- The expired and declined split reads `summary`. Add a field instead if `controller.ts` can set one cheaply: `ActivityItem.outcome?: 'expired'`. Prefer the field; string matching is the fallback for old rows.

`ChatMessage` in `shared/ipc.ts` gains one optional field:

```ts
/** A finished task's record. Only on a system message. */
receipt?: TaskReceipt
```

Store (`store.ts`), schema version 7:

```sql
ALTER TABLE messages ADD COLUMN receipt TEXT;       -- JSON, nullable
CREATE INDEX IF NOT EXISTS actions_at ON actions(at);
```

Reading a message parses `receipt` with a strict parser (`parseReceipt(unknown): TaskReceipt | null` in `shared/receipt.ts`). A row that fails to parse loads as a message without a receipt.

History types in `shared/history.ts`:

```ts
export interface HistoryTask {
  taskId: string
  sessionId: string
  /** Name and look at read time; null when the agent no longer exists. */
  agent: { name: string; look: LookId } | null
  title: string            // ActivityItem.taskTitle, or 'Untitled task'
  chatId: string | null    // null when the chat was deleted
  receipt: TaskReceipt     // built from the rows; outcome inferred when not stored (see below)
}
export interface HistoryPage { tasks: HistoryTask[]; nextBefore: number | null }
export interface HistoryFilter { sessionId?: string; skippedOnly?: boolean; before?: number; limit?: number }

export function groupByTask(items: readonly ActivityItem[]): Map<string, ActivityItem[]>
export function dayHeading(at: number, now: number): string   // 'Today' | 'Yesterday' | 'Mon, Nov 9'
```

Outcome for History rows: the audit rows do not hold how a task ended. Store it once, when the task ends, as one extra audit row of a new internal kind is **not** allowed (it would need a protocol change). Instead add a small table:

```sql
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY, session_id TEXT NOT NULL, chat_id TEXT,
  title TEXT NOT NULL, started_at INTEGER NOT NULL, ended_at INTEGER NOT NULL,
  outcome TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS tasks_started ON tasks(started_at);
```

Written once per finished task that has at least one audit row and is not incognito. History pages by `tasks.started_at`, then loads the audit rows for those task ids.

## IPC

Two request/response channels, validated in `ipc-schema.ts`:

| Channel | Argument | Returns |
|---|---|---|
| `kirogo:history-list` | `HistoryFilter` (`limit` 1 to 50, default 30; `before` a positive integer; `sessionId` a known id shape) | `HistoryPage` |
| `kirogo:history-clear` | none | `void` |

History data is **not** added to the snapshot. The view calls `listHistory` on open, on filter change, on "Show earlier", and again when `snap.sessions.some(taskRunning)` flips from true to false.

## Controller changes (`controller.ts`)

Keep these small, since the file is already too large (see spec 05):

1. Where a task ends (the existing end-of-turn and abort paths), call one new private method `finishReceipt(s, outcome)`:
   - skip when the task was off the record;
   - collect `this.activity.filter(a => a.taskId === task.id)`;
   - `buildReceipt(...)`; when not null, append a system message `{ role: 'system', text: receiptHeadline(r), receipt: r }` to the chat and write the `tasks` row.
2. The mapping from how a turn ended to `TaskOutcome`: normal end → `done`; `abort` → `stopped`; backend error → `failed`; a denial whose rule starts with `limit_` as the last item → `limit`.
3. `store.pruneHistory(now)` at startup: delete `actions` and `tasks` older than 90 days, then the oldest beyond 5,000 audit rows.

Put `finishReceipt` and the history handlers in a new file `app/src/main/history.ts` that takes the store and a few callbacks, so `controller.ts` gains under 20 lines.

## UI: the receipt in the chat

Component: `app/src/renderer/panel/Receipt.tsx`. Rendered by `Chat.tsx` for `m.role === 'system' && m.receipt`, before the existing `m.note` and plain notice branches.

Collapsed (default), narrow and wide panel alike:

```
┌──────────────────────────────────────────────────────────────┐
│ ✓  Done · 14 steps · 1 min 20 s · 2 approved          ▸ Show │
└──────────────────────────────────────────────────────────────┘
```

With skipped steps:

```
┌──────────────────────────────────────────────────────────────┐
│ !  Done · 14 steps · 1 min 20 s · 1 declined · 1 blocked  ▸  │
└──────────────────────────────────────────────────────────────┘
```

Expanded:

```
┌──────────────────────────────────────────────────────────────┐
│ ✓  Done · 14 steps · 1 min 20 s · 2 approved          ▾ Hide │
├──────────────────────────────────────────────────────────────┤
│ PLAN                                                         │
│ Copy the receipt totals into the expense form                │
│ Done when: the form shows Total $184.20 and the PDF is in    │
│ Receipts/2026                                                │
│                                                              │
│ STEPS                                                        │
│  1  Looked at Preview (3 times)                              │
│  2  Clicked "Amount" in Safari                               │
│  3  Typed 6 characters                                       │
│  4  Clicked "Submit" in Safari           approved by you     │
│  5  Pressed Return in Safari             you declined        │
│  6  Clicked "Delete" in Finder           blocked: Klip asks… │
│  …                                                           │
│                                              Open in History │
└──────────────────────────────────────────────────────────────┘
```

Layout rules:

- The receipt is a full-width row in the message column, aligned with agent replies (left), `max-width` the same as `.message__prose`.
- Container: `background: var(--surface-1)`, `border: 1px solid var(--line)`, `border-radius: var(--radius-m)`, no shadow.
- Head: one row, `padding: var(--space-2) var(--space-3)`, `gap: var(--space-2)`, `min-height: 36px`. The whole head is the button.
- Head text: `font-size: var(--text-small)`, `color: var(--text-2)`. The outcome word is `var(--text-1)`, `font-weight: var(--weight-medium)`.
- Mark: 16 px icon. Done with nothing skipped: `CheckIcon`, `color: var(--done-text)`. Anything skipped: an exclamation icon, `color: var(--possess-text)`. Stopped: `StopIcon`, `var(--text-3)`. Failed or limit: `var(--danger-text)`.
- Disclosure label ("Show" / "Hide") right-aligned, `var(--text-3)`, with `ChevronIcon` rotated 90° when open (`transition: rotate var(--dur) var(--ease-out)`; none under reduced motion).
- Body: `padding: var(--space-3)`, `border-top: 1px solid var(--line)`.
- Section labels ("PLAN", "STEPS"): `font-size: var(--text-caption)`, `letter-spacing: 0.04em`, `color: var(--text-3)`, `margin-bottom: var(--space-1)`.
- Steps: `<ol>` with CSS counters, number column 20 px wide, right-aligned, `var(--text-3)`, tabular numbers. Row `padding: var(--space-1) 0`, `font-size: var(--text-small)`.
- The right-hand state text is in the same row when it fits and wraps under the step text below 420 px of container width. Colors: approved `var(--text-3)`, declined and expired `var(--possess-text)`, blocked and failed `var(--danger-text)`. The words carry the meaning; the color only supports it.
- A step list longer than 12 rows gets `max-height: 320px; overflow: auto` and is focusable (`tabIndex={0}`, `role="group"`, `aria-label="Steps of this task"`), the same way code blocks are made focusable today.
- "Open in History" is a `.linkbtn` at the bottom right. It switches the panel to History with this task expanded.

Class names (BEM, like the rest of `panel.css`): `.receipt`, `.receipt__head`, `.receipt__mark`, `.receipt__line`, `.receipt__toggle`, `.receipt__body`, `.receipt__label`, `.receipt__plan`, `.receipt__steps`, `.receipt__step`, `.receipt__state`. `data-outcome` and `data-skipped` on `.receipt` drive the colors.

Markup:

```tsx
<div className="receipt" data-outcome={r.outcome} data-skipped={hasSkipped(r) || undefined}>
  <button type="button" className="receipt__head" aria-expanded={open} aria-controls={`receipt-${r.taskId}`} onClick={() => setOpen(!open)}>
    <span className="receipt__mark" aria-hidden="true"><Mark outcome={r.outcome} skipped={hasSkipped(r)} /></span>
    <span className="receipt__line">{receiptHeadline(r)}</span>
    <span className="receipt__toggle">{open ? 'Hide' : 'Show'} <ChevronIcon /></span>
  </button>
  {open && (
    <div className="receipt__body" id={`receipt-${r.taskId}`}>
      {/* plan, then <ol className="receipt__steps"> */}
    </div>
  )}
</div>
```

## UI: live steps while streaming (Requirement 1)

In `Chat.tsx` change only the conditions:

```tsx
const showWorking = running && !(last?.role === 'ghost' && last.streaming)
// before: plan and steps were inside showWorking
{showWorking && <div className="working" role="status">…</div>}
{running && session.plan && <PlanCard plan={session.plan} />}
{running && session.steps.length > 0 && <ol className="steplist" …>…</ol>}
```

When the task ends, `session.steps` empties and the receipt message arrives in the same snapshot, so the live list is replaced by the receipt with no gap. Verify there is no frame where both show.

## UI: the History view

Component: `app/src/renderer/panel/History.tsx`. Add to `VIEWS` in `Panel.tsx`:

```ts
{ id: 'actions', label: UI_NAMES.routines, Icon: ActionsIcon },
{ id: 'history', label: 'History', Icon: ClockIcon },   // new icon in shared/icons.tsx, 20 px, same stroke as the others
{ id: 'style', label: 'Style', Icon: HangerIcon },
{ id: 'settings', label: 'Settings', Icon: GearIcon },
```

Wide panel (680 px and up). The sidebar is unchanged; History fills `panel__body`:

```
┌───────────────┬──────────────────────────────────────────────────────────────┐
│ Klip          │ ← History                                                     │
│               ├──────────────────────────────────────────────────────────────┤
│ AGENTS        │ [ All agents ▾ ]  [ ☐ Only tasks with skipped steps ]  Clear…│
│ ● Klip        │                                                              │
│ ● Wisp        │ TODAY                                                        │
│ + New agent   │ ┌──────────────────────────────────────────────────────────┐ │
│               │ │ ● Klip  Copy the receipt totals into the expense…  2:14 PM│ │
│               │ │   ✓ Done · 14 steps · 1 min 20 s · 2 approved           ▸ │ │
│ ▣ Routines    │ ├──────────────────────────────────────────────────────────┤ │
│ ◷ History  ◀  │ │ ● Wisp  What is this error?                       1:02 PM│ │
│ ♁ Style       │ │   ✓ Done · 1 step · 6 s                                 ▸ │ │
│ ⚙ Settings    │ └──────────────────────────────────────────────────────────┘ │
│ ◉ Hide from…  │ YESTERDAY                                                    │
│               │ ┌──────────────────────────────────────────────────────────┐ │
│               │ │ ● Klip  Send the weekly report to Katie          9:03 AM │ │
│               │ │   ! Stopped · 9 steps · 44 s · 1 declined               ▸ │ │
│               │ └──────────────────────────────────────────────────────────┘ │
│               │                    [ Show earlier ]                          │
└───────────────┴──────────────────────────────────────────────────────────────┘
```

Narrow panel (under 680 px): the same content in one column. The filter bar wraps: the agent select on the first line full width, the checkbox and "Clear…" on the second line with "Clear…" pushed right.

Layout rules:

- Page padding matches the Routines view (reuse its wrapper class; check `Actions.tsx` for the name).
- Filter bar: `display: flex; flex-wrap: wrap; gap: var(--space-2); align-items: center; margin-bottom: var(--space-4)`. The select and checkbox use the existing control classes in `styles/controls.css`. "Clear…" is `btn btn--secondary btn--small`, `margin-left: auto`.
- Day heading: `font-size: var(--text-caption)`, `letter-spacing: 0.04em`, `color: var(--text-3)`, `margin: var(--space-4) 0 var(--space-2)`. It is an `<h3>`.
- A day's tasks sit in one card: `background: var(--surface-1)`, `border: 1px solid var(--line)`, `border-radius: var(--radius-m)`, rows divided by `border-top: 1px solid var(--line)`.
- Row: a `<button>` filling the row, `padding: var(--space-3)`, two lines.
  - Line 1: an 8 px color dot in the agent's look color (use the same `data-look` hook the tabs use), the agent name (`var(--weight-medium)`, `var(--text-1)`), the task title (`var(--text-1)`, one line, ellipsis), the time right-aligned (`var(--text-3)`, `var(--text-caption)`, tabular numbers).
  - Line 2: the receipt headline with its mark, `var(--text-2)`, `var(--text-small)`, and the chevron at the right.
  - Hover: `background: var(--surface-2)`. Focus: the standard `--focus-ring` outline, inset 2 px.
- Expanded row: the receipt body (plan and steps) renders under the row inside the same card, with `background: var(--surface-0)` and `padding: var(--space-3) var(--space-3) var(--space-3) var(--space-7)`, plus a footer row with "Open chat" (`btn btn--secondary btn--small`) when `chatId` is set.
- An agent that no longer exists shows as "Closed agent" with a neutral dot (`var(--text-3)`).
- "Show earlier": centered `btn btn--secondary btn--small`, shown while `nextBefore !== null`. While loading it shows the spinner and is disabled.

States:

| State | What shows |
|---|---|
| Loading first page | Three skeleton rows using the existing `.skeleton` class |
| Empty, no filter | The agent mascot at 64 px, a heading "Nothing here yet", and "When an agent works in your apps, each task shows here with the steps it took." with a `btn btn--primary` "Go to chat" |
| Empty, with a filter | "No tasks match." and a `linkbtn` "Clear filters" |
| Load failed | "Couldn't load history." and a `linkbtn` "Try again". No stack trace |
| Clear confirm | The "Clear…" button turns into an inline confirm: "Delete all history? [Cancel] [Delete]" in the filter bar, with focus moved to Cancel. Not a 3-second timeout (see U13) |

Shortcuts: none new. Esc goes back to chat through the existing handler in `Panel.tsx`.

## Error handling

- A receipt that fails `parseReceipt` is dropped; the message shows as a plain notice with its text.
- `listHistory` with a bad argument is rejected by the schema layer and the view shows the load-failed state.
- A task with rows but no `tasks` row (crash before the end) shows in History with outcome `stopped` and the time of its last row as the end.

## Security and privacy check

- No new data leaves the Mac. Nothing here is sent to an agent CLI.
- The receipt and History show `summary`, `reason`, the action kind and the app name. Add a test that a `type` item renders its length ("Typed 6 characters") and that no string longer than the summary reaches the DOM.
- Approval previews (the text a `type` action will type) live only in `Approvals` until the card resolves. They must not be copied into a receipt.
- "Delete everything" in Settings (if it exists; check Settings → Privacy) must also clear `tasks`, `actions` and the `receipt` column.
  - Checked (task 0.2): there is no Privacy page and no "delete everything". Settings → This Mac has "Delete the open chat", which removes that chat's messages, so its receipt messages go too; its History rows stay until **Clear history** in the History view, which deletes `tasks`, `actions` and the receipt messages. That split is on purpose: History is the record of what agents did, kept apart from the chat text.

## Testing

Pure, in `shared/receipt.test.ts` and `shared/history.test.ts`:

- Unit: headline wording for each outcome; duration formats at 0 s, 59 s, 60 s, 61 s, 12 min; merge of consecutive looks; the 60-step cap sets `more`.
- Property (fast-check):
  - `counts.steps` equals the number of items for the task, whatever their order.
  - An item with status `denied` or `declined` never yields a step with state `done`.
  - `buildReceipt(items, t)` ignores items of other tasks: adding any of them changes nothing.
  - `parseReceipt(JSON.parse(JSON.stringify(r)))` equals `r`; any object that fails the schema returns null.
  - `hasSkipped(r)` is true exactly when declined + expired + blocked is above zero.
- Store: the migration to version 7 on a version 6 database keeps every message; pruning keeps the newest rows.
- IPC: `ipc-schema.test.ts` covers both new channels.
- Component (once spec 05 adds a DOM for tests): `Receipt` collapsed and expanded, with and without skipped steps; `History` empty, loaded and failed.

Manual, in `npm run dev`:

1. Run the practice task. During it, the steps stay visible while the reply streams. At the end, one receipt appears and the live list is gone.
2. Decline one approval and let one expire. The receipt shows both, with the caution mark.
3. Quit and reopen. The receipt is still in the chat.
4. Run an incognito Routine. No receipt, no History row.
5. Open History in light and dark, wide and narrow.
