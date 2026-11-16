# task-receipt-and-history: tasks

- [x] 0. Confirm the findings in the running app
  - [x] 0.1 Watch the step list vanish when a reply starts streaming, and confirm that a policy denial leaves nothing in the chat (Requirement 3.4)
  - [x] 0.2 Check what Settings → Privacy offers for deleting data, and note it in `design.md`
- [x] 1. Steps stay while streaming
  - [x] 1.1 Move the plan and step list out of `showWorking` in `Chat.tsx`
    - _Requirements: 1.1, 1.2, 1.3_
- [x] 2. Receipt, pure logic
  - [x] 2.1 `shared/receipt.ts`: types, `buildReceipt`, `receiptHeadline`, `hasSkipped`, `formatDuration`, `parseReceipt`
    - _Requirements: 2.3, 2.4, 2.6, 3.1, 3.2_
  - [x] 2.2 Unit and property tests
    - _Requirements: 2, 3_
- [x] 3. Receipt, storage and main
  - [x] 3.1 Schema version 7: `messages.receipt`, `tasks` table, index; migration test
    - _Requirements: 2.7, 5.1_
  - [x] 3.2 `main/history.ts` with `finishReceipt`; call it from the task-end and abort paths; skip incognito
    - _Requirements: 2.1, 2.2, 2.8_
  - [x] 3.3 Add `receipt?` to `ChatMessage`; load and save it
    - _Requirements: 2.7_
- [x] 4. Receipt, UI
  - [x] 4.1 `Receipt.tsx` and its CSS; render from `Chat.tsx`
    - _Requirements: 2.5, 2.6, 3.3, 6.1, 6.2_
  - [~] 4.2 Checkpoint: typecheck, tests, and manual steps 1 to 4
- [x] 5. History
  - [x] 5.1 `shared/history.ts` with `groupByTask`, `dayHeading` and tests
    - _Requirements: 4.2_
  - [x] 5.2 Store queries (page by `tasks.started_at`, rows by task ids), `pruneHistory`, `clearHistory`
    - _Requirements: 4.6, 5.1, 5.2, 5.3_
  - [x] 5.3 IPC channels with schemas, preload methods, `ipc-schema.test.ts` rows
    - _Requirements: 4_
  - [x] 5.4 `History.tsx`, the `ClockIcon`, the `VIEWS` entry, CSS, all five states
    - _Requirements: 4.1 to 4.9, 6.3, 6.4_
  - [x] 5.5 "Open in History" from a receipt and "Open chat" from a row
    - _Requirements: 4.8_
- [x] 6. Docs
  - [x] 6.1 Add a "History" paragraph to `docs/features.md`; record the decision (D80 or the next free number) in `docs/02-high-level-design.md`; update `FACTS` if a count changes
- [x] 7. Final checkpoint: `npm run typecheck`, `npm test`, manual step 5, and confirm no typed text appears anywhere in History

Status (Nov 16, 2026): done, except the manual steps that need a live agent CLI task.

- 0.1: confirmed in the code. The step list was inside `showWorking`. It now stays while the reply streams; `Chat.test.tsx` checks this.
- 0.2: there is no Privacy page. The note is in `design.md`.
- 4.2: typecheck and tests pass. Manual step 3 (quit and reopen) was checked in the real app: a stored receipt shows in the chat after a restart. Steps 1, 2 and 4 need the owner, because each runs a real task that moves the mouse:
  1. Run the practice task, and watch the steps stay while the reply streams.
  2. Decline one card and let one expire.
  3. Run an incognito Routine.
- 7: History was seen in the real app in light and dark, at 860 and 600 px (manual step 5). `history.test.ts` runs a `type` request with its preview through `finishReceipt`, then scans the database files: only the length is there.

Differences from `design.md`, made while building:

- The `tasks` table stores the receipt JSON, so History needs no audit-row lookup, and the plan shows in History. The audit rows are only pruned, not read by History. `shared/history.ts` has `groupByDay` instead of `groupByTask`.
- The IPC channels are `listHistory` and `clearTaskHistory` (`clearHistory` already clears one chat).
- A task that crashed before its end has no `tasks` row and so does not appear in History. Backfilling from audit rows would also surface incognito tasks, which keep input-action rows there.
- The decision is D80.
- Settings has no "delete everything" path today (task 0.2), so Clear history in the History view is the only place that deletes receipts.
