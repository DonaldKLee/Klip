# Klip: product and technical audit, and the V1 improvement plan

| Field | Value |
|---|---|
| Status | Proposal. Nothing in this folder is built |
| Date | November 15, 2026 |
| Scope | `app/` (Electron panel, overlay, quick bar, main process) and how it talks to `ghost-hands/` |
| Read with | `01` to `05` in this folder. Each is a spec with requirements, design and tasks |
| Repo docs this builds on | `docs/13-existing-features-review.md`, `docs/21-panel-review-polish.md`, `docs/08-backlog.md`, `docs/quality/findings.md`, `.kiro/steering/*` |

## 1. How to use this folder

Each numbered file is one feature spec, written so it can be split into the three files Kiro uses (`requirements.md`, `design.md`, `tasks.md`). Section headings inside each file match those three names.

| File | Spec name to use in `.kiro/specs/` | Size | Depends on |
|---|---|---|---|
| `01-task-receipt-and-history.md` | `task-receipt-and-history` | M | none |
| `02-chat-and-composer-fixes.md` | `chat-composer-fixes` | S to M | none |
| `03-approval-card-v2.md` | `approval-card-v2` | M | one HLD decision (see its section 2) |
| `04-first-run-path.md` | `first-run-path` | M | open tasks in `.kiro/specs/first-run-and-release` |
| `05-architecture-and-quality.md` | `panel-architecture` | L | do after 01 to 03, so tests cover the new UI |
| `06-ui-polish.md` | `ui-production-polish` | L | its group 1 (the surface, type and control system) is the base for the UI in 01 to 04; screenshots in `screens/` |

Spec 06 is the only one based on the running app: it was run from source and captured in dark appearance at the wide width. One robustness finding came out of that run: with a long data folder path, the bridge's Unix socket path exceeds the macOS limit and start-up fails with an unhandled `listen EINVAL` (`bridge-server.ts`, `BridgeServer.listen`). The default path is short enough, but a long macOS user name could reach the limit. Worth a guard that falls back to a short path under the temp folder, and a plain message instead of an unhandled rejection.

Rules that apply to every spec here (copied from how the existing specs are written):

- Read `.kiro/steering/` first and follow it. Ask before adding a runtime dependency.
- Do not weaken a rule in `.kiro/steering/security.md`. A change that touches one needs a decision recorded in `docs/02-high-level-design.md` first. The next free decision number is D80.
- Pure logic goes in `app/src/shared` with unit and property tests. Components stay thin.
- Every message that crosses a process boundary is validated. A new IPC channel gets a schema in `app/src/shared/ipc-schema.ts` and a row in `app/src/main/ipc-schema.test.ts`.
- `app/src/main/docs-facts.test.ts` compares numbers in the README, docs and site with the code. Keep it passing.
- User-visible words for saved tasks come from `app/src/shared/ui-names.ts`. `app/src/main/ui-words.test.ts` checks them.
- After each task group: `cd app && npm run typecheck && npm test`, and `cd ghost-hands && uv run pytest` when Python changed.
- Check the result in the real UI with `npm run dev`. A packaged Klip may hold the single-instance lock, so quit it first.

**Do not touch, unless a spec here says so:** `app/src/shared/policy.ts`, `app/src/shared/protocol.ts`, `app/src/main/bridge-server.ts`, `app/src/main/approvals.ts`, `ghost-hands/src/ghost_hands/actions.py`, `ghost-hands/src/ghost_hands/bridge.py`, `ghost-hands/src/ghost_hands/macos/**`. These are the safety core. Only spec 03 changes any of them, and only after its HLD decision.

## 2. What was looked at, and what was not

Read in full: `Panel.tsx`, `Chat.tsx`, `Overlay.tsx`, `SetupSteps.tsx`, `approvals.ts`, `useSnapshot.ts`, `project.ts`, `tokens.css`, the first 330 lines of `policy.ts`, the steering files, the README, `PRODUCT.md`, `docs/features.md`, docs 08, 13 and 21, `docs/quality/findings.md`, one full existing spec (`panel-polish`), and every `tasks.md` for open items.

Read in part (by search): `controller.ts`, `store.ts`, `windows.ts`, `Settings.tsx`, `ChatBar.tsx`, `QuickBar.tsx`, `ipc.ts`, `ghost-hands/server.py`, the CSS files, the CI workflow.

**Not verified:**

- Nothing was run. No finding here is measured on a real Mac, and no screenshot was taken.
- `QuickBar.tsx`, `Settings.tsx`, `Profile.tsx`, `Proactive.tsx`, `Routines.tsx`, `Actions.tsx` and the editors were not read line by line. Findings about them are marked "check first".
- Snapshot size and send rate were not measured. The `snapshot-performance` spec already has that task open.
- Dark mode, the panel below 680 px, and the working, approval and incognito screens were not seen (the same gap `docs/21` section 1 lists).
- Whether a chat can be renamed was not checked. Search and export were searched for and not found.

## 3. Findings

Each finding has an id used by the specs. "Seen in" is the file and the lines the claim rests on.

### 3.1 UX and visual friction

| Id | Finding | Seen in | Effect on the user |
|---|---|---|---|
| U1 | The plan checklist and the step list render only while `showWorking` is true, which is `running && !(last reply is streaming)`. They disappear the moment the reply starts streaming and are gone for good when the task ends | `Chat.tsx` 208, 353 to 369 | After a task, the chat holds the agent's words but not what it did. The user can't answer "what did it click?" |
| U2 | There is no History or Activity view. The audit log is stored (`actions` table, newest 300 kept) and held in the controller, but the renderer never shows it. It only feeds the live step list | `store.ts` 207, 218; `controller.ts` 165, 905; no renderer file reads activity | The README and setup text promise an "activity log". Nothing shows it. A denied or declined step leaves no trace the user can read later |
| U3 | Any failure in `send()` shows "Couldn't read one of the files. Remove it and try again.", including a rejected `sendPrompt` with no files attached | `Chat.tsx` 130 to 148 | A wrong error message. The user removes files that were never there |
| U4 | Drafts live in a module-level `Map`. A reload, a crash or quitting Klip loses them | `Chat.tsx` 47 to 55 | A long half-typed task is lost |
| U5 | A reply has Copy and Read aloud. The user's own message has nothing: no copy, no edit and resend | `Chat.tsx` 309 to 322, 341 to 346 | Fixing a typo in a task means retyping it |
| U6 | The whole chat list is `aria-live="polite" aria-relevant="additions"`. Streaming replies, step rows and the working line are all inside it | `Chat.tsx` 238 | A screen reader is told about every added node during a stream. It should announce the finished reply once |
| U7 | When the composer has text, the approval card does not take focus (by design), and ⌘Return works only while focus is on the card. There is no key that moves focus to the card | `Chat.tsx` 619 to 650 | A keyboard user mid-sentence has 60 seconds and must find the card with Tab |
| U8 | Each agent has its own approval queue, and the panel shows a card only for the selected agent. Another agent's question shows in the panel as a small dot on its tab (`ghosttab__flag--ask`) and as a bubble on the desktop | `Panel.tsx` 641, 660; `Chat.tsx` 377; `controller.ts` 2732 (`s.approvals`) | While reading one agent's chat, the user can miss that another agent is waiting, and its 60 seconds run out |
| U9 | The practice card still shows when the agent is out of its limit, so the practice run would fail | `Chat.tsx` 218 (no `out` check); listed as open in `docs/21` section 6 | A new user's first click fails |
| U10 | Setup is a three-step checklist. Step 2, "Desktop tools", shows a check or a problem line and nothing while the Python environment builds | `SetupSteps.tsx` 94 to 96; `first-run-and-release` tasks 6.1 to 6.3 are open | On a slow network the first launch looks stuck |
| U11 | The disclosure in setup step 3 says the agent CLI "sends screenshots". Since text-first (D70), an image is sent only after the user says yes, once per task | `SetupSteps.tsx` 100 to 102; `docs/features.md` "Text first" | The first thing a new user reads overstates what leaves the Mac |
| U12 | Chats can't be searched or exported | `ChatBar.tsx` has only open, new and delete; no IPC for search or export in `preload/index.ts` | Old answers are hard to find. Listed in `docs/13` section 11 and still open |
| U13 | Closing an agent uses a button that turns into confirm text for 3 seconds, then silently resets | `Panel.tsx` 573 to 577, 673 to 677 | Fine for pointer users. A screen reader user gets a label change with no announcement |

### 3.2 Product value and edge cases

| Id | Finding | Seen in | Effect |
|---|---|---|---|
| P1 | A declined or expired approval posts one line in the chat (`declinedNotice`) and an audit row. A step the policy denies posts nothing in the chat except the first look-only denial; it is only in the audit log, which has no UI (U2) | `controller.ts` 2719 to 2727, 2740 to 2745 | When the policy blocks a step (a blocked app, a limit), the user learns of it only if the agent chooses to say so |
| P2 | No "allow this kind of step for the rest of this task". Every Send in Mail asks, every time | `policy.ts` `evaluate`; `docs/13` section 6, last row | Approval fatigue in long tasks. Fatigue leads people to Full access, which is worse |
| P3 | The steering file's tenet 2 says the user takes control back with "Esc, mouse movement, Stop button, Quit". The README, `PRODUCT.md` and the overlay hint say moving the mouse does not stop the agent (D49) | `.kiro/steering/product.md` tenet 2 vs `PRODUCT.md` "Capabilities and Constraints" | Kiro reads steering first. A stale tenet will produce wrong specs and wrong copy |
| P4 | `doodle-mode/tasks.md` shows groups 2 to 6 unchecked, while doodle mode is merged (commit d0a01f3) and has code and tests (`shared/doodle.ts`, `Doodles.tsx`) | `.kiro/specs/doodle-mode/tasks.md`; `git log` | Task files no longer say what is done. Kiro will try to rebuild finished work |
| P5 | Three modified files and two untracked scripts sit in the working tree on `main` (`dev-capture.ts`, `Overlay.tsx`, `overlay.css`, `ghost-hands/scripts/live_doodle_*.py`) | `git status` | Small, but new spec work will mix with it. Commit or stash before starting |
| P6 | The comment at the top of `Overlay.tsx` says "Only the main ghost is out by default". The features doc says every visible agent has a dock slot | `Overlay.tsx` 3 to 4 | Comment drift only |

### 3.3 Architecture

| Id | Finding | Seen in | Effect on iteration speed |
|---|---|---|---|
| A1 | `controller.ts` is 2,835 lines, one class, about 174 methods, and has no test file. It was 2,350 lines on November 12 | `wc -l`; `docs/quality/findings.md` "Not done yet" item 1 | Every feature lands here. It grew 20% in three days. A change to approvals can break crew jobs with no test to say so |
| A2 | The panel gets the full snapshot (every agent, up to 300 messages each) on every change. Sends are throttled to one per 60 ms, so up to about 16 full snapshots a second while a reply streams. `project()` trims only the overlay and quick bar | `controller.ts` 984 to 1017; `project.ts` 30 to 31 | Likely jank on a long chat. Not measured (section 2) |
| A3 | `panel.css` is one 6,003-line file with about 400 literal `px` values and 11 hex colors that bypass `tokens.css`. `overlay.css` has 16 hex colors. `panel.css` has 7 `outline: none` | counts by search | Hard to find a rule, easy to add a duplicate. Token drift breaks the dark and light contrast promise in `tokens.css` |
| A4 | The renderer has 3 test files, all pure helpers. No component is rendered in a test | `git ls-files src/renderer` | The four bugs in `docs/21` round 3 were all found by eye. They would come back unnoticed |
| A5 | In code, an "action" is a click, a saved Routine file, and the audit row. A "routine" is what the UI calls Scheduled. `ui-names.ts` documents the mapping | `ui-names.ts` header | New contributors and Kiro both misread it. Renaming is risky, so this is a V2 item (section 7) |
| A6 | `ChatReady` maps every message on every snapshot. `Markdown` is memoized by text, the message row is not | `Chat.tsx` 290 to 351; `Markdown.tsx` 167 | Together with A2, a long chat re-renders about 300 rows up to 16 times a second |
| A7 | Open spec tasks: `backend-reliability-and-ci` 16, `first-run-and-release` 22, `proactive-mode` 34, `crew-app` 28, `crew-link` 23 | `tasks.md` counts | A lot of started work. New specs should close or cancel old ones, not stack on top |

## 4. Prioritized improvements

Impact: how much it changes whether a user finishes a task and trusts the result. Effort: S under a day, M a few days, L a week or more.

| Rank | Improvement | Fixes | Impact | Effort | Spec |
|---|---|---|---|---|---|
| 1 | Keep the plan and steps in the chat after the task ends, as a task receipt | U1, P1 | High | S | 01 |
| 2 | Correct the send error, keep drafts across restarts, hide the practice card when out of limit | U3, U4, U9 | High | S | 02 |
| 3 | Fix the stale tenet, the setup disclosure and the doodle task file | P3, U11, P4, P6 | High (it steers everything Kiro writes next) | S | 02, section 6 |
| 4 | History view over the audit log | U2 | High | M | 01 |
| 5 | Approval card: a key to reach it, and a banner when another agent is waiting | U7, U8 | High | S to M | 03 |
| 6 | "Allow for the rest of this task" | P2 | High | M, needs an HLD decision | 03 |
| 7 | Setup shows progress for desktop tools and leads to the practice task | U10 | Medium | M | 04 |
| 8 | Edit and resend, copy on the user's message | U5 | Medium | S | 02 |
| 9 | One live region for the chat | U6, U13 | Medium (high for screen reader users) | S | 02 |
| 10 | Component tests for the chat, approval card and setup | A4 | Medium | M | 05 |
| 11 | Send the panel patches, memoize message rows | A2, A6 | Medium, after measuring | M | 05 |
| 12 | Split `panel.css` by view, remove literals that have a token | A3 | Low for users, medium for speed | M | 05 |
| 13 | Split `controller.ts` behind characterization tests | A1 | Low for users, high for speed | L | 05 |
| 14 | Chat search and export | U12 | Medium | M | V2 |

**The top three to do first** are ranks 1, 2 and 3. Each is under a day, none touches the safety core, and none needs a decision.

## 5. Thirty-day pre-mortem

It is December 15 and this plan went badly. The most likely reasons:

1. **The receipt showed steps that did not happen.** A step list built from the agent's plan instead of from bridge events would break tenet 1 ("visible over magical"). Guard: the receipt's steps come only from `ActivityItem` rows, and a property test proves a row with status `denied` or `declined` never renders as done. The plan is shown as the agent's intent, labeled as such.
2. **"Allow for the rest of this task" became a way around the policy.** Guard: it can never apply to a `firm` ask, a deny, a blocked app, or the send limit. It is keyed on the rule id plus the app, held in memory for one task, and a property test proves it never turns a deny into an allow. It ships only after its HLD decision is written.
3. **Typed text leaked into History.** The audit log keeps the length of typed text only (security rule 8). Guard: History renders `summary` and never the action's raw fields, and a test fails if a `type` action's row contains more than its length.
4. **The CSS split changed how something looks.** Six thousand lines moved by hand will lose a rule. Guard: move files without editing rules first, compare screenshots of every view in both themes before and after, and only then replace literals.
5. **The controller split stalled halfway.** Half-extracted classes are worse than one big one. Guard: characterization tests first, one extraction per commit, and stop after any extraction if the next is not clearly better.
6. **Draft persistence stored something private.** Guard: drafts go to `localStorage` in the panel only, capped at 4,000 characters per chat and 20 chats, never for incognito runs, and cleared by "Delete everything".
7. **Old and new specs disagreed.** `first-run-and-release` has 22 open tasks and spec 04 here overlaps it. Guard: spec 04 names the exact tasks it takes over, and those are marked as moved in the old file.
8. **The work shipped with nobody having run it.** Every spec ends with a manual check list. The audit behind this plan ran nothing, so the first task of each spec is to confirm its findings in the running app.

## 6. Quick fixes that need no spec

Do these in one small change. They are text only.

| Where | Now | Change to |
|---|---|---|
| `.kiro/steering/product.md`, tenet 2 | "(Esc, mouse movement, Stop button, Quit)" | "(Esc, the Stop button, ⌥⌘., Quit). Moving the mouse does not stop an agent (D49)." |
| `.kiro/steering/product.md`, "Out of scope" | lists "costume store or currency" and "multiple monitors" | Keep "currency". Remove "multiple monitors" if the per-display overlay (`Overlay.tsx` 54 to 58) is meant to be supported; otherwise say what is and isn't |
| `app/src/renderer/panel/SetupSteps.tsx`, step 3 text | "your agent CLI sends screenshots and your messages to its model provider" | "your agent CLI sends your messages, and the text and controls of the app in front, to its model provider. A picture of your screen is sent only after you say yes." Check the wording against Settings → Privacy so both say the same thing |
| `app/src/renderer/overlay/Overlay.tsx`, header comment | "Only the main ghost is out by default" | "Every visible agent rests in its own slot in a bottom corner" |
| `.kiro/specs/doodle-mode/tasks.md` | groups 2 to 6 unchecked | Check each against the merged code and tick what is done |

## 7. Deferred to V2

- Chat search (SQLite FTS) and export of one chat as Markdown (U12).
- Renaming the code so "action" means one thing (A5). Needs a migration plan for the `actions/` folder and the IPC names.
- A keyboard path to the desktop ghosts ("focus the next agent" on a shortcut). The overlay buttons are `tabIndex={-1}` today.
- Approval previews with "Edit first" (`docs/08-backlog.md` item 2.5, second half).
- A one-time 5-minute extension of an approval ("Remind me"). It changes security rule 5 and needs its own decision.
- Per-agent memory (`docs/08-backlog.md` item 2.6).
- Signed, notarized, universal build (`first-run-and-release` tasks 10.1 to 10.4). Needs an Apple Developer ID.

## 8. Architectural decisions and assumptions

Assumptions made where the code or docs left a choice open. Each spec repeats the ones it relies on.

1. **History is a view in the panel, not a new window.** It joins Routines, Style and Settings in the sidebar. Reason: the panel already has the pattern, and `PRODUCT.md` says the panel is where the activity log is read.
2. **The receipt is stored, the live step list is not.** A finished task writes one small summary to the chat as a system message of a new kind, so it survives a restart and needs no schema change beyond one nullable column.
3. **"UI says agent, code says ghost"** stays as it is. New user-visible text says "agent". New code may say ghost or session to match its neighbors.
4. **No new runtime dependency.** Component tests need a DOM, which is a dev dependency (`happy-dom` or `jsdom`). Ask before adding it, as the steering file requires.
5. **The 60-second approval window does not change** in V1.
6. **The policy engine stays a pure function.** "Allow for the rest of this task" is a new field in `PolicyContext` set by Klip, not a change in how the engine reads the action.
7. **macOS only, panel minimum 360 × 520.** Layouts in these specs are given for the narrow panel (under 680 px) and the wide panel (680 px and up), the one breakpoint `panel.css` already uses.
