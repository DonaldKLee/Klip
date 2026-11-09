# Implementation Plan

Work top to bottom. Each phase ships on its own. Run `npm run -s typecheck` and `npm test` in `app/`, and `uv run --quiet pytest -q` in `ghost-hands/`, at every checkpoint. Edits to `policy.ts` trigger the security-review hook in `.kiro/hooks/`.

## Phase 0: Confirm

- [x] 0.1 Confirm the bundle ids in `design.md` section 3 with `mdls` on a Mac that has the apps, and mark each as checked
  - Drop any id that cannot be confirmed instead of guessing
  - _Requirements: 3.1, 3.2_
- [ ] 0.2 Record a baseline: run the hero task 5 times and write approvals per run in `design.md`
  - _Requirements: 7.1_

## Phase 1: Esc and Run free

- [x] 1. Make the kill switch honest
  - [x] 1.1 Add `escapeOk` to `Task` in `app/src/main/session.ts`, and `effectiveModeForTask` to `app/src/shared/policy.ts`
    - _Requirements: 1.1, 1.2_
  - [x] 1.2 In `takeDesktop`, keep the result of `globalShortcut.register('Escape', …)`, set `task.escapeOk`, and post the one-time system message
    - _Requirements: 1.1, 1.3_
  - [x] 1.3 Pass the effective mode in `onRequest`, and retry registration on the next lease
    - _Requirements: 1.2, 1.4_
  - [x] 1.4 Write property 1, and a test that the message is posted once per task
    - _Requirements: 1.2, 1.3_
- [x] 2. Stop Run free from approving cards
  - [x] 2.1 Delete the auto-resolve loop in `setApprovalMode`, and add the sentence to the Full access text in `app/src/renderer/panel/Settings.tsx`
    - _Requirements: 5.1, 5.3_
  - [ ] 2.2 Test that a waiting card survives the switch and still expires into a decline after 60 seconds
    - _Requirements: 5.1, 5.2_
- [x] 3. Checkpoint: typecheck and tests pass

## Phase 2: Policy gaps

- [x] 4. Unknown targets ask
  - [x] 4.1 Add the `unknown_target` rule to `evaluateRisk` for clicks and both ends of a drag, after the deny rules
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5_
  - [x] 4.2 Write properties 2 and 3
    - _Requirements: 2.1, 2.3_
  - [ ] 4.3 Run the hero task 5 more times, record approvals per run, and apply the narrowing rule in Requirement 7 if it costs more than 2
    - _Requirements: 7.1, 7.2, 7.3_
- [x] 5. Add the blocked apps confirmed in 0.1 to `DEFAULT_POLICY.blockedApps`, and add the duplicate and format test
  - _Requirements: 3.1, 3.2_
- [x] 6. Send limit
  - [x] 6.1 Add `maxSendsPerTask`, `sendsThisTask`, `SEND_WORDS` and `isSendLike` to `policy.ts`, with the `limit_sends` rule next to the other limits
    - _Requirements: 4.2, 4.3, 4.5_
  - [x] 6.2 Count approved send-like results in `controller.ts`, and reset per task
    - _Requirements: 4.1, 4.4_
  - [x] 6.3 Write property 4
    - _Requirements: 4.2, 4.3_
- [x] 7. Checkpoint: typecheck and tests pass

## Phase 3: Measure takeover

- [x] 8. Abort timing
  - [x] 8.1 Record `abortedAt` and the ring buffer in `controller.ts`, and show it under a developer toggle in Settings → Safety
    - _Requirements: 6.1, 6.2_
  - [x] 8.2 Add the "no input after abort, and `mouse_up` always posted" test in `ghost-hands/tests/test_actuator.py`
    - _Requirements: 6.3_
  - [ ] 8.3 Spot-check on a real Mac: Esc, mouse and Stop during a glide, 10 times each, and write the times in `design.md`
    - _Requirements: 6.1_

## Phase 4: Record

- [x] 9. Update `docs/02-high-level-design.md` with the decisions (Esc failure mode, unknown target, send limit), and `docs/13-existing-features-review.md` section 6 and 7 to mark these as fixed
  - _Requirements: 1.2, 2.1, 4.2_
- [x] 10. Final checkpoint: typecheck, `npm test`, `uv run pytest`, and a hero-task run

## Status (November 9, 2026)

Built and tested: 0.1 (ids confirmed where the app is installed), 1 (Esc), 2.1 (Run free no longer approves cards), 4.1 and 4.2 (unknown targets, with the `noAxApps` exception), 5 (block list), 6 (send limit), 8.1 (takeover timing and Settings → Safety row), 8.2 (already covered by `test_user_grabbing_the_mouse_mid_drag_aborts_and_releases_the_button`, `test_stop_during_the_hold_releases_the_button` and `test_after_abort_every_tool_refuses`), 9 (HLD D37).

Not done, and why:
- 2.2 needs a controller-level test; it waits for the lease and approvals extraction in `backend-reliability-and-ci` (Phase 4).
- 0.2, 4.3 and 8.3 are manual runs on a real Mac (hero task approvals before and after, and takeover times).
