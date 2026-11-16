# panel-architecture: requirements

## Introduction

No user asked for this spec. It exists because four things slow every other change:

- **No component tests.** The renderer has 3 test files, all pure helpers. The four regressions listed in `docs/21` round 3 were found by eye.
- **The panel gets everything, all the time.** Every change sends the panel the full snapshot: every agent with up to 300 messages each, at up to one send per 60 ms while a reply streams. `Chat.tsx` then maps every message again.
- **One 6,003-line stylesheet.** `panel.css` holds every view, with about 400 literal `px` values and 11 hex colors outside `tokens.css`.
- **One 2,835-line class.** `controller.ts` has about 174 methods and no test file. It grew by 20% in three days.

Each track has a measure, so it is clear when to stop. Nothing here changes what the user sees, except that a long chat should scroll and stream more smoothly.

## Glossary

- **Snapshot**: `AppSnapshot`, built by `Controller.snapshot()` and sent to each window.
- **Projection**: `project(snap, kind)` in `shared/project.ts`, which trims the snapshot for a window kind.
- **Characterization test**: a test that pins down what code does today, written before moving it.

## Track A: component tests

### Requirement 1: The renderer can be tested

**User Story:** As a developer, I want to render a component in a test with a fixture snapshot, so that a UI regression fails a test instead of waiting to be noticed.

#### Acceptance Criteria

1. `npm test` SHALL run `*.test.tsx` files under `app/src/renderer` in a DOM environment, and SHALL keep running every existing test in the Node environment.
2. A DOM library SHALL be added as a dev dependency only after asking, as the steering file requires. No runtime dependency is added.
3. A test helper SHALL provide a complete, valid `AppSnapshot` fixture and a fake `window.kirogo` whose every method is a recorded stub.
4. THE fixture SHALL be checked against the snapshot type at compile time, so a new required field breaks the build, not the tests at run time.
5. Tests SHALL NOT touch the network, the real clipboard, or timers that outlive the test.

### Requirement 2: The risky screens are covered

#### Acceptance Criteria

1. THE approval card SHALL have tests for: takes focus only when the composer is empty; ⌘Return approves only with focus on the card; both buttons disable after one answer; the countdown text shows.
2. THE chat SHALL have tests for: empty state per agent kind (template, custom role, blank); starters; the practice card on and off; the working line, plan and steps while running; the out-of-limit note; "Jump to latest" appears only when scrolled up.
3. THE composer SHALL have tests for: Return sends, Shift+Return does not; the send button's disabled states; the next-step placeholder while running; the drop note while running.
4. THE setup screen SHALL have a test per step state.
5. THE panel shell SHALL have tests for: ⌘1 to ⌘5, ⌘⇧N, ⌘/; Esc from each view; Back from a profile opened in Settings returns to Settings; an editor view has no header Back button.
6. EVERY bug fixed in `docs/21` rounds 1 and 3 that can be expressed as a render check SHALL get one.
7. THE CI check `scripts/check-tests.mjs` SHALL keep passing (read it first to see what it enforces about test files).

## Track B: snapshot cost

### Requirement 3: Measure first

**User Story:** As a developer, I want numbers before changing how snapshots are sent, so that the work is aimed at the real cost.

#### Acceptance Criteria

1. THE existing meter (`this.meter` in `controller.ts`) SHALL be used to record, for the panel: bytes per send, sends per second, and build time, in three cases: idle, one agent streaming a long reply in a 300-message chat, and five agents with one streaming.
2. THE numbers SHALL be written into `.kiro/specs/snapshot-performance/design.md` (its tasks 0.2 and 0.3 are open and are this same work). This spec does not duplicate that table.
3. IF the streaming case sends under 50 KB per second to the panel AND the panel holds 60 frames a second while scrolling during a stream, THEN Requirement 4 SHALL be skipped and only Requirement 5 done.

### Requirement 4: The panel gets only what changed in messages

**User Story:** As a user with a long chat, I want streaming to stay smooth, so that the panel does not stutter while a reply comes in.

#### Acceptance Criteria

1. WHILE a reply is streaming, THE panel SHALL NOT be sent the full message list of every agent on every update.
2. THE panel SHALL be sent full messages only for the selected agent's chat. Other agents SHALL carry only what their tab and banner need: the last message's role and whether it is streaming.
3. WHEN the user selects another agent, THE panel SHALL have that agent's messages within one snapshot send, with no blank frame longer than one frame.
4. THE approval card SHALL appear no later than it does today. An approval SHALL always be sent at once (`emit(true)`), never held behind the throttle.
5. THE overlay and quick bar projections SHALL be unchanged in what they keep.
6. A projection SHALL only remove data. It SHALL never change what is left. (The existing rule in `project.ts`.)

### Requirement 5: Message rows do not re-render when nothing in them changed

#### Acceptance Criteria

1. A message row SHALL re-render only when its own message, or a prop it reads, changed.
2. A streaming update to the last message SHALL re-render that row only.
3. WHEN the fix is in, a React profiler recording of a 300-message chat during a stream SHALL show one message row committing per update, not 300.

## Track C: stylesheets

### Requirement 6: One file per view

**User Story:** As a developer, I want to find a view's styles in a file named after it, so that I edit the right rule and do not add a duplicate.

#### Acceptance Criteria

1. `panel.css` SHALL be split into files under `app/src/renderer/panel/styles/`, one per view or shared part, each under 800 lines.
2. THE split SHALL be a move only: the computed style of every element in every view SHALL be the same before and after, in light and dark.
3. THE order of rules that depend on source order SHALL be preserved, by importing the files in an order recorded in one index file.
4. THE two `@media (min-width: 680px)` blocks that cover several views SHALL move with their rules, each into the file of the view it styles.

### Requirement 7: Tokens are the only source of color

#### Acceptance Criteria

1. NO hex color SHALL appear in `panel.css` parts, `overlay.css` or `quickbar.css`, except inside a comment. Each one found today (11 in `panel.css`, 16 in `overlay.css`) SHALL be replaced by an existing token, or by a new token in `tokens.css` defined for both themes.
2. A new token SHALL be added only when no existing token is within a just-noticeable difference of the literal, and SHALL be checked for WCAG AA contrast on the surfaces it is used on, as the header of `tokens.css` promises.
3. A test SHALL fail when a hex color is added outside `tokens.css` and `ghost.css` (the mascot's own palette).
4. EVERY `outline: none` (7 in `panel.css`, 1 in `quickbar.css`) SHALL have a visible `:focus-visible` replacement on the same selector, or be removed.
5. Spacing literals that equal a token (4, 8, 12, 16, 20, 24, 32, 48 px used as padding, margin or gap) SHOULD be replaced by the token when the file is touched. This is not a gate: sizes of drawn things (an icon, a 1 px line, a 36 px row) stay literal.

## Track D: the controller

### Requirement 8: Pin behavior before moving it

**User Story:** As a developer, I want tests that describe what the controller does today, so that splitting it can't change behavior without a test failing.

#### Acceptance Criteria

1. A `controller.test.ts` SHALL drive the controller through the same public methods the IPC layer calls, with a fake backend, a fake store (or an in-memory SQLite one), fake windows, and no real timers.
2. THE tests SHALL cover at least: a task from prompt to finished reply; an action request that is allowed, one that is denied, one that asks and is approved, declined, and left to expire; Stop mid-task; Esc mid-task; the desktop lease refusing a second agent; a queued next step starting after the first ends; pause and resume.
3. EVERY test SHALL assert on the snapshot and on what the fake bridge was told, not on private fields.
4. NO test SHALL move the mouse, read the screen, or spawn a CLI.

### Requirement 9: Split by responsibility

#### Acceptance Criteria

1. `controller.ts` SHALL be reduced to under 1,200 lines by moving code into modules with one responsibility each (design section D lists them).
2. EACH extraction SHALL be one change that moves code and nothing else, with the characterization tests passing before and after.
3. THE extracted modules SHALL NOT import `controller.ts`. They take what they need as constructor arguments or callbacks, as `RoutineFiles`, `ActionFiles` and `McpServers` already do.
4. THE call into `evaluate` (the policy engine) SHALL remain a single call site, with exactly the context fields it passes today. A test SHALL assert the context for one known request.
5. IF an extraction makes the code harder to follow than before, THEN it SHALL be dropped and the reason noted. The line target is a guide, not a reason to split a cohesive flow.
