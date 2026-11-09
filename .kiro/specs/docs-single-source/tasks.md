# Implementation Plan

Phase 1 is text only and can ship today. Phases 2 and 3 add the guard. Run `npm run -s typecheck` and `npm test` in `app/` at every checkpoint. Edits to `policy.ts` trigger the security-review hook in `.kiro/hooks/`.

## Phase 1: Fix the wrong statements

- [ ] 1. README
  - [ ] 1.1 List Kiro CLI, Claude Code and Codex under Requirements with their sign-in steps
    - _Requirements: 1.1_
  - [ ] 1.2 Rewrite the docking sentence, and add short sections for Tips, the quick bar, dictation, attachments and math
    - _Requirements: 1.2, 1.3_
  - [ ] 1.3 Run `npm test` and `uv run pytest`, and write the real counts in the Tests section
    - _Requirements: 1.3_
- [ ] 2. Design docs and steering
  - [ ] 2.1 Rewrite sections 3 and 5 of `docs/05-ghost-identity-and-roster.md`
    - _Requirements: 1.4_
  - [ ] 2.2 Correct the ladder and the pause-gate status in `docs/11-clippy-reborn.md`
    - _Requirements: 1.5_
  - [ ] 2.3 Change rule 7 in `.kiro/steering/security.md` and the HLD threat table and D9 to a per-session token
    - _Requirements: 1.6_
  - [ ] 2.4 Record the screenshot fallback status in the HLD
    - _Requirements: 1.7_
- [ ] 3. Website FAQ: replace "Two dismissals snooze a tip for a week" with the ladder, and the matching line in the "Then and now" table
  - _Requirements: 1.5_
- [ ] 4. Checkpoint: re-read the nine statements in `docs/13-existing-features-review.md` section 20 and tick each

## Phase 2: Fact module

- [ ] 5. Make the imports possible
  - [ ] 5.1 Move `APPROVAL_TTL_MS` to `app/src/shared/approval-ttl.ts` and import it in `approvals.ts`
    - _Requirements: 2.2_
  - [ ] 5.2 Add `BACKEND_IDS` in `app/src/shared/ipc.ts` and derive `BackendId` from it
    - _Requirements: 2.1, 2.2_
  - [ ] 5.3 Change `blockedApps` in `policy.ts` to `{ id, name }` entries with the id list derived, and run the existing policy tests unchanged
    - _Requirements: 2.4_
- [ ] 6. Add `app/src/shared/shortcuts.ts` and use it in `controller.ts` and the Shortcuts page
  - _Requirements: 4.1, 4.2_
- [ ] 7. Add `app/src/shared/facts.ts` and `facts.test.ts`, and `shortcuts.test.ts`
  - _Requirements: 2.1, 2.2, 2.3_
- [ ] 8. Checkpoint: typecheck and tests pass; the app registers the same shortcuts as before

## Phase 3: Guard

- [ ] 9. Drift test
  - [ ] 9.1 Rewrite the website sentences so each fact is one matchable phrase, and note the phrase in `design.md`
    - _Requirements: 3.1, 3.5_
  - [ ] 9.2 Add `app/src/shared/docs-facts.test.ts` with the limits, approval window, ghost cap, ladder, CLIs, blocked apps and shortcuts checks
    - _Requirements: 3.1, 3.2, 3.3, 4.3_
  - [ ] 9.3 Add the document-links check
    - _Requirements: 3.5_
  - [ ] 9.4 Change `maxActionsPerTask` locally, confirm the failure names the file and phrase, then revert
    - _Requirements: 3.5_
- [ ] 10. Release checklist
  - [ ] 10.1 Add `docs/release-checklist.md`
    - _Requirements: 5.1_
  - [ ] 10.2 Make the release workflow (from `first-run-and-release`) run the drift test first
    - _Requirements: 5.2_
- [ ] 11. Final checkpoint: typecheck, `npm test`, and mark section 20 of `docs/13-existing-features-review.md` as done
