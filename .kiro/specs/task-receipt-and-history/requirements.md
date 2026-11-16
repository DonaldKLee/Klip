# task-receipt-and-history: requirements

## Introduction

Today the chat shows what an agent did only while it is doing it. `Chat.tsx` renders the plan (`PlanCard`) and the step list (`.steplist`) inside `showWorking`, which is false as soon as the reply streams and after the task ends. The audit log behind those steps is saved (`actions` table) but no screen shows it.

This spec adds two things:

1. **Task receipt.** When a task ends, the chat keeps a compact record of it: how it ended, how long it took, how many steps, what was approved, declined or blocked, and the steps themselves behind a disclosure.
2. **History.** A panel view that lists past tasks for every agent, newest first, each opening to its steps.

Tenet 1 applies: every step shown comes from a real bridge event (`ActivityItem`). The agent's plan is shown as its plan, never as proof that something happened.

Constraints:

- Typed text is never shown. The audit log holds only its length (security rule 8); the receipt and History render `ActivityItem.summary` and nothing from `action` except its `kind` and the app name.
- Incognito (off-the-record) tasks leave no receipt and no History row.
- No new runtime dependency.

## Glossary

- **Task**: one agent turn the user started, with an id (`taskId` on `ActivityItem`).
- **Step**: one `ActivityItem` in plain words (`shared/steps.ts` `stepOf`).
- **Receipt**: the record of a finished task shown in the chat.
- **Outcome**: how a task ended: `done`, `stopped` (Esc, Stop, ⌥⌘.), `failed` (the CLI errored), `limit` (a per-task limit was hit).

## Requirements

### Requirement 1: Steps stay visible while the reply streams

**User Story:** As a user, I want the step list to stay on screen while the agent writes its reply, so that the list does not vanish mid-task.

#### Acceptance Criteria

1. WHILE a task is running, THE chat SHALL show the plan (when there is one) and the live steps, whether or not a reply is streaming.
2. WHILE a reply is streaming, THE working line ("Looking at Safari…") SHALL be hidden, and the plan and steps SHALL remain.
3. THE live step list SHALL keep its current limit of 5 newest steps and its "…" marker for earlier ones.

### Requirement 2: A finished task leaves a receipt

**User Story:** As a user, I want a short record of what the agent did after it finishes, so that I can check its work without having watched every step.

#### Acceptance Criteria

1. WHEN a task ends AND it made at least one desktop request (any `ActivityItem`), THE chat SHALL show a receipt directly under the task's last reply.
2. WHEN a task ends with no desktop request (a plain chat answer), THE chat SHALL show no receipt.
3. THE receipt's head line SHALL state the outcome, the step count and the duration, for example "Done · 14 steps · 1 min 20 s".
4. WHEN any step was approved, declined, expired or blocked, THE head line SHALL add those counts, for example "2 approved · 1 declined".
5. THE receipt SHALL be collapsed by default and SHALL expand to the full ordered step list on activation.
6. WHEN the task had a plan, THE expanded receipt SHALL show the plan's goal and its "done when" line above the steps, labeled "Plan".
7. THE receipt SHALL survive quitting and reopening Klip.
8. IF the task was incognito, THEN no receipt SHALL be stored or shown.

### Requirement 3: Skipped steps are stated plainly

**User Story:** As a user, I want to know when a step did not happen, so that I do not assume the task is complete.

#### Acceptance Criteria

1. WHEN a step ended as `declined`, THE receipt SHALL show it with the text "You declined" or "No answer in 60 seconds", taken from the item's `summary`.
2. WHEN a step ended as `denied`, THE receipt SHALL show the policy reason (`ActivityItem.reason`).
3. WHEN at least one step was declined, expired or denied, THE collapsed receipt SHALL show a caution mark and SHALL NOT use the done color.
4. WHEN the policy denies a step (status `denied`), THE receipt SHALL be the place the user sees it. Declined and expired approvals already post a line in the chat (`declinedNotice`, `controller.ts` near line 2742); policy denials post none, except the first look-only denial. This spec adds no new chat line per denial, so a task blocked many times does not flood the chat.

### Requirement 4: History view

**User Story:** As a user, I want one place that lists what my agents did, so that I can look back at a task from yesterday.

#### Acceptance Criteria

1. THE panel SHALL have a History view, reached from the sidebar and the header nav, between Routines and Style.
2. THE History view SHALL list tasks newest first, grouped under day headings ("Today", "Yesterday", then a date).
3. EACH row SHALL show the agent's name and color, the task title (`taskTitle`), the outcome, the step count and the start time.
4. WHEN a row is activated, THE view SHALL expand it in place to the same step list the receipt shows.
5. THE view SHALL offer a filter by agent and a filter "Only tasks with skipped steps".
6. THE view SHALL load 30 tasks at a time and load more on request ("Show earlier").
7. WHEN there is no history, THE view SHALL show an empty state that says what will appear here and how to start a task.
8. THE view SHALL offer "Open chat" on a row when the task's chat still exists.
9. THE view SHALL NOT show typed text, attachment contents or screenshots.

### Requirement 5: History is bounded and deletable

**User Story:** As a user, I want history to stay small and to be mine to delete, so that it does not grow forever.

#### Acceptance Criteria

1. THE store SHALL keep audit rows for the newest 90 days and at most 5,000 rows, pruned at startup.
2. THE History view SHALL offer "Clear history", which asks once and then deletes every audit row and every stored receipt.
3. WHEN a chat is deleted, THE receipts in it SHALL be deleted with it. The audit rows of its tasks SHALL remain until pruned or cleared.

### Requirement 6: Accessibility

#### Acceptance Criteria

1. THE receipt disclosure SHALL be a `<button>` with `aria-expanded` and `aria-controls`.
2. THE step list SHALL be an ordered list, and each step's state SHALL be in text ("failed", "blocked"), not color alone.
3. THE History list SHALL be reachable and operable by keyboard: Tab to a row, Return or Space to expand, Esc to go back to chat.
4. Animations SHALL be off under `prefers-reduced-motion`.
