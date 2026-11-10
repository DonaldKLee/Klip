# Requirements Document

## Introduction

This spec fixes real bugs in the Klip panel, makes it calmer, and tidies small details. Work is limited to `app/src/renderer/**` and text or template data in `app/src/shared/`. The visual language stays: warm glass, per-agent tint, tokens in `renderer/styles/tokens.css`. No new colors, fonts or dependencies.

Constraints that apply to every requirement:

- Do not commit. Leave changes in the working tree.
- Do not touch `app/src/shared/protocol.ts`, `app/src/shared/policy.ts`, `app/src/main/bridge-server.ts`, `ghost-hands/**`, `.kiro/specs/approval-preview` or `.kiro/specs/study-tools`. Those belong to other work in progress.
- Read `.kiro/steering/` first and follow it. Ask before adding a dependency.
- `app/src/main/docs-facts.test.ts` compares numbers in the README and docs with the code. Keep it passing.
- After each group, `cd app && npm run typecheck && npm test` pass.
- Verify in the real UI with `npm run dev`. A packaged Klip may hold the single-instance lock, so ask the user to quit it first.
- Do not rename code identifiers. Only user-visible strings change.

Out of scope: approval text preview, `read_page`, `watch_screen`, `save_note`; the quick bar and desktop overlay, unless a change needs a shared component; accounts, payments and new costumes.

## Glossary

- **Panel**: the Klip window with chat, approvals, activity, settings and wardrobe.
- **Agent**: what the panel calls a ghost in user-visible text.
- **Full access**: the `run_free` approval mode.
- **Starter**: a suggested first task shown in an empty chat.
- **Composer**: the message box at the bottom of the chat.

## Requirements

### Requirement 1: Usage bars match their label

**User Story:** As a user, I want the usage bar to show what is left, so that the bar and the "% left" label agree.

#### Acceptance Criteria

1. WHEN a usage bar renders in `renderer/panel/Settings.tsx`, THE Panel SHALL fill it by the percentage left, not used.
2. WHEN 95% is left, THE bar SHALL be almost full. WHEN 0% is left, THE bar SHALL be empty.
3. WHEN the remaining amount is nearly empty, THE bar SHALL keep the low-energy color.

### Requirement 2: Chat does not pull to the bottom

**User Story:** As a user, I want the chat to stay where I scrolled, so that I can read older messages while a reply streams in.

#### Acceptance Criteria

1. WHEN new content streams in AND the user was within about 40 px of the bottom, THE chat SHALL stay pinned to the bottom.
2. WHEN the user is farther than 40 px from the bottom, THE scroll position SHALL NOT change.
3. WHEN the user is not pinned AND new content arrives, THE chat SHALL show a "Jump to latest" button, and activating it SHALL scroll to the bottom and hide the button.

### Requirement 3: Approval card does not steal focus

**User Story:** As a user, I want an approval card to leave my half-typed message alone, so that I do not lose keystrokes to a card.

#### Acceptance Criteria

1. WHEN an `ApprovalCard` appears AND the composer is empty, THE card SHALL take focus.
2. WHEN the composer has text, THE card SHALL NOT take focus.

### Requirement 4: Starter tasks fit the agent

**User Story:** As a user, I want starter tasks that match what my agent can do, so that I never click a starter that cannot work.

#### Acceptance Criteria

1. WHEN an agent has a template with starters, THE chat SHALL show those starters.
2. WHEN an agent has a custom role and no template starters, THE chat SHALL show no starters or two neutral ones: "Ask about what's on my screen" and "Explain this to me".
3. THE Errands starters (`EXAMPLES`) SHALL show only for agents that have the Errands role.

### Requirement 5: Drop while working gives feedback

**User Story:** As a user, I want to know why a dropped file was not attached, so that I do not think the drop failed silently.

#### Acceptance Criteria

1. WHEN a file is dropped AND the agent is working, THE chat SHALL show the one-line note "You can attach files once this task is done."
2. THE note SHALL clear on its own or when the task ends.

### Requirement 6: Replies are not cramped

**User Story:** As a user, I want replies to have breathing room, so that a bold label or list after a line break is easy to read.

#### Acceptance Criteria

1. WHEN a single line break in a paragraph is followed by a bold label or a list, THE renderer SHALL add a small gap after the break (`shared/markdown.ts`, `renderer/panel/Markdown.tsx`).
2. THE parser's safety rules SHALL NOT change, and the existing markdown safety tests SHALL pass unchanged.

### Requirement 7: Composer

**User Story:** As a user, I want a calmer composer, so that the controls I use every message are the only ones in view.

#### Acceptance Criteria

1. THE Composer SHALL show attach, mic and send at all times.
2. THE Composer SHALL move Remote control and Team up into one "+" menu.
3. WHEN either of those is on, THE "+" button SHALL show a small dot.
4. THE existing keyboard shortcuts SHALL keep working.

### Requirement 8: Full access looks dangerous

**User Story:** As a user, I want Full access to look dangerous, so that I never leave it on by accident.

#### Acceptance Criteria

1. WHEN the Full access switch in Settings → Approvals is on, THE switch SHALL use the danger style, not the normal amber.
2. WHEN Full access is on, THE Composer's whole border SHALL use the danger color, not only the small label.

### Requirement 9: Approvals page while Full access is on

**User Story:** As a user, I want the Approvals page to say what Full access overrides, so that the two "Ask before…" options are not confusing.

#### Acceptance Criteria

1. WHEN Full access is on, THE Approvals page SHALL keep the chosen "Ask before…" option visibly selected.
2. WHEN Full access is on, THE Approvals page SHALL show the line "Paused while Full access is on."

### Requirement 10: New agent at the limit

**User Story:** As a user, I want a clear message when I have five agents, so that I know what to close to make room.

#### Acceptance Criteria

1. WHEN five agents exist, THE gallery SHALL show the limit message and a list of current agents, each with a Close button, instead of six greyed cards.
2. WHEN five agents exist, THE "New agent" sidebar row SHALL look disabled.

### Requirement 11: Chat header

**User Story:** As a user, I want a short chat header, so that I can see who I am talking to at a glance.

#### Acceptance Criteria

1. THE `who` button in `Panel.tsx` SHALL show name, status and battery only.
2. THE traits and CLI name SHALL move to the tooltip and the profile.

### Requirement 12: Settings has six pages, not ten

**User Story:** As a user, I want fewer Settings pages, so that I can find a setting without hunting.

#### Acceptance Criteria

1. THE Settings pages SHALL be: Agent, AI app (with Usage), Approvals (with Safety as a collapsed "Rules that always apply"), Tips (with Routines as a second tab), This Mac (Permissions and Privacy), and Labs last.
2. EVERY existing control and its text SHALL remain.
3. ANYTHING that links to a page by id SHALL be updated.

### Requirement 13: Chats list hidden outside chat

**User Story:** As a user, I want the sidebar to show chats only in the chat view, so that other views are not cluttered.

#### Acceptance Criteria

1. WHEN the view is not chat, THE sidebar SHALL hide the Chats section.

### Requirement 14: Routines read as summaries

**User Story:** As a user, I want each routine to read as a plain sentence, so that I know what it does without reading its steps.

#### Acceptance Criteria

1. THE Panel SHALL show each routine with a one-line plain-language summary, for example "When an agent finishes and you've been idle 30 seconds, offers next steps. At most every 15 minutes."
2. THE full steps SHALL sit behind a "Details" control.
3. THE summary SHALL NOT show placeholders such as `{agent}`, `{from}` or `{rounds}`.

### Requirement 15: Usage labels

**User Story:** As a user, I want tidy usage labels, so that the page reads as one report.

#### Acceptance Criteria

1. THE Panel SHALL capitalize the first letter of labels that come from the CLI.
2. THE "Checked … ago" line SHALL show once at the bottom, not under each group.

### Requirement 16: Style grid is even

**User Story:** As a user, I want the costume cards to line up, so that the wardrobe looks tidy.

#### Acceptance Criteria

1. EVERY costume card SHALL have the same height, with the progress bar inside the card.

### Requirement 17: Copy on each reply

**User Story:** As a user, I want to copy a whole reply, so that I do not select text by hand.

#### Acceptance Criteria

1. WHEN the user hovers or focuses a reply, THE Panel SHALL show a copy button that matches the code block copy button.
2. THE copy button SHALL be reachable by keyboard and have an accessible label.

### Requirement 18: Closing an agent

**User Story:** As a user, I want the close confirm to say what I lose, so that I do not delete chats by mistake.

#### Acceptance Criteria

1. THE confirm SHALL state what is lost, for example "Close and delete 3 chats?", using the real count and the correct singular.

### Requirement 19: Low battery

**User Story:** As a user, I want to know when a low battery refills, so that I can decide whether to wait.

#### Acceptance Criteria

1. WHEN an agent is under 10%, THE header SHALL read like "2% left · full at 11 PM", using the refill time already in `UsageTip`.
2. WHEN no refill time is known, THE header SHALL show only the percentage.

### Requirement 20: One word for agents

**User Story:** As a user, I want one consistent word for agents, so that the app does not switch between "helper", "ghost" and "agent".

#### Acceptance Criteria

1. THE user-readable strings SHALL say "agent", not "helper" or "ghost" (for example "Wake up the ghost", "Want to watch a ghost work first?").

### Requirement 21: Profile duplicate

**User Story:** As a user, I want the profile's Remote control row to say it is a duplicate, so that I do not wonder which control to use.

#### Acceptance Criteria

1. THE Remote control row in the profile SHALL show "Also in the message box".
2. BOTH controls SHALL stay in sync and working.
