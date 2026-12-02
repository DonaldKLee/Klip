# Implementation Plan

Layout only; no new IPC or capability. Built.

- [x] 1. Properties view
  - [x] 1.1 `renderer/panel/Properties.tsx`: name input, colour swatches (`LOOKS`), Runs-on select, costume/hair selects from `ITEMS` with unlock hints for locked items; wired to existing preload IPC (`renameGhost`, `setGhostLook`, `setGhostBackend`, `equipCostume`, `equipHair`)
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_
  - [x] 1.2 The Style view opens as Properties; "See all N styles" flips to the existing wardrobe grid (unchanged), and leaving Style resets back to the inspector
    - _Requirements: 2.1, 2.2_

- [x] 2. Tests and checkpoint
  - [x] 2.1 `regressions.test.tsx` #11 updated to reach the grid via "See all"; `css-tokens.test.ts` stays green (props CSS is token-only, `12-polish.css` under 800 lines)
    - _Requirements: 1.2, 1.4, 1.5, 3.2_
  - [x] 2.2 Checkpoint: `npm run typecheck`, `npm test`

Note: no HLD decision needed — no capability, policy or data change (requirement 3). The unlockable grid and all achievement data are untouched.
