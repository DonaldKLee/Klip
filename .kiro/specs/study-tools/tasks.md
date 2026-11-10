# Implementation Plan

Build order: 1 to 3 first (`read_page` and Site Detective, story 1), then 4 and 5 after `task-notes` (`watch_screen` and Study this, story 2).

- [x] 1. Protocol and policy for `read_page`
  - [x] 1.1 Add `read_page` to `Action`, `parseAction`, `describeAction`, ghost-state
    - _Requirements: 1.1, 3.1_
  - [x] 1.2 Policy: read-only for the new kind; limits; property tests
    - _Requirements: 3.1, 3.2, 3.3_
- [x] 2. ghost-hands `read_page`
  - [x] 2.1 `core/page.py` (`build_page`, `BROWSER_IDS`) with Hypothesis tests
    - _Requirements: 1.3, 1.4, 1.6_
  - [x] 2.2 `Desktop.page`, `QuartzDesktop.page` (AX walk), `FakeDesktop.page`
    - _Requirements: 1.1, 1.2_
  - [x] 2.3 `Actuator.read_page`, server tool, `ALL_TOOLS` test entry, `GHOST_TOOLS` in `backends/types.ts`, agent brief line about untrusted page text
    - _Requirements: 1.5, 1.7_
- [x] 3. Site Detective
  - [x] 3.1 Policy `lookOnlyScroll` and `maxLookOnlyScrolls`; property tests; HLD D41, D42
    - _Requirements: 5.1, 5.2, 5.3_
  - [x] 3.2 Template, limit text, starter tasks, `templates.test.ts`
    - _Requirements: 4.1, 4.2, 4.4_
- [x] 4. `watch_screen`
  - [x] 4.1 Protocol `watch`, `elapsedMs` progress, policy caps (`maxWatchFrames`, `maxWatchSeconds`), `FACTS`, README and site numbers
    - _Requirements: 2.2, 3.4_
  - [x] 4.2 `Actuator.watch`, server tool, no-disk and abort tests
    - _Requirements: 2.1, 2.3, 2.4, 2.6, 2.7_
  - [x] 4.3 Blocked-app check on watch progress; ghost "Watching · m:ss" label
    - _Requirements: 2.5, 2.8_
- [x] 5. Study this
  - [x] 5.1 Quick bar mode, IPC schema, controller task with the study prompt
    - _Requirements: 6.1, 6.2, 6.3, 6.4_
- [x] 6. Checkpoint: typecheck, `npm test`, `uv run pytest` pass
