# Implementation Plan

Run `cd app && npm run typecheck && npm test` at the checkpoint. Do not commit. Do not touch `protocol.ts`, `policy.ts`, `bridge-server.ts` or `ghost-hands/**`. Read `.kiro/steering/` first. Check in `npm run dev` with a ghost actively using the desktop.

- [x] 1. Pure rule
  - [x] 1.1 Add `shared/quickbar-blur.ts` with `hideOnBlur(desktopHeld)` and a test
    - _Requirements: R1.1, R1.2_
- [x] 2. Main process
  - [x] 2.1 `WindowManager`: add `desktopHeld` and `setDesktopHeld`; use `hideOnBlur` in the blur handler; hide a blurred bar when the desktop is released
    - _Requirements: R1.1, R1.2, R1.3, R1.4, R2.1, R2.2_
  - [x] 2.2 `Controller`: call `setDesktopHeld` from `takeDesktop` and `releaseDesktop`
    - _Requirements: R1.1, R1.3_
- [x] 3. Docs and checkpoint
  - [x] 3.1 Record the decision in `docs/02-high-level-design.md`
    - _Requirements: C4, R5_
  - [x] 3.2 Checkpoint: typecheck and tests pass
- [x] 4. Verify in the running app
  - [ ] 4.1 Bar stays open and overlaid while a ghost types; typing isolated; absent from snapshots; Esc still stops; hides after release
    - _Requirements: R1, R2, R3, R4, R5_
