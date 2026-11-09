# Requirements Document

## Introduction

Klip already follows most of `.kiro/steering/security.md` and `tech.md`. A review (`docs/13-existing-features-review.md`, sections 5 and 17) found places where the code is looser than the rules. This spec brings the code in line with the rules. It adds no feature.

Confirmed by reading the code:

- `ghost-hands/src/ghost_hands/macos/quartz.py` has a screenshot fallback (`_capture_with_screencapture`) that writes a PNG to a temp file. Rule 8 says screenshots are not written to disk unless the debug setting is on.
- `app/src/main/backends/codex.ts` passes `mcp_servers.<name>.env=…` on the command line with `-c`. That env holds `KIROGO_BRIDGE_TOKEN` (set in `app/src/main/ghost-hands.ts`). Other local processes can read the command line.

Reported by a code review and to be confirmed first (Phase 0):

- IPC arguments are checked by hand inside each controller method, and a few handlers pass values straight on.
- The sender check accepts any `file://` page.
- There is no handler for renderer permission requests.
- The CSP allows `ws://localhost:*` in production pages.
- `app.requestSingleInstanceLock()` failing calls `quit()` but start-up code keeps running.
- About 100 lines of screenshot code for development sit in the production entry file.

Rule 7 in `security.md` says "per-launch random token". The code uses a token per ghost session, which is stronger. This spec makes the text say so (Requirement 7).

## Glossary

- **Bridge token**: the random secret that ghost-hands presents to the bridge.
- **Boundary message**: anything that crosses a process boundary: IPC arguments, bridge lines, agent CLI output.
- **Bundled page**: one of `panel.html`, `overlay.html`, `quickbar.html` from the app itself.

## Requirements

### Requirement 1: No screenshot is ever written to disk

**User Story:** As a user, I want to be sure Klip never saves a picture of my screen, so that what is on it stays on it.

#### Acceptance Criteria

1. THE System SHALL NOT write screenshot data to any file, temporary files included.
2. WHEN both in-memory capture methods fail, THE System SHALL return the error `CAPTURE_FAILED` with a plain message and SHALL NOT fall back to a command-line tool that writes a file.
3. WHEN ghost-hands starts, THE System SHALL delete any leftover file in the system temp folder whose name starts with `kirogo-` and ends in `.png`.
4. THE automated tests SHALL fail if any code path under `ghost-hands/src` creates a temp file or calls `screencapture`.

### Requirement 2: The bridge token stays off the command line

**User Story:** As a user, I want Klip's secret kept out of the process list, so that another program on my Mac cannot read it with `ps`.

#### Acceptance Criteria

1. THE System SHALL NOT put the bridge token in the arguments of any process it starts.
2. WHEN Klip starts a ghost-hands process for any agent CLI, THE System SHALL give it the token through a file with mode 0600 inside a directory with mode 0700, or through an inherited environment variable, and SHALL delete the file when the session ends.
3. THE ghost-hands bridge client SHALL read the token from `KIROGO_BRIDGE_TOKEN_FILE` when it is set, and from `KIROGO_BRIDGE_TOKEN` otherwise.
4. WHEN the token file cannot be read, THE ghost-hands bridge client SHALL fail closed with `BRIDGE_UNAVAILABLE`.
5. THE automated tests SHALL fail if a backend's launch arguments contain the token value.

### Requirement 3: Every boundary message is validated before use

**User Story:** As the maintainer, I want one place that checks IPC arguments, so that a new handler cannot forget to.

#### Acceptance Criteria

1. THE System SHALL parse the arguments of every IPC channel with a schema in `app/src/shared/` before the handler runs.
2. IF an argument fails its schema, THEN THE System SHALL reject the call without applying any part of it and SHALL log an error code only.
3. THE System SHALL have a test that lists every channel in `CH` and fails when one has neither a schema nor an explicit "takes no arguments" entry.
4. THE schemas SHALL contain no Node or DOM imports.

### Requirement 4: Only Klip's own pages may call the API

**User Story:** As a user, I want only Klip's windows to be able to control Klip, so that a stray page cannot.

#### Acceptance Criteria

1. THE System SHALL accept an IPC call only when the sender's URL is one of the three bundled pages (or, in development, the same three pages on the dev server).
2. IF the sender is any other URL, THEN THE System SHALL ignore the call.
3. THE System SHALL deny every renderer permission request (camera, microphone, notifications, clipboard read and the rest), because dictation runs in ghost-hands and not in a renderer.
4. THE production pages SHALL NOT allow `ws://localhost:*` in their Content Security Policy.

### Requirement 5: Only one Klip starts

**User Story:** As a user, I want a second launch to open the panel of the running Klip, so that two copies never fight over the desktop.

#### Acceptance Criteria

1. IF the single-instance lock cannot be taken, THEN THE System SHALL quit before it creates a window, a bridge, a store or a sensor.
2. WHEN a second launch is attempted, THE running instance SHALL open its panel (as it does today).

### Requirement 6: Development aids stay out of the shipped entry point

**User Story:** As the maintainer, I want the screenshot helper kept out of production start-up, so that the entry file is easy to audit.

#### Acceptance Criteria

1. THE System SHALL keep the `KIROGO_CAPTURE_*` code in its own module that is imported only when the app is not packaged.
2. THE packaged app SHALL NOT contain that module's code path for running scripts in windows.
3. THE entry file `app/src/main/index.ts` SHALL contain only start-up, power events, the IPC table and navigation guards.

### Requirement 7: The rules say what the code does

**User Story:** As a reader of the rules, I want them to match the code, so that I can trust them.

#### Acceptance Criteria

1. `.kiro/steering/security.md` rule 7 SHALL say that the token is random per ghost session and is revoked when the session closes.
2. THE high-level design's threat table SHALL say the same.
3. THE high-level design SHALL record that the pid in the bridge handshake is checked for type only and the token is the only credential.
