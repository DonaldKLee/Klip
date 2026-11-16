# approval-card-v2: requirements

## Introduction

Approvals are the moment Klip interrupts the user, and `PRODUCT.md` says they "must be readable at a glance". Three things get in the way today:

1. When the composer has text, the card does not take focus (by design, so keystrokes are not lost), and there is no key to reach it. ⌘Return approves only while focus is on the card.
2. The panel shows a card only for the selected agent. A question from another agent shows as a dot on its tab.
3. Every step that needs approval asks every time. In Slack or Mail, every click and every typed line asks. Long tasks become a string of identical cards, and the escape hatch people reach for is Full access.

Part A fixes 1 and 2 with no policy change. Part B adds a narrow "allow for the rest of this task" and needs a decision first.

What does not change: the 60-second window (security rule 5), what a card shows (the action, the reason, the typed-text preview), fail closed, and that no approval can be given from outside Klip's own windows.

## Glossary

- **Card**: `ApprovalCard` in the panel, `ApprovalBubble` on the desktop, and the quick bar's card.
- **Firm ask**: an ask that Full access does not waive (`Verdict.firm`), such as force quit.
- **Send-like**: an action `isSendLike` returns true for (Send, Submit, Post, Publish, Reply all, ⌘Return in a messaging app).
- **Task allowance**: a yes that covers later steps of the same kind in the same app, for the current task only.

## Part A requirements

### Requirement 1: A key that reaches the card

**User Story:** As a keyboard user, I want one shortcut that moves focus to the approval card, so that I can answer without hunting for it with Tab.

#### Acceptance Criteria

1. WHILE a card is showing in the panel, pressing ⌘J SHALL move focus to the card.
2. ⌘J SHALL NOT approve or decline anything. Approving still needs ⌘Return or the Approve button, with focus on the card.
3. WHEN the card has focus AND the user presses Esc, focus SHALL return to the composer and the card SHALL stay open. Esc SHALL NOT decline and SHALL NOT hide the panel.
4. THE card's timer line SHALL name the key while focus is elsewhere: "Declines in 42 s · ⌘J to answer". With focus on the card it SHALL read as today: "Declines in 42 s · ⌘Return approve".
5. ⌘J SHALL be listed in the shortcut sheet (⌘/).
6. IF ⌘J is already bound in the panel, THEN pick the nearest free key and use it everywhere this spec says ⌘J. (Check `Shortcuts.tsx` and the `keydown` handlers in `Panel.tsx` first.)

### Requirement 2: Another agent is waiting

**User Story:** As a user reading one agent's chat, I want to be told when a different agent needs an answer, so that its question does not time out unseen.

#### Acceptance Criteria

1. WHEN an agent other than the selected one has a pending approval, THE panel SHALL show a banner above the composer naming that agent, the action, and the seconds left.
2. THE banner SHALL have one button, "Show", which selects that agent so its full card is on screen.
3. THE banner SHALL NOT have Approve or Decline. A yes is given only on the full card, where the reason and preview are visible.
4. WHEN more than one other agent is waiting, THE banner SHALL show the one that expires first and add "+1 more".
5. THE banner SHALL be announced once when it appears (`role="status"`).
6. THE banner SHALL disappear when that approval is answered or expires.
7. THE quick bar SHALL show the same banner when the waiting agent is not the one it is talking to. (Check first how `QuickBar.tsx` picks which approval to show.)

### Requirement 3: The countdown is readable without color or motion

**User Story:** As a user who can't see the shrinking bar, I want the time left in words, so that I know how long I have.

#### Acceptance Criteria

1. THE seconds left SHALL always be shown as text on the card, the bubble and the banner.
2. WHEN 10 seconds are left, THE card SHALL announce "10 seconds left" once through a polite live region.
3. UNDER `prefers-reduced-motion`, THE countdown bar SHALL step once a second instead of animating smoothly.

## Part B requirements

### Requirement 4: Allow for the rest of this task

**User Story:** As a user, I want to say yes once to a harmless repeated step, so that a long task does not ask me the same question twenty times.

#### Acceptance Criteria

1. WHEN a card is for an eligible ask (Requirement 5), THE card SHALL offer a third choice: "Allow for this task".
2. WHEN the user picks it, THE current step SHALL be approved AND later steps in the same task with the same rule in the same app SHALL be allowed without a card.
3. A task allowance SHALL end when the task ends, is stopped, or fails. It SHALL never be stored on disk and SHALL never carry to another task, chat or agent.
4. THE choice SHALL say what it covers in plain words on the card, for example "Don't ask again for typing in Slack during this task."
5. EVERY step allowed by a task allowance SHALL be written to the audit log with rule `task_allow:<rule>`, and SHALL show in the task receipt as "allowed for this task".
6. WHILE a task allowance is active, THE chat SHALL show a chip above the composer: "Not asking for typing in Slack · Ask again". Activating "Ask again" SHALL remove the allowance at once.
7. THE per-task limits (200 actions, 15 minutes, 8 failures, 10 sends) SHALL apply as before.

### Requirement 5: What can never be allowed for a task

**User Story:** As a user, I want the dangerous steps to keep asking every time, so that one tired click can't approve a payment.

#### Acceptance Criteria

1. THE "Allow for this task" choice SHALL NOT be offered, and a task allowance SHALL NOT apply, for any of these:
   - a deny of any kind (blocked apps, password fields, terminals, limits, Klip itself);
   - a firm ask (`force_quit`, `editor_unknown_focus`);
   - a send-like action (`isSendLike`);
   - a click or drag whose label matches a risky word (`risky_label`);
   - quitting an app (`quit_app`);
   - any key combo in `askKeys` other than plain `return`;
   - the first screen image (`screenshot_first`) and the first note (`save_first`), which already have their own once-per-task rules.
2. THE eligible asks SHALL be exactly: `ask_app` when the action is not send-like, `type_newline`, `risky_keys` when the keys are `return`, and `unknown_target`.
3. A task allowance SHALL be keyed on the rule id and the app's bundle id together. An allowance for typing in Slack SHALL NOT allow typing in Mail.
4. IN `ask_every` mode, THE choice SHALL NOT be offered. The user asked to approve every step.
5. WHEN Esc could not be registered for a task (`effectiveModeForTask` forces `ask_every`), THE choice SHALL NOT be offered.
6. Template agents and agents with their own ask setting SHALL follow the same rules. A template can't grant an allowance.
7. THE agent SHALL have no way to request, see or set an allowance. It is set only by the user's click in a Klip window.
