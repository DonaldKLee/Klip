# Implementation Plan

Work top to bottom. Each phase ships on its own. Run `npm run -s typecheck` and `npm test` in `app/`, and `uv run --quiet pytest -q` in `ghost-hands/`, at every checkpoint. Do not add a runtime dependency.

## Phase 0: Confirm

- [x] 0.1 Read `app/src/main/index.ts` and `controller.ts` and list every IPC handler whose arguments are not checked, in `design.md`
  - _Requirements: 3.1_
- [ ] 0.2 Spike: does the installed Codex CLI forward named variables from its own environment to an MCP server (`env_vars`)?
  - Record the version and the result. If yes, note it as an option; the file path stays the common route
  - _Requirements: 2.2_
- [ ] 0.3 Confirm the single-instance flow: launch twice and note what the loser creates before it quits
  - _Requirements: 5.1_

## Phase 1: Screenshots and token

- [x] 1. Screenshots stay in memory
  - [x] 1.1 Add `CAPTURE_FAILED`, remove `_capture_with_screencapture`, and return the error when both in-memory methods fail
    - _Requirements: 1.1, 1.2_
  - [x] 1.2 Add `sweep_temp()` at start-up
    - _Requirements: 1.3_
  - [x] 1.3 Add the no-disk AST test and the capture-failure test
    - _Requirements: 1.4_
- [x] 2. Token off the command line
  - [x] 2.1 Write the token file in `app/src/main/ghost-hands.ts` (0700 directory, 0600 file) and stop setting `KIROGO_BRIDGE_TOKEN`
    - _Requirements: 2.1, 2.2_
  - [x] 2.2 Read `KIROGO_BRIDGE_TOKEN_FILE` in `bridge.py`, with the env fallback and fail-closed error
    - _Requirements: 2.3, 2.4_
  - [x] 2.3 Delete the file in `revoke()` and sweep `run/tokens/` in `cleanup.ts`
    - _Requirements: 2.2_
  - [x] 2.4 Write the sentinel-token launch-argument test for Kiro, Claude and Codex, and the Python tests for the three read paths
    - _Requirements: 2.4, 2.5_
- [x] 3. Checkpoint: typecheck and tests pass; with a Codex task running, `ps -ww` shows no token

## Phase 2: IPC and windows

- [x] 4. IPC schemas
  - [x] 4.1 Move the parse helpers to `app/src/shared/parse.ts`, and add `ipc-schema.ts` with the table and the `none` entries
    - _Requirements: 3.1, 3.4_
  - [x] 4.2 Change `handle()` in `index.ts` to take a key and parse first; migrate `dockGhosts`, `overlayInteractive`, `resizeQuickBar` and `sendPrompt` first, then the rest
    - _Requirements: 3.1, 3.2_
  - [x] 4.3 Write the coverage test and the parser property test
    - _Requirements: 3.3_
- [x] 5. Sender, permissions and CSP
  - [x] 5.1 Build the allowed-pages set and test `trusted()` as a pure function
    - _Requirements: 4.1, 4.2_
  - [x] 5.2 Deny all permission requests and checks on the default session
    - _Requirements: 4.3_
  - [x] 5.3 Add the `strip-dev-csp` plugin and check a production build has no `ws://localhost`
    - _Requirements: 4.4_
- [x] 6. Return early when the lock is not taken
  - _Requirements: 5.1, 5.2_
- [x] 7. Checkpoint: typecheck and tests pass; a production build starts and all three windows load under the strict sender check

## Phase 3: Tidy and record

- [x] 8. Move the capture helper to `app/src/main/dev-capture.ts`, load it only when not packaged, and check the packaged bundle for the capture strings
  - _Requirements: 6.1, 6.2, 6.3_
- [x] 9. Fix the wording of rule 7 in `.kiro/steering/security.md`, the HLD threat table and D9, and add the handshake-pid note
  - _Requirements: 7.1, 7.2, 7.3_
- [x] 10. Mark these items fixed in `docs/13-existing-features-review.md` sections 5 and 17
- [ ] 11. Final checkpoint: typecheck, `npm test`, `uv run pytest`, and a hero-task run

## Status (November 9, 2026)

Built and tested: everything except the spikes and the manual checks.

- 0.1: the review's claim that `dockGhosts` and `overlayInteractive` pass values on unchecked was wrong; the controller methods already checked them. The schema layer still covers every channel.
- Not done: 0.2 (does Codex forward named variables from its own environment? The file route works for all three agents, so this is optional), 11 (the final hero-task run and `ps -ww` check on a real Mac), and the matching manual checks in tasks 3 and 7.
- Departure from the design: the schema table is a small typed DSL (`id`, `text`, `bool`, `num`, `obj`, `ids`, optional, nullable) in `app/src/shared/ipc-schema.ts`, not one parser per channel. It guarantees types, sizes and finiteness; the controller still checks meaning.
