# first-run-path: tasks

- [x] 0. Read `.kiro/specs/first-run-and-release/design.md`; mark its tasks 6.1 and 6.2 as moved here; confirm where ghost-hands is prepared in main
- [x] 1. Pure logic
  - [x] 1.1 `shared/setup-view.ts`: `setupView`, `causeOf`, `recommended`, with tests and fixtures
    - _Requirements: 1.1, 1.2, 1.5, 2.1, 3.4_
  - [x] 1.2 `DISCLOSURE` and `disclosureTo` in `shared/privacy.ts`; use them in Settings → Privacy
    - _Requirements: 4.1, 4.2, 4.3_
- [x] 2. Main
  - [x] 2.1 `ghostHandsProgress` and `ghostHandsCause` on `Setup`; parse the build output; throttle
    - _Requirements: 3.1, 3.2_
  - [x] 2.2 Plain failure messages by cause; `getSetupLog()` with redaction and its IPC schema
    - _Requirements: 3.4, 3.5_
- [x] 3. Setup screen
  - [x] 3.1 Rebuild `SetupSteps.tsx` on `setupView`: one card, one open step, summaries, "Step n of 3"
    - _Requirements: 1.1 to 1.5_
  - [x] 3.2 Step 1: recommended box, "Use another", problem state, "Change" radio group, self re-check
    - _Requirements: 2.1 to 2.7_
  - [x] 3.3 Step 2: progress bar, the 20-second line, failure with details
    - _Requirements: 3.1 to 3.6_
  - [x] 3.4 Step 3: grouped disclosure
    - _Requirements: 4.1 to 4.5_
  - [x] 3.5 Announcements, focus rule, reduced motion
    - _Requirements: 6.1 to 6.5_
  - [x] 3.6 Checkpoint: typecheck and tests pass; step through each state with the dev capture helpers
- [x] 4. Finale
  - [x] 4.1 The finale panel; the out-of-limit variant; lifted "seen" state in `Panel`
    - _Requirements: 5.1 to 5.6_
- [x] 5. Docs: README "Try it in 3 steps" still matches; `docs/features.md`; the site's install text if it describes setup
- [~] 6. Final checkpoint: typecheck, `npm test`, `uv run pytest`, and one timed run from a clean account to a finished practice task

Status (Nov 16, 2026): done, except the timed run.

- 3.6: the dev app runs here with `--noSandbox`. The disclosure step and the finished setup were captured from the real app in dark and light, at 860 and 600 px. The states a set-up Mac cannot reach (no AI app, sign-in, tools building, tools failed, the finale) were stepped through in the preview.
- 6: typecheck, `npm test` and `uv run pytest` (379 passed) are green. Needs the owner: one timed run on a clean macOS account, from no CLI to a finished practice task.

Differences from `design.md`:

- `setupView(snap, out)` takes whether the agent is out of limit instead of `now`, because `isOut` lives in the renderer.
- The finale shows only in the run that went through setup (`sawSetup` and `finaleSeen` in `Panel`), so an existing install goes straight to the chat and its practice card.
- A step body appears with a short fade; it is removed without one when it closes.
- The recorded `uv sync` output is `app/src/main/__fixtures__/uv-sync-first-run.txt`. Its package lines give the count: "Downloading" raises the total, "Downloaded" the done count.
- `recheckSetup` is now one at a time; a second call joins the first. The setup screen calls it every 3 seconds while step 1 is open.
