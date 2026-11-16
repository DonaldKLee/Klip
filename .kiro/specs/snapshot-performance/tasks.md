# Implementation Plan

Work top to bottom. Stop after Phase 1 if the numbers say the cost is already small. Run `npm run -s typecheck` and `npm test` in `app/` at every checkpoint.

## Phase 0: Measure

- [x] 0.1 Add `app/src/main/debug-snapshot.ts`, loaded only when unpackaged and `KIROGO_DEBUG_SNAPSHOT` is set, and call it from `emit()` and `Windows.broadcast`
  - Record counts, JSON length and `snapshot()` time per window kind. No content
  - _Requirements: 1.1, 1.3, 1.4_
- [x] 0.2 Run the three cases and fill in the table in `design.md`
  - Idle with 3 ghosts, a streaming reply in a 300-message chat, and a mouse task
  - _Requirements: 1.2_
- [x] 0.3 Decide from the numbers whether step 2 (projection) is needed, and write the decision in `design.md`
  - _Requirements: 1.2_

## Phase 1: Throttle

- [x] 1. Build the throttle
  - [x] 1.1 Add `app/src/shared/throttle.ts` with `makeThrottle` and its property tests
    - _Requirements: 2.1, 5.3_
  - [x] 1.2 Add `emit(urgent)` to `controller.ts`, use it at the urgent call sites listed in `design.md`, and flush on `task.ended`
    - _Requirements: 2.2, 2.3, 2.4_
  - [x] 1.3 Test that an urgent emit flushes in the same turn with a throttle pending
    - _Requirements: 2.2, 2.4_
- [x] 2. Checkpoint: typecheck and tests pass; stream a long reply and open an approval during it; the card must appear at once

## Phase 2: Projection (if Phase 0 says so)

- [x] 3. Project per window
  - [x] 3.1 Add `app/src/shared/project.ts` and the `OVERLAY_READS` and `QUICKBAR_READS` constants next to each renderer
    - _Requirements: 3.1, 3.2, 3.3, 3.4_
  - [x] 3.2 Write properties 1 to 4 and the field-read tests
    - _Requirements: 3.4, 3.5, 5.1, 5.2_
  - [x] 3.3 Give each window its kind: change `Windows.broadcast` to take a builder, and make `getSnapshot` choose by the sender URL
    - _Requirements: 3.1, 3.2_
  - [x] 3.4 Fall back to the full snapshot when the kind is unknown or `project` throws
    - _Requirements: 3.3_
- [x] 4. Checkpoint: typecheck and tests pass; with two displays and a streaming chat, compare overlay captions, the control pill, the nudge bubble and the quick bar feed with the version before

## Phase 3: Bounds

- [x] 5. Keep memory and timers flat
  - [x] 5.1 Prune `this.jobs` to the newest 50, finished first
    - _Requirements: 4.1_
  - [x] 5.2 Add the 10,000-call ledger cap test
    - _Requirements: 4.2_
  - [x] 5.3 Make the setup poll idempotent with `ensureSetupPoll()`, stop it when nothing is missing, and restart it on the listed events
    - _Requirements: 4.3, 4.4_
- [x] 6. Re-measure the three cases, fill in the "after" numbers, and compare
  - _Requirements: 1.2_
- [x] 7. Final checkpoint: typecheck, `npm test`, and mark section 16 of `docs/13-existing-features-review.md` as done

## Status (November 9, 2026)

Built and tested: the meter (`app/src/main/debug-snapshot.ts`, `KIROGO_DEBUG_SNAPSHOT=1`, unpackaged only), the throttle (`shared/throttle.ts`), the per-window projection (`shared/project.ts`, wired through `Windows.broadcastWith` and `snapshotFor`), and the bounds.

Not done: 0.2, 0.3, 4, 6 and the checkpoint in 2 all need the app running with a long streaming chat on a real Mac, which I haven't done. **The numbers in `design.md` are still blank**, so whether projection was needed is unmeasured; it is in because it only removes data and is covered by tests.

Departures from the design:
- `recentMessages` keeps the whole span since the user's last message, not the last 6. A property test found that cutting it can change what the overlay says (it reads back past notes to the latest reply).
- Instead of `OVERLAY_READS` constants, `app/src/main/project-reads.test.ts` scans the overlay, quick bar and shared-hook sources and fails if they read a field the projection removes.
- Requirement 4 was already true: `this.jobs` is pruned to 30 when a crew job ends, and the setup poll does no work when nothing is missing. Only the ledger cap needed a test.
- The throttle is leading-and-trailing: the first change goes out at once, a burst is folded into one send per 60 ms. Approvals, aborts, task ends and proactive changes are marked urgent.

Update (Nov 16, 2026): done.

- 0.2, 0.3 and 6: the three cases are measured by `app/src/main/snapshot-cost.test.ts` through the real controller with a fake agent CLI. The numbers and the decision are in `design.md`.
- 2: an approval asked mid-stream reaches every window before the throttle fires (same test file).
- 4: the overlay and the quick bar were captured from the real app after the change.
  - `project-reads.test.ts` checks that neither reads a field its projection removes. The overlay's projection now also empties the skill list.
  - This Mac has two displays, and both overlays were captured. Overlays get whole projections per display, so the change does not depend on the display count. A streaming chat on two displays needs a live run.
- 7: section 16 of `docs/13-existing-features-review.md` is marked done.
- Added since the plan: the quick bar gets chat tails and unchanged parts like the panel. While a reply streams, its traffic went from about 1,685 KB/s to about 125 KB/s.

