# Requirements Document

## Introduction

Klip drives three agent CLIs whose output formats change often, and its tests do not cover that code. `docs/13-existing-features-review.md` (sections 8 and 19) found:

- `app/src/main/backends/{kiro,claude,codex}.ts` (about 630 lines) have no tests, though `.kiro/steering/testing.md` asks for parser tests with recorded CLI output.
- A CLI that is running but silent is never noticed; only the Stop button helps.
- After a CLI crashes, the chat shows an error and nothing else.
- The task lifecycle, the desktop lease and the Esc rule sit inside `controller.ts` (about 1,500 lines), where they cannot be tested without Electron.
- No workflow runs the app tests, the typecheck or the ghost-hands tests. `.github/workflows/` has only the site deploy.

This spec adds a safety net: continuous integration, replay tests for each CLI, a hang notice, a careful "try again", and tests for the lease and approvals. It changes no product behavior other than the hang notice and the retry button.

## Glossary

- **Turn**: one prompt sent to an agent CLI and everything it sends back until it ends.
- **Replay fixture**: a recorded, redacted capture of a real turn's output, stored in `app/src/main/__fixtures__/`.
- **Handlers**: the `TurnHandlers` callbacks a backend calls (`onAgentText`, `onNotice`, `onUsage`, `onLimits`, `onEnd`).
- **Idle**: no output from the CLI, and no approval waiting, for a set time.
- **Lease**: the single desktop lease one ghost holds at a time.

## Requirements

### Requirement 1: CI runs the checks on every push

**User Story:** As the maintainer, I want every push to run the typecheck and all tests, so that a break is found before I find it.

#### Acceptance Criteria

1. WHEN a commit is pushed or a pull request is opened, THE System SHALL run `npm ci`, `npm run typecheck` and `npm test` in `app/`.
2. WHEN a commit is pushed or a pull request is opened, THE System SHALL run `uv run pytest` in `ghost-hands/`.
3. THE CI jobs SHALL run on a Linux runner, because tests use fakes and never call macOS.
4. THE CI SHALL fail if any test is skipped or focused by accident (`.only`, `.skip` outside a documented list).
5. THE CI SHALL use Node 22.13 or later, matching `engines` in `app/package.json`.
6. THE CI SHALL NOT need any secret.

### Requirement 2: Each backend's parser is replayed in tests

**User Story:** As the maintainer, I want a CLI update that changes its output to fail a test, so that I learn it from CI and not from a user.

#### Acceptance Criteria

1. THE System SHALL keep, for each of Kiro CLI, Claude Code and Codex, a replay fixture of a plain-text turn, a turn with a ghost-hands tool call, a turn that ends in an error, and a turn that is cancelled.
2. THE System SHALL parse each CLI's output with a pure function that takes lines or messages and returns events, separate from process handling.
3. WHEN a fixture is replayed, THE System SHALL produce the same sequence of handler calls as the expected-events file next to it.
4. THE fixtures SHALL contain no real name, email address, token, path under a real home folder or screen text.
5. WHEN a replay contains a line the parser does not know, THE System SHALL ignore it without failing the turn.
6. THE System SHALL ensure `onEnd` is called exactly once per turn in every fixture.

### Requirement 3: A silent CLI is noticed

**User Story:** As a user, I want to be told when an agent has gone quiet, so that I don't wait on something that is stuck.

#### Acceptance Criteria

1. WHILE a turn is running and the CLI has produced no output for 120 seconds, and no approval card is waiting, THE System SHALL post one system message saying which agent has gone quiet and offering Stop.
2. WHEN output resumes, THE System SHALL clear the quiet state and allow the message to appear again after another 120 seconds of silence.
3. THE System SHALL NOT end the turn by itself because of silence.
4. WHILE an approval card is waiting, or a ghost-hands tool call is running, THE System SHALL NOT count that time as silence.

### Requirement 4: Trying again after a crash is a careful choice

**User Story:** As a user, I want a button to retry after an agent crashes, and a warning that part of the task may already have happened.

#### Acceptance Criteria

1. WHEN a turn ends because the CLI process exited unexpectedly, THE System SHALL post a plain system message with a **Try again** button.
2. THE message SHALL say that the agent may already have done part of the task.
3. WHEN the user presses **Try again**, THE System SHALL resend the last user message to the same chat, and SHALL resume the CLI's conversation when the CLI supports it.
4. THE System SHALL NOT retry by itself.
5. THE button SHALL disappear once the chat has a newer message.

### Requirement 5: The lease and approvals are testable

**User Story:** As the maintainer, I want the desktop lease, approvals and the Esc rule tested without Electron, so that the most important flows have tests.

#### Acceptance Criteria

1. THE System SHALL keep the lease rules (who holds it, who is refused, release on abort or end) in a module with no Electron import, with the Esc registration passed in.
2. WHEN a ghost holds the lease, THE lease SHALL refuse every other ghost.
3. WHEN the holder is aborted or its task ends, THE lease SHALL be released and Esc unregistered.
4. WHEN an approval card is not answered for 60 seconds, THE System SHALL resolve it as expired, which the controller treats as a decline.
5. WHEN a task is aborted, THE System SHALL resolve every waiting card as cancelled.
6. WHEN Esc is pressed within 1.5 seconds of the agent's own Esc, THE System SHALL NOT abort the task.

### Requirement 6: Test rules stay true

**User Story:** As the maintainer, I want the existing testing rules enforced by tooling where they can be, so that they don't depend on memory.

#### Acceptance Criteria

1. THE tests SHALL run in single-run mode only.
2. THE tests SHALL NOT move the real mouse, capture the real screen, or start a real CLI.
3. THE CI SHALL fail when a file under `app/src/main/backends/` has no test file beside it.
