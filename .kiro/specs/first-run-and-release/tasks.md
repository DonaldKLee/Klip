# Implementation Plan

Tracks A, B and C ship separately. Track A needs nothing new; start there. Run `npm run -s typecheck` and `npm test` in `app/`, and `uv run --quiet pytest -q` in `ghost-hands/`, at every checkpoint. Do not add a runtime dependency without asking (`tech.md`).

## Phase 0: Spikes

- [ ] 0.1 S1: build the app with `uv` bundled (option 1), delete `uv` from `PATH`, and time first run on a clean account
  - Record the time, the size, and any failure. Try `uv sync --relocatable` for option 2 and note whether it works
  - Decide the option and write it in `design.md`
  - _Requirements: 3.1, 3.2, 3.4, 6.2_
- [ ] 0.2 S2: confirm that macOS reads `NSScreenCaptureUsageDescription` for the Screen Recording prompt, and whether Screen Recording needs a restart after granting
  - _Requirements: 2.3, 5.2_
- [ ] 0.3 S3 (needs a Developer ID): notarize a build with the minimal entitlements and read the Apple log
  - _Requirements: 4.1_

## Phase 1: Track A, guided first run

- [x] 1. Practice kit
  - [x] 1.1 Add `app/src/main/practice.ts` with `createPracticeKit`, the hand-written PDF and `expense.html`
    - _Requirements: 1.3_
  - [x] 1.2 Add `practice.test.ts` and the amounts-agree property
    - _Requirements: 1.3_
  - [x] 1.3 Remove `practice/` at start-up (shipped as `sweepPracticeKits` in `practice.ts`, called from `index.ts`)
    - _Requirements: 1.5_
- [x] 2. The offer and the run
  - [x] 2.1 Add `practice` to `Setup` and the `settings` table, with a validator
    - _Requirements: 1.7_
  - [x] 2.2 Show the offer card in `app/src/renderer/panel/SetupSteps.tsx` or the empty chat when the checklist first completes
    - _Requirements: 1.1, 1.7_
  - [x] 2.3 Add `startPractice` in `controller.ts`: create or select an Errands ghost, create the kit, open the form, send the prompt
    - _Requirements: 1.2, 1.4, 1.6_
  - [x] 2.4 On task end, mark `done`, dispose the kit, and let `afterTask` count it
    - _Requirements: 1.5, 1.8_
  - [x] 2.5 Add **Run the practice task again** in Settings → Agent
    - _Requirements: 1.7_
- [ ] 3. Permissions in one trip
  - [x] 3.1 Call `enableRemoteControl` from `startPractice`, add the one-line explanation, and extend `watchPermissionsUntil` to 5 minutes
    - _Requirements: 2.1, 2.2, 2.4_
  - [ ] 3.2 Keep the task text in memory across a required restart, and say so
    - _Requirements: 2.3_
- [ ] 4. Checkpoint: typecheck and tests pass; run the practice task end to end on a clean account

## Phase 2: Track B, self-contained app

- [ ] 5. Bundled `uv`
  - [x] 5.1 Add a build step that downloads the pinned `uv` for arm64, checks the checksum in `app/build/uv.json`, and adds it to `extraResources`
    - _Requirements: 3.1, 3.5_
  - [ ] 5.2 Change `locateUv` to the order bundled, PATH, problem, and test it with fakes
    - _Requirements: 3.1_
- [ ] 6. Environment build
  - [x] 6.1 (moved to `first-run-path` 2.1, built) Run `uv sync` with `UV_PROJECT_ENVIRONMENT=<userData>/ghost-hands-env` before the probe, and stream progress into `Setup.ghostHandsProgress`
    - _Requirements: 3.2, 3.4_
  - [x] 6.2 (moved to `first-run-path` 2.2, built) Map failures to `network`, `disk`, `blocked` and `other` with plain messages, **Try again**, and the log path; add a recorded-output test
    - _Requirements: 3.3_
  - [ ] 6.3 Show the pinned `uv` and Python versions in About
    - _Requirements: 3.5_
- [ ] 7. Package clean-up
  - [x] 7.1 Exclude `tests` from `extraResources` and add `NSScreenCaptureUsageDescription`
    - _Requirements: 5.1, 5.2_
  - [ ] 7.2 Check the built bundle for `tests/`, `.venv` and the capture strings
    - _Requirements: 5.1_
- [x] 8. README: add the Install section
  - _Requirements: 5.3, 4.3_
- [ ] 9. Checkpoint: build the DMG, remove `uv` from `PATH`, and run first launch to a finished practice task

## Phase 3: Track C, signed release (needs a Developer ID)

- [ ] 10. Signing
  - [ ] 10.1 Add `build/entitlements.mac.plist`, `hardenedRuntime`, and `notarize`, with the identity from the environment
    - _Requirements: 4.1_
  - [ ] 10.2 Add `.github/workflows/release.yml` that signs, notarizes and uploads on a tag, and skips cleanly without secrets
    - _Requirements: 4.1, 4.2_
  - [ ] 10.3 Keep an unsigned config path for forks, and update the README and website text to match what shipped
    - _Requirements: 4.3_
  - [ ] 10.4 After the signed arm64 build works, add the universal build
    - _Requirements: 4.4_

## Phase 4: Measure

- [ ] 11. Time first run on 5 clean accounts and fill in the table in `design.md`
  - _Requirements: 6.1, 6.2, 6.3_
- [ ] 12. Final checkpoint: typecheck, `npm test`, `uv run pytest`, and mark section 13 of `docs/13-existing-features-review.md` as done

## Status

Boxes checked against the repository by the `spec-auditor` custom agent (`.kiro/agents/spec-auditor.json`).

Built: practice kit (PDF/HTML builders), offer card in the empty chat, `startPractice` flow, permissions auto-continue (5 min watch), bundled uv lookup plus `fetch-uv.mjs`, package clean-up, README Install section.

Partly done: 2 (offer and run) and 3 (permissions) need a real-Mac run. The practice offer sits in the empty chat. The bundled uv is arm64 only.

Not done: spikes 0.x, 6 (uv sync progress UI and error categories; the probe still has a 180 s timeout), keep-text across restart, 10 signing (needs an Apple account), 11 timing, checkpoints 4, 9 and 12.
