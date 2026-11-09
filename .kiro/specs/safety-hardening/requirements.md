# Requirements Document

## Introduction

The policy engine, the approvals and the kill switch are the part of Klip that has to be right (tenets 2, 3 and 4 in `.kiro/steering/product.md`). A review of the code (`docs/13-existing-features-review.md`, sections 6 and 7) found six places where the engine is weaker than its documentation says. This spec closes them.

All six were confirmed by reading the code:

- `controller.ts` stores the result of `globalShortcut.register('Escape', …)` in `escapeRegistered` and never acts on `false`.
- `ghost-hands/src/ghost_hands/actions.py` (`click_point`) sends `target: null` to the bridge when no element is under the point, and `policy.ts` then skips the risky-word check.
- `DEFAULT_POLICY.blockedApps` lists nine bundle ids; other terminals, password managers and script runners are not on it.
- Nothing limits how many send-like steps a task may approve (backlog 2.9).
- `setApprovalMode('run_free')` approves waiting cards.
- The "under one second" takeover promise (G4) is not measured anywhere.

Every rule here lives in code the model cannot change (`security.md` rule 3). Nothing here weakens a rule in `security.md`. Where a change makes Klip ask more often, Requirement 7 measures the cost.

## Glossary

- **Kill switch**: Esc while a ghost holds the desktop, the Stop button, moving the mouse, and ⌥⌘.
- **Lease**: the single desktop lease a ghost holds while it uses the mouse and keyboard.
- **Unknown target**: a click or a drag end where Klip could not read the element under the point (no role, no label).
- **Send-like step**: an approved step whose matched word is send, submit, post, publish or reply all, or whose key is ⌘Return in Mail, Messages, Slack, Teams or Discord.
- **Firm ask**: an ask that Run free does not waive.

## Requirements

### Requirement 1: The kill switch is known to work

**User Story:** As a user, I want to know the Esc key will stop a task, or be told it will not, so that I never trust a switch that is not there.

#### Acceptance Criteria

1. WHEN a ghost takes the lease and the system refuses to register Esc, THE System SHALL record that Esc is unavailable for that task.
2. WHILE Esc is unavailable for a task, THE System SHALL treat the task as set to ask before every step, even if the helper follows Run free.
3. WHEN Esc is unavailable, THE System SHALL tell the user once, in the chat, which other control still stops the task (moving the mouse, the Stop button, ⌥⌘.).
4. WHEN the lease is released, THE System SHALL try again to register Esc on the next lease.
5. THE System SHALL NOT let the agent's own Esc presses count as the user's kill switch (the existing 1.5-second rule stays).

### Requirement 2: Unknown targets are not free passes

**User Story:** As a user, I want a click on something Klip can't read to need my OK when I have asked to be asked about important steps, so that a missing label never hides a Submit.

#### Acceptance Criteria

1. WHEN a click or the start or end of a drag has an unknown target, and the effective mode is Ask before important steps, THE System SHALL ask.
2. WHEN the effective mode is Ask before every step, THE System SHALL ask, as it does today.
3. WHEN the effective mode is Run free, THE System SHALL allow an unknown target that is not in a blocked app, an editor terminal or a secure field.
4. THE ask's reason SHALL say that Klip could not read what is under the pointer, and SHALL NOT include any on-screen text.
5. THE System SHALL NOT change the verdict for a target it can read.

### Requirement 3: A wider block list

**User Story:** As a user, I want other terminals, password managers and script runners kept off-limits, so that the list of blocked apps matches what the README says.

#### Acceptance Criteria

1. THE System SHALL deny every action, observe included, in these apps in addition to the current list: Alacritty, kitty, WezTerm, Hyper, Tabby, LastPass, Dashlane, Enpass, KeePassXC, Script Editor, Automator, Console, Activity Monitor and Shortcuts.
2. THE System SHALL keep every bundle id in one list in `app/src/shared/policy.ts`, and each id SHALL have been checked against an installed app or recorded as unchecked in the design.
3. THE README and the website SHALL list the blocked apps by name from that one list (Requirement 5 of the `docs-single-source` spec).

### Requirement 4: A limit on sending

**User Story:** As a user, I want a task to be unable to send more than a few messages, so that a runaway Outreach task cannot email a hundred people.

#### Acceptance Criteria

1. THE System SHALL count approved send-like steps in each task.
2. WHEN a task has reached the limit of 10 send-like steps, THE System SHALL deny the next one with the rule id `limit_sends` and a plain reason.
3. THE System SHALL deny, not ask, past the limit, in every mode including Run free.
4. THE count SHALL reset only when a new task starts, and SHALL NOT be stored.
5. THE limit SHALL live in `DEFAULT_POLICY.limits`, and no tool, prompt or template SHALL be able to change it.

### Requirement 5: Changing a setting never approves anything

**User Story:** As a user, I want switching to Full access not to approve the cards I have not read, so that a settings click cannot send an email.

#### Acceptance Criteria

1. WHEN the approval mode changes to Run free, THE System SHALL leave every waiting approval card waiting.
2. WHEN a waiting card's 60-second timer ends, THE System SHALL count it as a decline, as it does today.
3. THE panel SHALL still say, when the user turns on Full access, that cards already showing need an answer.

### Requirement 6: Takeover speed is measured

**User Story:** As the maintainer, I want to know how fast a takeover really is, so that the "under one second" promise is a measurement and not a hope.

#### Acceptance Criteria

1. WHEN a task is aborted, THE System SHALL record the time from the abort event (Esc, mouse, Stop button, ⌥⌘.) to the last input event ghost-hands posted.
2. THE System SHALL keep the last 50 measurements in memory only, and SHALL show them in Settings → Safety under a developer toggle.
3. THE automated tests SHALL assert that, with the fake desktop, no input event is posted after an abort and the lease is released in the same turn.

### Requirement 7: The cost of asking more is measured

**User Story:** As the maintainer, I want to know how many more approvals Requirement 2 adds to the hero task, so that safety does not make the product unusable.

#### Acceptance Criteria

1. THE team SHALL run the hero task (receipt totals into an expense form, then file the PDF) 5 times before and 5 times after Requirement 2, and record approvals per run.
2. IF the average rises by more than 2 approvals, THEN THE team SHALL narrow Requirement 2 to targets whose app or window is a web page or a form, and SHALL record the decision in `docs/02-high-level-design.md`.
3. THE result SHALL be recorded in the design document of this spec.
