# Implementation Plan

Work top to bottom. Phase 1 alone gives the biggest protection. Run `npm run -s typecheck` and `npm test` in `app/`, and `uv run --quiet pytest -q` in `ghost-hands/`, at every checkpoint. Change behavior only where a requirement says so; the parser refactor must keep every existing test green.

## Status

Checked against the repository by the `spec-auditor` custom agent (`.kiro/agents/spec-auditor.json`), then spot-checked by hand.

- Done: the CI workflow, the test-file check, the fixture-clean test, the pure backend parsers (`app/src/main/backends/events.ts`), the idle watcher, and Try again.
- Not done: the recording script (2.1); recorded fixtures (2.2 is hand-written, and the cancel and error turns are incomplete); the junk-line property for the Kiro parser (3.5); wiring `lease.ts` into `controller.ts` (8.1, which also leaves 8.2 covering `DesktopLease` alone).
- Needs a person: 1.3, 1.4, and the manual checkpoints (4, 7, 10), which need a pull request on GitHub and real agent CLIs.

## Phase 1: CI

- [ ] 1. Add the workflow
  - [x] 1.1 Create `.github/workflows/ci.yml` with the `app` and `ghost-hands` jobs, pin actions by commit hash, and set the Node version to 22.13 or later
    - _Requirements: 1.1, 1.2, 1.3, 1.5, 1.6_
  - [x] 1.2 Add the skipped-test check (shipped as `scripts/check-tests.mjs`, covering test files and focused or skipped tests) and run it in CI
    - _Requirements: 1.4, 6.3_
  - [ ] 1.3 Open a pull request with one deliberately failing test, confirm both checks go red, then remove it
    - _Requirements: 1.1, 1.2_
  - [ ] 1.4 Confirm `store.test.ts` and the rest pass on the runner's Node; fix anything that only passed on a Mac
    - _Requirements: 1.1, 6.2_

## Phase 2: Replay tests

- [ ] 2. Record
  - [ ] 2.1 Write `scripts/record-backend-fixture.mjs` with the redaction pass
    - _Requirements: 2.4_
  - [ ] 2.2 Record four turns for each of Kiro, Claude Code and Codex (text, tool call, error, cancel) into `app/src/main/__fixtures__/`, and write each `*.expected.json` by hand after reading the raw lines
    - _Requirements: 2.1_
  - [x] 2.3 Add `fixtures-clean.test.ts` that fails on a home path, an email or a token shape
    - _Requirements: 2.4_
- [ ] 3. Split the parsers
  - [x] 3.1 Add `BackendEvent`, `applyEvents` and its tests (one `onEnd` always) (shipped as `BackendStep` and `applyStep` in `backends/events.ts`)
    - _Requirements: 2.2, 2.6_
  - [x] 3.2 Extract `parseClaudeLine` from `claude.ts` and add its replay tests (shipped as `parseClaudeEvent`)
    - _Requirements: 2.2, 2.3, 2.5_
  - [x] 3.3 Extract `parseCodexLine` from `codex.ts` and add its replay tests (shipped as `parseCodexEvent`)
    - _Requirements: 2.2, 2.3, 2.5_
  - [x] 3.4 Extract the Kiro message handling (`onData`, `onUpdate`, `onPermission`) as a pure function that returns events and replies, and test the permission replies (shipped as `parseKiroUpdate` and `kiroPermissionReply`)
    - _Requirements: 2.2, 2.3, 2.5_
  - [ ] 3.5 Add the junk-line property for each parser
    - _Requirements: 2.5_
- [ ] 4. Checkpoint: typecheck and tests pass; run one real turn per CLI by hand and compare the chat with the version before the refactor

## Phase 3: Quiet and crashed turns

- [x] 5. Idle watcher
  - [x] 5.1 Add `IdleWatch` with injected timers and its tests
    - _Requirements: 3.1, 3.2, 3.3_
  - [x] 5.2 Touch it from each backend; pause and resume it around approvals and ghost-hands calls in `controller.ts`
    - _Requirements: 3.4_
  - [x] 5.3 Post the one system message, once per quiet period
    - _Requirements: 3.1, 3.2_
- [ ] 6. Try again
  - [x] 6.1 Add `cause` to `onEnd`, set `crash` in each backend when the process exits early, and add the memory-only `retry` field
    - _Requirements: 4.1, 4.2_
  - [x] 6.2 Add the `retryLast` channel (with its schema entry once `security-hygiene` Phase 2 is in) and the button in `app/src/renderer/panel/Chat.tsx`
    - _Requirements: 4.3, 4.4, 4.5_
  - [ ] 6.3 Test that nothing retries by itself, and that the button disappears with a newer message
    - _Requirements: 4.4, 4.5_
- [ ] 7. Checkpoint: typecheck and tests pass; kill a CLI process mid-turn and check the message and button

## Phase 4: Lease and approvals

- [ ] 8. Extract the lease
  - [x] 8.1 (built in `panel-architecture` D3) Add `app/src/main/lease.ts` with `DesktopLease` and `isOwnEscape`, and use it from `controller.ts`
    - _Requirements: 5.1_
  - [ ] 8.2 Tests: refuse others, release on abort and on end, refused Esc registration, own-Esc window
    - _Requirements: 5.2, 5.3, 5.6_
- [x] 9. Approvals tests with fake timers: expires at 60 seconds, `cancelAll`, late resolve
  - _Requirements: 5.4, 5.5_
- [ ] 10. Final checkpoint: CI green on a pull request, typecheck, `npm test`, `uv run pytest`
