# Implementation Plan

Built: pure logic, the ghost-hands tools, the bridge message, the overlay (shapes, notes, Hide, Clear). Also built: re-anchoring (watcher, 60 s) and the chat line. Also built: Hey Klip show mode, Next, tray item. Also built: calls setting, math in notes, text highlights, the placement eval. Seen only in a rendered test page, not in the running app. Not built: the chips, real-page checks in Safari, Chrome and Preview. Marks have no timer (they stay until cleared or the app quits; Esc no longer clears them). Do not commit. Write each property test with the code it covers.

- [x] 1. Klip is the first agent (D78): done, see HLD.
- [x] 2. Pure logic
  - [x] 2.1 `shared/doodle.ts`: schema, caps, strict parse, expiry, reanchor; property tests
    - _Requirements: 1.1, 1.2, 1.3, 3.1, 3.3_
- [x] 3. ghost-hands
  - [x] 3.1 `core/marks.py` and `mark_screen`, `clear_marks`; secure-field and blocked-app filter tests
    - _Requirements: 1.4, 2.3, 2.5_
- [x] 4. Main and overlay
  - [x] 4.1 `main/doodle.ts` and the overlay window with click-through hit-testing
    - _Requirements: 2.1, 2.2, 3.4_
  - [x] 4.2 `Doodles.tsx`: circle, arrow, badge, box, underline; two-tone strokes; glow frame; reduced motion
    - _Requirements: 4.3, 4.4_
  - [x] 4.3 Notes with close, drag and pin; Hide; the chat line and Clear button; menu bar item
    - _Requirements: 4.1, 4.2, 4.5_
- [x] 5. Navigation flow
  - [x] 5.1 Prompt and tool text for route marking; Next; Do it for me
    - _Requirements: 5.1, 5.2, 5.3, 5.4_
- [x] 6. Calls and quality
  - [x] 6.1 Call detection and "Doodles during calls"
    - _Requirements: 2.6_
  - [x] 6.2 Placement eval on about 30 saved pages
    - _Requirements: 7.1_
- [x] 7. Notes with math, text highlights (spike: 12 of 12 on a real app). Hint, Show steps and Check my work chips are not built
    - _Requirements: 6.1_
