# Requirements Document

## Introduction

The main process sends the whole app snapshot to every window each time anything changes. `docs/13-existing-features-review.md` (section 16) found:

- `Controller.emit()` coalesces calls made in the same tick but does not throttle, and it is called from about 60 places, including each streamed message update.
- `snapshot()` carries every session with up to 300 messages and 300 activity items, plus crew jobs and the Tips view.
- Three kinds of window receive it: one overlay per display, the panel and the quick bar. The overlay and the quick bar need a small part of it.

The result is likely jank in a long chat while a reply streams, and wasted work on every display. This has not been measured, so the first requirement is to measure it.

The same review noted three unbounded or always-on things: the setup poll runs forever, `this.jobs` is not obviously pruned, and the proactive ledger has a cap of 500 only inside `recordOutcome`.

This spec measures first, then applies the smallest changes that bring the cost down. It changes no behavior a user can see, apart from smoother streaming.

## Glossary

- **Snapshot**: the `AppSnapshot` object built by `Controller.snapshot()` and sent on the `snapshot` channel.
- **Projection**: the part of the snapshot one kind of window needs.
- **Urgent change**: a change the user must see at once: an approval card opening or closing, an abort, a nudge appearing, a permission result.
- **Streaming change**: a change caused by text arriving in a reply.
- **Trailing throttle**: send at most once per interval, and always send the last state.

## Requirements

### Requirement 1: The cost is measured before it is changed

**User Story:** As the maintainer, I want numbers for what the snapshot costs, so that I fix the real problem.

#### Acceptance Criteria

1. WHERE the environment variable `KIROGO_DEBUG_SNAPSHOT` is set in a development build, THE System SHALL count snapshots sent per second, bytes per snapshot, and the time `snapshot()` takes, per window kind, and log a summary every 10 seconds.
2. THE team SHALL record the numbers for three cases in the design document: an idle app with 3 ghosts, a streaming reply in a chat with 300 messages, and a task that moves the mouse.
3. THE counters SHALL NOT exist in the packaged app.
4. THE counters SHALL record sizes and times only, never content.

### Requirement 2: Streaming does not flood the windows

**User Story:** As a user reading a long reply, I want the text to flow smoothly and the app to stay responsive.

#### Acceptance Criteria

1. WHEN a streaming change occurs, THE System SHALL send at most one snapshot per 60 milliseconds to each window, and SHALL always send the final state.
2. WHEN an urgent change occurs, THE System SHALL send immediately, and SHALL include any pending streaming changes in that send.
3. WHEN a task ends, THE System SHALL send immediately.
4. THE System SHALL NOT delay an approval card, an abort, a nudge, or a permission result by more than one animation frame.

### Requirement 3: Each window gets what it needs

**User Story:** As a user with two displays, I want the overlays to be cheap, so that ghosts stay smooth while a long chat streams.

#### Acceptance Criteria

1. THE System SHALL send each overlay a projection in which each session has only the messages from its last user message on (at most 6) and no activity list.
2. THE System SHALL send the quick bar a projection in which only the selected session and any session with an approval or a running task carry messages.
3. THE System SHALL send the panel the full snapshot.
4. THE projections SHALL contain everything their renderer reads today, so that nothing visible changes.
5. WHEN a projection is built, THE System SHALL NOT mutate the full snapshot.

### Requirement 4: Nothing grows without a limit

**User Story:** As a user who leaves Klip running for weeks, I want its memory to stay flat.

#### Acceptance Criteria

1. THE System SHALL keep at most 30 crew jobs in memory, removing the oldest first (already so: `endTask`'s crew clean-up).
2. THE System SHALL keep the proactive ledger at 500 entries or fewer (the existing cap), and a test SHALL prove it.
3. WHEN setup is complete and permissions are granted, THE setup poll SHALL do no work (already so: its callback only acts when permissions are being watched, or the panel is open with something missing).
4. THE System SHALL NOT keep a timer running when nothing is waiting on it.

### Requirement 5: The change is safe

**User Story:** As the maintainer, I want the change to be provably invisible, so that I can ship it.

#### Acceptance Criteria

1. FOR ALL snapshots, the panel's projection SHALL equal the full snapshot.
2. FOR ALL snapshots, a renderer given the overlay projection SHALL produce the same narration, caption, approval bubble and nudge as one given the full snapshot.
3. WHEN the throttle drops intermediate states, THE last state sent SHALL equal the last state produced.
