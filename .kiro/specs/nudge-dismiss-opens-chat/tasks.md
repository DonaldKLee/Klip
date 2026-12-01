# nudge-dismiss-opens-chat: tasks

- [x] 1. Write the bug condition exploration test (fails before the fix)
  - `service.test.ts`: dismiss a nudge, then `justAnswered(helperId)` is true within 700 ms and false after
  - _Bugfix: 1.3, 2.3_
- [x] 2. Write preservation tests (pass before and after)
  - An ordinary ghost click with no answer still opens the chat; choose/dismiss outcomes in the ledger are unchanged
  - _Bugfix: 3.1, 3.3, 3.4_
- [x] 3. Fix
  - [x] 3.1 `GhostActor`: track a press that started on the ghost button; `onPointerUp` opens only after one, also while the helper works
    - _Bugfix: 1.1, 1.2, 2.2_
  - [x] 3.2 `NudgeBubble`: stop pointer-down and pointer-up from propagating out of the bubble
    - _Bugfix: 2.4_
  - [x] 3.3 `ProactiveService.justAnswered`, set by `dismiss`, `choose` and `answerHabitOffer`; `Controller.openGhost` ignores the helper while it is true
    - _Bugfix: 1.3, 2.1, 2.3_
- [x] 4. Checkpoint: `npm run -s typecheck` and `npm test` in `app/`

Status (Nov 24, 2026): built. `npm run -s typecheck` and `npm test` pass.

- Main guard: `justAnswered` tests in `service.test.ts` (timing, and a property over every kind of answer).
- Renderer guard (3.1, 3.2) has no automated test: there is no overlay component harness yet. It needs the manual check in `design.md` on a real Mac.
