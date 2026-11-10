# Implementation Plan

Run `npm run -s typecheck` and `npm test` in `app/`, and `uv run --quiet pytest -q` in `ghost-hands/`, at every checkpoint. Do not commit. Edits to `policy.ts` trigger the security-review hook.

- [x] 1. Protocol and pure rule
  - [x] 1.1 Add `preview` to the `action.request` message and `MAX_PREVIEW_CHARS` in `shared/protocol.ts`; reject bad previews whole, drop a length mismatch
    - _Requirements: 2.1, 5.1, 5.2_
  - [x] 1.2 Create `shared/approval-preview.ts` with `approvalPreview`, `PREVIEW_LIMITS`, `truncatePreview`
    - _Requirements: 2.4, 3.2, 3.3, 4.1_
  - [x] 1.3 Write the three properties (rule, parser, truncation)
    - _Requirements: 2.3, 3.2, 4.1, 5.1_
- [x] 2. Main process
  - [x] 2.1 Extend `ApprovalRequest` and `Approvals.request`; drop the preview on finish
    - _Requirements: 2.2_
  - [x] 2.2 Pass `approvalPreview(...)` from `Controller.onRequest`; never copy `preview` to the item
    - _Requirements: 2.3_
  - [x] 2.3 Write the approvals-lifetime property and the sentinel test (store, activity, console)
    - _Requirements: 2.2, 2.3_
- [x] 3. ghost-hands
  - [x] 3.1 `Bridge.request` and `Actuator._decide` accept a preview; `type_text` passes it; `FakeBridge` records it
    - _Requirements: 2.1, 3.1_
  - [x] 3.2 Python tests: preview equals text; secure focus sends no request; other tools send none
    - _Requirements: 3.1_
- [x] 4. Cards
  - [x] 4.1 Add `ApprovalPreview` and styles
    - _Requirements: 1.1, 1.4, 4.1, 4.2, 4.3_
  - [x] 4.2 Use it in `ApprovalCard`, `ApprovalBubble`, `QuickApproval`
    - _Requirements: 1.2, 1.3_
- [x] 5. Docs
  - [x] 5.1 Add D40 to `docs/02-high-level-design.md`; update README ("shown on the card, never stored")
    - _Requirements: 5.3_
- [x] 6. Checkpoint: typecheck, `npm test`, `uv run pytest` pass
