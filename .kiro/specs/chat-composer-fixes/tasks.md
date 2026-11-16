# chat-composer-fixes: tasks

- [x] 1. Real bugs (do first)
  - [x] 1.1 Split the `try` in `send()`; add `sendError`; check the quick bar for the same pattern
    - _Requirements: 1.1, 1.2, 1.3, 1.4_
  - [x] 1.2 Hide the practice card and the practice starter when out of limit
    - _Requirements: 3.1, 3.2, 3.3_
  - [x] 1.3 Checkpoint: typecheck and tests pass
- [x] 2. Drafts
  - [x] 2.1 `shared/drafts.ts` with tests
    - _Requirements: 2.4, 2.5_
  - [x] 2.2 `useDraft` hook; use it in `Chat.tsx`; skip incognito; flush on hide
    - _Requirements: 2.1, 2.2, 2.3, 2.6, 2.7, 2.8_
  - [x] 2.3 Clear `klip.drafts.v1` from the "delete everything" path, if one exists (no such path exists today; "Wipe now" only clears proactive context)
    - _Requirements: 2.5_
- [x] 3. Message actions
  - [x] 3.1 `PencilIcon`; Copy and Edit under sent messages; CSS with reserved height
    - _Requirements: 4.1, 4.2, 4.3, 4.5, 4.6, 4.7_
  - [x] 3.2 The replace confirm bar
    - _Requirements: 4.4_
- [x] 4. Accessibility
  - [x] 4.1 `shared/announce.ts` with tests; move the live region
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5_
  - [x] 4.2 Close confirm without a timeout, wide and narrow layouts
    - _Requirements: 6.1, 6.2, 6.3, 6.4_
- [x] 5. Final checkpoint: typecheck, `npm test`, `ui-words.test.ts` still passes, and the manual list in `design.md`

Status (Nov 16, 2026): done, except the VoiceOver check.

- Drafts: a draft survived a restart of the real app; it was typed, Klip was killed, and the draft was back on reopen.
- Edit with and without a draft is a component test in `Chat.test.tsx`: Replace and Cancel.
- `ui-words.test.ts` passes.
- Needs the owner: with VoiceOver on, send a message and confirm one announcement when the reply ends. `shared/announce.ts` and its tests cover the logic.
- The close confirm is a popover under the tab row in both layouts.
