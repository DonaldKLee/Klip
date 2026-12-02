# Implementation Plan

- [x] 1. `show` step in the recipe schema
  - [x] 1.1 Add `{ do: 'show'; topic: string }` to `Step`; parse with `text(..., RECIPE_LIMITS.prompt)` rejecting empty; `describeStep`; `costsTokens`; `routine-summary` phrase
    - _Requirements: 1.1, 1.2, 1.3, 1.5_
  - [x] 1.2 `recipes.test.ts`: parse, round-trip, reject empty topic, never runs untapped
    - _Requirements: 1.1, 1.2, 1.5_

- [x] 2. Policy: look-only `show`
  - [x] 2.1 `evaluateStep` decides `show` like `glance` (tap-only, never auto)
    - _Requirements: 2.1_
  - [x] 2.2 `mark_screen` (a `doodle.update` bridge message, not an action) and `point` (READ_ONLY_KINDS) already allowed under `observeOnly`; click/type/keys/scroll/open stay denied
    - _Requirements: 2.2, 2.3_

- [x] 3. Teach prompt
  - [x] 3.1 `show.ts` `teachPrompt(topic)` extending `showPrompt` with the "never the answer" + "Your turn" rules
    - _Requirements: 3.1_

- [x] 4. Wiring
  - [x] 4.1 `proactive/service.ts` `tapped`: `show` branch picks `teachPrompt` (study group or `studyActive`) vs `showPrompt`, starts off-record `{ glance: true, show: true }`; `offerable` handles `show`
    - _Requirements: 3.2, 3.3, 3.4, 2.4_
  - [x] 4.2 `glance: true` makes the controller run the task `observeOnly` (action-gate); the show/teach prompt carries the drawing instructions
    - _Requirements: 2.2, 4.4_

- [x] 5. Built-ins
  - [x] 5.1 `builtin-stuck`: "You seem stuck on this one. Want me to show you how?" + Show me / Look at my screen; `builtin-assignment`: Show me how first; old lines added to `RETIRED_TEXT`
    - _Requirements: 4.1, 4.2, 4.3_
  - [x] 5.2 `service.test.ts`: Show-me tap runs look-only with the teach prompt ("Stop before the final answer")
    - _Requirements: 2.1, 2.2, 3.2, 4.4_

- [x] 6. Docs and checkpoint
  - [x] 6.1 Record D88 in `docs/02-high-level-design.md`; `show.test.ts`/`recipes.test.ts` cover the new words
    - _Requirements: 4.1, 4.2, 4.3_
  - [x] 6.2 Checkpoint: `npm run typecheck`, `npm test`, `uv run pytest`
