# approval-card-v2: tasks

- [x] 0. Confirm in the running app: which key is free for "go to the card", and how the quick bar picks the approval it shows
- [x] 1. Part A: reach the card
  - [x] 1.1 ⌘J focuses the card; Esc returns to the composer; timer text follows focus; unique ids
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.6_
  - [x] 1.2 Add the key to the shortcut sheet
    - _Requirements: 1.5_
  - [x] 1.3 "10 seconds left" announcement; stepped bar under reduced motion
    - _Requirements: 3.1, 3.2, 3.3_
- [x] 2. Part A: another agent is waiting
  - [x] 2.1 `shared/waiting.ts` with tests
    - _Requirements: 2.1, 2.4_
  - [x] 2.2 `WaitingBanner` in the chat and the quick bar; CSS for wide and narrow
    - _Requirements: 2.1, 2.2, 2.3, 2.5, 2.6, 2.7_
  - [x] 2.3 Checkpoint: typecheck and tests pass; try it with two agents asking at once
- [x] 3. Part B: decision
  - [x] 3.1 Write the decision in `docs/02-high-level-design.md` and settle the three open choices. Stop here until it is accepted (written as D81, marked Proposed; waiting for the owner)
- [x] 4. Part B: policy
  - [x] 4.1 `taskAllowed`, `TASK_ALLOW_RULES`, `taskAllowKey`, the branch in `evaluate`
    - _Requirements: 4.2, 5.1, 5.2, 5.3, 5.4_
  - [x] 4.2 The seven property tests; run the policy auditor
    - _Requirements: 5_
- [x] 5. Part B: wiring
  - [x] 5.1 `allowLabel` on `ApprovalRequest`; `forTask` on `resolveApproval` with its schema; main re-checks eligibility
    - _Requirements: 4.1, 4.4, 5.7_
  - [x] 5.2 `task.allowed` in the controller; audit rule `task_allow:*`; cleared with the task
    - _Requirements: 4.2, 4.3, 4.5, 5.5, 5.6_
  - [x] 5.3 `SessionView.taskAllowed`, `clearTaskAllowance` IPC with schema
    - _Requirements: 4.6_
- [x] 6. Part B: UI
  - [x] 6.1 Checkbox row on the panel card and the quick bar card; button text change
    - _Requirements: 4.1, 4.4_
  - [x] 6.2 Chip above the composer with "Ask again"; line on the desktop control pill
    - _Requirements: 4.6_
  - [x] 6.3 "allowed for this task" in the step text (`shared/steps.ts`)
    - _Requirements: 4.5_
- [x] 7. Docs: `docs/features.md` "Asking first", the README "Safe by design" list, the site if it lists approval behavior; keep `docs-facts.test.ts` passing
- [~] 8. Final checkpoint: typecheck, `npm test`, `uv run pytest` (no Python change expected), the manual Slack task, and the before and after approval counts

Status: Part A is built (typecheck clean, 1,339 app tests pass). Not yet seen in the running app. ⌘J was free (no binding in the panel or main menu). The quick bar's old "needs your OK" pill is now the same banner. **Part B is built** after the owner accepted D81. Open: group 8 (manual Slack task, before and after approval counts) and the policy-auditor run. Difference from `design.md`: the key is built from the rule that would apply without the app's always-ask setting, so a risky label or a Send in Slack is never covered; the choice is offered in ask-risky mode only.

Update (Nov 16, 2026):

- 0: ⌘J was free. The quick bar shows the approval of the agent it watches, and the banner shows the one that expires first.
- 2.3: two agents asking at once is a component test in `Chat.test.tsx`: this agent's card, and a banner for the other.
- The policy auditor ran. Its findings are fixed with tests:
  - In Mail, Messages, Slack, Teams and Discord, Return and a typed line ending in Return are never covered, because there Return sends. D81 and `design.md` say so.
  - A tick on a decline, or on a card that is not on screen, records nothing.
  - Ask-every mode never offers an allowance, even for Return.
- 8: typecheck, `npm test` and `uv run pytest` (379 passed) are green. Needs the owner:
  - The manual Slack task. Type into three fields without Return, tick the box on the first card, and check that the next two do not ask. Pressing Return and a Send must still ask.
  - The approval counts before and after, which need that live run.

