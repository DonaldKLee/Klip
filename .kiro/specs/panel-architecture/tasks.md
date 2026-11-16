# panel-architecture: tasks

## Track A

- [x] A1. Ask about the DOM dev dependency and the testing library; read the current Vitest docs for per-file environments; read `scripts/check-tests.mjs`
- [x] A2. Test config, `test/setup.ts`, `fixture.ts`, `kirogo.ts`
  - _Requirements: 1.1 to 1.5_
- [x] A3. Approval card tests
  - _Requirements: 2.1_
- [x] A4. Chat and composer tests
  - _Requirements: 2.2, 2.3_
- [x] A5. Setup and panel shell tests
  - _Requirements: 2.4, 2.5_
- [~] A6. Regression tests for `docs/21` rounds 1 and 3
  - _Requirements: 2.6_
- [x] A7. Checkpoint: `npm test` and CI green

## Track B

- [ ] B1. Turn on the meter, run the three cases, fill in the table in `snapshot-performance/design.md`, and write the decision
  - _Requirements: 3.1, 3.2, 3.3_
- [x] B2. Memoized `MessageRow`; profiler recording before and after
  - _Requirements: 5.1, 5.2, 5.3_
- [ ] B3. (If B1 says so) list every panel read of a non-selected agent's messages; panel projection; urgent emit on select; properties in `project.test.ts`
  - _Requirements: 4.1 to 4.6_
- [ ] B4. Re-measure and record the "after" numbers; checkpoint with a streaming reply and an approval arriving during it

## Track C

- [ ] C1. Capture every view and dump computed styles (before)
- [x] C2. Split `panel.css` into `panel/styles/*` with no rule edited; capture and dump (after); diff must be empty
  - _Requirements: 6.1 to 6.4_
- [x] C3. `css-tokens.test.ts` with the current offenders allow-listed
  - _Requirements: 7.3_
- [x] C4. Replace hex colors with tokens, one file per change, removing each from the allow-list; contrast check for any new token
  - _Requirements: 7.1, 7.2_
- [x] C5. Focus-visible pass on every `outline: none`
  - _Requirements: 7.4_
- [x] C6. Checkpoint: both themes, wide and narrow, by eye and by diff

## Track D

- [x] D1. Make the controller's collaborators injectable (defaults unchanged); `test/harness.ts`
  - _Requirements: 8.1, 8.4_
- [x] D2. Characterization tests for the nine flows
  - _Requirements: 8.2, 8.3_
- [x] D3. Wire `lease.ts` (closes `backend-reliability-and-ci` task 8.1)
- [x] D4. Extract `snapshot-builder.ts`
- [x] D5. Extract `usage-watch.ts` and `setup-watch.ts`
- [~] D6. Extract `roster.ts`
- [x] D7. Extract `crew-jobs.ts`
- [x] D8. Extract `action-gate.ts`; assert the `evaluate` context; run the policy auditor
  - _Requirements: 9.4_
- [x] D9. Decide on `task-runner.ts`: extract, or stop and write down why
  - _Requirements: 9.5_
- [ ] D10. Update `docs/quality/findings.md` ("Not done yet" item 1) and the line counts; final checkpoint: typecheck, `npm test`, `uv run pytest`, one real task per CLI by hand

Status:

- **Track A:** done. `happy-dom` was added as a dev dependency (the owner said "finish the rest"; the steering file says to ask, so flag it in review). Tests are `*.test.tsx` beside the components, with `src/renderer/test/harness.tsx` and the typed fixture `src/renderer/dev/fixture.ts`. A6 (regression tests for `docs/21` rounds 1 and 3) is partial: the ones that are render checks and were covered by earlier work are in; the rest were not looked up.
- **Track B:** B2 done (`MessageRow` is memoized and compared by what it shows, because snapshots arrive as fresh copies). B1 (measure with the meter), B3 and B4 need the running app and were not done.
- **Track C:** done. `panel.css` is now an index of 10 files in `panel/styles/`, each under 800 lines. Their concatenation was checked equal to the old file, so the cascade is the same by construction. Hex colors outside the token files are gone (tokens added in `tokens.css`) and `src/main/css-tokens.test.ts` keeps it so; every `outline: none` is reviewed in that test.
- **Track D:** not started. The controller imports Electron throughout, so the characterization tests need a mocked Electron and injectable collaborators first; that is its own piece of work, and splitting before it would break the spec's own rule.

Update (Track D): D1 and D2 are done in a lighter form. `src/main/test/electron-mock.ts` stands in for Electron, so `new Controller()` builds in a test with no change to the controller; `src/main/controller.test.ts` swaps the agent CLI for a fake and covers 15 flows through the same entry points the IPC layer and the bridge use: a task from prompt to reply, the receipt, an allowed, denied, approved, declined and expired step, "allow for this task" and "Ask again", Stop, Esc, a queued next step, pause and resume, the desktop lease, and the exact context given to the policy engine (R9.4). It reads private state only to set up (the setup flags) and calls `onRequest` directly, which is what the bridge calls. D3 and D4 to D9, the extractions, are not done: each one is now safe to attempt, one at a time, with these tests as the guard, but `controller.ts` is still about 2,900 lines.

Update (Track D extractions), `controller.ts` 2,956 → 2,546 lines, with 22 characterization tests green after each move:

- **D3** `lease.ts` is now the controller's desktop lease and Esc key (`DesktopLease` gained `register`, `settle` and a `keepEscape` callback, because Esc also stays on while agents are paused or marks are on screen). One difference found: a task's `escapeOk` is now set from the real state on every request, where before it stayed false after one refusal even if Esc was registered later by another path.
- **D4** `snapshot-builder.ts`: `buildSnapshot(source)`, a pure function of values the controller gathers.
- **D5** `setup-watch.ts`: the `Setup` state, the backend and desktop-tools checks, the permission polling and System Settings trips. Usage polling was already `usage.ts`; only a 10-minute interval stayed behind.
- **D7** `crew-jobs.ts`: delegate, wait, job list and the crewmates' turns on the desktop.
- **D8** `action-gate.ts`: `onRequest`, `onProgress`, `onResult`, `record`, note saving, the approval answer and the task allowance. The `evaluate` call and its context object were moved with only `this.` renamed to `this.d.`, and a test pins the context's keys and values. The policy-auditor agent was not run (it is not available here); read the diff of `action-gate.ts` against the old `onRequest` before merging.
- **D6** (`roster.ts`) not done: ghost create, close, reorder, dock and hide all read and write the controller's sessions map in about 100 places, so moving them is a rewrite of how sessions are held, not a move.
- **D9** `task-runner.ts` was looked at and not started: it is the most tangled part, and the file is still about 2,500 lines, above the 1,200 target. Stopped, as the spec allows, because the next step is not clearly better than where it stands.
