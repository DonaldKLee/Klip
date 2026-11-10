# Requirements Document

## Introduction

Crew Link lets a Kiro Crew app on the same Mac talk to Klip. Kiro Crew tells Klip when a run finishes or needs the user, and a Crew agent can ask Klip to say something, ask the user a question, or take a desktop task. This is the Klip side only. The Crew app is specified separately (`.kiro/specs/crew-app`, and it ships from its own repository). Design context is `docs/15-kiro-crew-app.md`. The decision is D49 in `docs/02-high-level-design.md`.

It adds a new way to start a task that does not come from the user typing in Klip, so it is security-sensitive. It is off by default, it cannot carry an action or a policy change, and a delegated task is capped harder than a normal one.

## Glossary

- **Crew Link**: the second local socket, separate from the ghost bridge, that a Kiro Crew app connects to.
- **Link event**: a message from Crew to Klip about something that happened (run done, run failed, needs approval).
- **Delegated task**: a desktop task a Crew agent asks Klip to run (`klip_delegate`).
- **crewOrigin**: a policy-context flag, set by Klip when a task came over the link. The agent never sets it.

## Requirements

### Requirement 1: Opt-in, off by default

**User Story:** As a user, I want Klip to listen for Kiro Crew only when I say so.

#### Acceptance Criteria

1. THE setting **Kiro Crew link** SHALL default to off in a fresh profile.
2. WHILE it is off, THE System SHALL NOT create the socket or the token file, and SHALL NOT accept any Crew Link connection.
3. WHEN the user turns it on, THE System SHALL create the socket and a fresh random token. WHEN the user turns it off, THE System SHALL close every Crew Link connection, remove the socket and delete the token file.
4. THE setting SHALL be written by the user in Settings only, never by the link or an agent.
5. WHEN a Crew Link connection is open and the user turns the setting off, any pending link card SHALL be removed and any delegated task running SHALL be stopped.

### Requirement 2: Transport

**User Story:** As a user, I want only my own Crew app to be able to talk to Klip.

#### Acceptance Criteria

1. THE socket SHALL live in `<userData>/crew-link/` (mode 0700) with socket mode 0600, and the token in a 0600 file in that directory.
2. A connection SHALL send `hello` with a valid token within 3 seconds or be dropped. THE comparison SHALL be constant time.
3. THE server SHALL accept one peer at a time. A second valid hello while a peer is connected SHALL be refused with `busy`, not replace the first.
4. EVERY line SHALL be at most 64 KiB and SHALL be validated against a schema before use. A line that fails validation SHALL be rejected whole, with nothing applied.
5. THE protocol SHALL carry a version in `hello`. A different major version SHALL be refused with `version`.
6. THE socket and token SHALL be unrelated to the ghost bridge. A Crew Link token SHALL NOT be accepted by the bridge, and a bridge token SHALL NOT be accepted by the link.

### Requirement 3: What the link can and cannot carry

**User Story:** As a user, I want to know that Kiro Crew cannot change my safety settings through Klip.

#### Acceptance Criteria

1. THE schema SHALL contain exactly these inbound kinds: `hello`, `event`, `say`, `ask`, `delegate`, `status.request`, `bye`.
2. THE schema SHALL contain no kind that sets a setting, changes an approval mode, edits the blocked-apps list, adds or runs a recipe, or sends an action request. A new kind SHALL require a new numbered decision.
3. EVERY text field SHALL have a length cap. Titles are at most 120 characters, summaries and questions at most 260, delegated task text at most 2,000, choices at most 4 with 40 characters each.
4. TEXT SHALL be reduced to plain text before display: control characters and the Unicode bidi overrides removed, whitespace collapsed.
5. TEXT from the link SHALL be spoken or shown, and SHALL NEVER be parsed as a command, a path, a URL to open or a markup.

### Requirement 4: Run events

**User Story:** As a user, I want Klip to tell me when my Crew run is done or needs me.

#### Acceptance Criteria

1. THE `event` kinds SHALL be `run.done`, `run.failed`, `needs.you` and `approval.pending`.
2. WHEN an event arrives, THE System SHALL show it as a tip from the idle ghost with the most recent activity, with the title, the summary, and the choices **Open in Kiro Crew** and **Dismiss**.
3. THE event SHALL go through the same gates as other tips: tips on, outside quiet hours, the pause gate, the per-day cap and the per-tip cooldown from proactive mode. `needs.you` and `approval.pending` SHALL count against a separate daily cap (20), because the user asked for them.
4. WHEN Talk with Klip is on, THE System SHALL speak a `run.done` or `run.failed` event as one short line, using the voice queue priority of a reply. THE System SHALL NOT listen for an answer after it unless the event has choices.
5. EVENTS arriving close together from the same session SHALL be merged into one. At most one event per session SHALL be queued; a newer one replaces an older one that has not been shown.
6. **Open in Kiro Crew** SHALL open `kirocrew://` for the session if the event carried a session id that matches `[A-Za-z0-9._-]{1,128}`; otherwise it SHALL open the Crew dashboard. THE URL SHALL be built by Klip from that id, never taken from the event.

### Requirement 5: Relayed approvals

**User Story:** As a user, I want to approve or deny a Crew tool request from Klip, and nothing else.

#### Acceptance Criteria

1. AN `approval.pending` event SHALL show a card with the tool name and a one-line summary of at most 120 characters, both plain text.
2. THE card SHALL have **Allow** and **Deny**, answered by click only. VOICE SHALL NOT answer a relayed approval in v1.
3. THE answer SHALL be sent back as `approval.answer { id, decision }` where decision is `allow` or `deny`. The Crew app, not Klip, applies it.
4. WHEN the card has been open for 60 seconds, THE System SHALL remove it and send `approval.answer { decision: 'dismissed' }`. THE System SHALL NOT send `allow` or `deny` on its own.
5. THE System SHALL NOT show typed text, file contents, environment values or command arguments from the approval. Only the tool name and the one-line summary.

### Requirement 6: Say and ask

**User Story:** As a user, I want a Crew agent to be able to reach me through Klip.

#### Acceptance Criteria

1. `say` SHALL show a bubble from the idle ghost and, when Talk with Klip is on, speak the text. IT SHALL return as soon as the line has been queued.
2. `ask` SHALL show a card with the question and up to 4 choices and a text box, and, when Talk with Klip is on, speak it and listen for 6 seconds.
3. THE answer SHALL be returned as `ask.answer { id, choice | text }`. IF the user does not answer within 120 seconds, THE System SHALL return `ask.answer { id, none: true }`.
4. `say` and `ask` SHALL honor quiet hours and the pause gate. WHEN they are gated, THE System SHALL return `gated` immediately so the agent can fall back.
5. AT most 10 `say` and 3 `ask` per hour SHALL be accepted. Beyond that THE System SHALL return `rate_limited`.

### Requirement 7: Delegated tasks

**User Story:** As a user, I want a Crew agent to be able to ask Klip for help on my desktop, and I want to decide every time.

#### Acceptance Criteria

1. `delegate` SHALL NOT start anything until the user approves a card showing the task text (plain text, truncated, **Show all**) and the words "Kiro Crew is asking".
2. THE card SHALL be firm: Full access SHALL NOT waive it. IT SHALL expire after 60 seconds and count as a denial.
3. THE card SHALL name the ghost that will run it and have a switch **Let it click and type**, off by default. WHEN off, THE task SHALL run look-only: no click, key, scroll, drag or app launch, as in a Glance task.
4. WHILE a delegated task runs, THE approval mode SHALL be capped at **Ask before important steps** even if the user's setting is Full access. THE policy context SHALL carry `crewOrigin: true` for the whole task.
5. AT most one delegated task SHALL be pending or running, and at most 3 per hour SHALL be accepted. Others SHALL return `busy` or `rate_limited`.
6. A delegated task SHALL appear in the ghost's chat with the label **From Kiro Crew** and the original text, and SHALL be stoppable with Esc, Stop and Stop all like any task.
7. THE task SHALL NOT be allowed in an off-the-record chat, and SHALL NOT save notes unless the user approves the first one as usual.
8. THE result SHALL be returned as `delegate.result { id, status, text }` where status is `done`, `failed`, `stopped` or `declined`, and `text` is at most 2,000 characters of the agent's final message. IT SHALL contain no screenshot, no AX text and no preview.
9. THE returned text SHALL be treated by the Crew side as untrusted data. THE spec for that is in `crew-app`.

### Requirement 8: Status and privacy

**User Story:** As a user, I want to see what is connected and trust that nothing is kept.

#### Acceptance Criteria

1. Settings → Kiro Crew SHALL show: off, listening, connected (with the time of the last message), and the last error. IT SHALL have a **Disconnect** button.
2. `status.request` SHALL return only: Klip's version, whether Talk with Klip is on, and the ghost names and colors. IT SHALL NOT return chats, tips, settings, paths or window titles.
3. THE System SHALL keep only the ids of events and approvals already shown, in memory. IT SHALL NOT store link text on disk, except what is already stored by the chat when a delegated task runs.
4. THE audit log SHALL record link connect, disconnect, each delegate decision and each relayed approval answer, with text redacted to its length.

### Requirement 9: Tests

**User Story:** As a maintainer, I want the link provably unable to do more than it says.

#### Acceptance Criteria

1. fast-check: any line that fails the schema is rejected and changes no state.
2. fast-check: no sequence of link messages produces an action request, a setting change or an `allow` decision for any action without a user answer.
3. fast-check: sanitizing is idempotent, never longer than the cap, and never leaves a control character or bidi override.
4. fast-check: with `crewOrigin` set, no context and no action yields `allow` for an input action unless the user switched on **Let it click and type**; with `run_free` the verdict is never more permissive than with `ask_risky`.
5. fast-check: event coalescing keeps at most one queued event per session and never drops an `approval.pending` that has not been answered.
6. THE server SHALL be tested over a real Unix socket in a temporary directory: wrong token, no hello in 3 seconds, second peer, oversize line, wrong version, socket and directory modes.
7. TESTS SHALL NOT move the real mouse, capture the screen or open the real microphone.
