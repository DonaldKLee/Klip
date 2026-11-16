# approval-card-v2: design

## Overview

Part A is renderer only. Part B adds one field to `PolicyContext`, one branch at the top of `evaluate`, a per-task set in the controller, and one argument on the existing approval IPC call.

## 2. The decision Part B needs (write this in the HLD first)

Proposed text for `docs/02-high-level-design.md`, under the next free decision number:

> **Allow for this task.** On an approval card for a low-risk repeated step, the user may choose "Allow for this task". Klip then allows later steps with the same policy rule in the same app, for that task only, in memory only. It never covers a deny, a firm ask, a send-like step, a risky label, quitting an app, or any risky key other than Return. The policy engine stays a pure function: the allowance is passed in as context set by Klip from the user's click, never by the agent. Every step it allows is logged. Why: without it, long tasks in always-ask apps produce dozens of identical cards, and users switch to Full access, which waives far more. Cost: one click can approve many keystrokes in one app; the per-task limits and Esc still bound it.

Open choices for the owner, with the recommended answer first:

1. **Sends.** Never covered (recommended), or covered up to the send limit of 10?
2. **`unknown_target`.** Covered (recommended, it is the commonest ask on canvas apps), or always asks?
3. **Where the choice appears.** Panel card and quick bar only (recommended: the desktop bubble stays two buttons so it can't be hit by accident), or the bubble too?

## Part A design

### The card (panel)

`ApprovalCard` in `Chat.tsx`. Layout today, for reference, then the change:

```
┌────────────────────────────────────────────────────────────────┐
│ (ghost)  Wisp asks                                             │
│          Click "Submit" in Safari?                             │
│          "Submit" sounds like it could submit something.       │
│          ┌──────────────────────────────────────────────┐      │
│          │ preview text, when there is one              │      │
│          └──────────────────────────────────────────────┘      │
│ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░ │
│ Declines in 42 s · ⌘J to answer          [Decline]  [Approve]  │
└────────────────────────────────────────────────────────────────┘
```

Changes:

- Track focus on the card: `const [focused, setFocused] = useState(false)` with `onFocus` and `onBlur` (using `relatedTarget` to ignore moves inside the card).
- Timer text: `focused ? '⌘Return approve' : '⌘J to answer'`.
- A window-level `keydown` listener, mounted while a card exists: ⌘J (no Shift, Alt or Ctrl) → `preventDefault()`, focus the card. Put it in the card's own effect so it is gone when the card is.
- Esc on the card: `e.preventDefault(); e.stopPropagation(); document.getElementById('task-input')?.focus()`. The panel's Esc handler already returns when `[role="alertdialog"]` is in the document; keep that.
- A visually hidden `aria-live="polite"` span inside the card that gets the text "10 seconds left" when `seconds === 10`.
- The ids `approval-title` and `approval-reason` are fixed strings. Make them `approval-title-${approval.id}` so a card in a routine run and one in chat can't collide.

Reduced motion for the bar, in `panel.css` and `overlay.css`:

```css
@media (prefers-reduced-motion: reduce) {
  .countdown__fill { animation-timing-function: steps(60, end); }
}
```

(`animation-duration` is set inline to the remaining milliseconds, so use `steps(var(--secs))` with `--secs` set inline to the remaining whole seconds for an exact one-step-per-second bar.)

### The banner for another agent

New component `renderer/shared/WaitingBanner.tsx`, used by `Chat.tsx` above the composer (after the selected agent's own card, before the queue list) and by `QuickBar.tsx`.

Pure helper in `app/src/shared/waiting.ts`:

```ts
export interface Waiting { sessionId: string; name: string; look: LookId; approval: ApprovalRequest; others: number }
/** The other agent whose approval expires first, with how many more are waiting. Null when none. */
export function waitingElsewhere(sessions: readonly SessionView[], selectedId: string): Waiting | null
```

Layout:

```
┌────────────────────────────────────────────────────────────────┐
│ ● Wisp needs you: Click "Send" in Mail?   38 s  +1 more  [Show]│
└────────────────────────────────────────────────────────────────┘
```

- One row, `min-height: 40px`, `padding: var(--space-2) var(--space-3)`, `gap: var(--space-2)`, `border-radius: var(--radius-m)`.
- Colors: `background: var(--accent-soft)`, `border: 1px solid var(--line-strong)`, text `var(--text-1)`. The dot is 8 px in the waiting agent's look color with the same pulse the tab flag uses (off under reduced motion).
- The action text is one line with ellipsis. The seconds use tabular numbers and `var(--ask-text)`.
- "Show" is `btn btn--primary btn--small`. It calls `window.kirogo.selectGhost(sessionId)`. Since `ChatReady` remounts per agent, the new chat's card takes focus when the composer there is empty, as today.
- Narrow panel: the seconds and "+1 more" move to a second line under the action text; "Show" stays right, vertically centered.
- Class names: `.waiting`, `.waiting__dot`, `.waiting__text`, `.waiting__time`, `.waiting__more`.
- `role="status"`. The seconds tick is inside an `aria-hidden` span so it is not re-announced each second; the accessible name is `"{name} needs you: {action}. Show."`.

## Part B design

### Policy (`shared/policy.ts`)

```ts
export interface PolicyContext {
  // …existing fields…
  /** Asks the user already allowed for this task, as `${rule}|${bundleId}`. Set by Klip from the user's click (D-next). */
  taskAllowed?: readonly string[]
}

/** The rules a task allowance may cover. Anything else always asks. */
export const TASK_ALLOW_RULES: ReadonlySet<string> = new Set(['ask_app', 'type_newline', 'risky_keys', 'unknown_target'])

/** The key for a verdict on an action, or null when this ask can never be allowed for a task. Pure. */
export function taskAllowKey(action: Action, verdict: Verdict, config: PolicyConfig): string | null {
  if (verdict.decision !== 'ask' || verdict.firm) return null
  if (!TASK_ALLOW_RULES.has(verdict.rule)) return null
  if (isSendLike(action, config)) return null
  if (verdict.rule === 'risky_keys' && !(action.kind === 'keys' && action.keys === 'return')) return null
  const app = 'app' in action ? action.app : null
  if (!app) return null
  return `${verdict.rule}|${app.bundleId}`
}
```

In `evaluate`, after `evaluateRisk` and before the mode switch:

```ts
const verdict = evaluateRisk(action, config, ctx)
if (verdict.decision === 'deny' || READ_ONLY_KINDS.has(action.kind)) return verdict
if (ctx.mode !== 'ask_every') {
  const key = taskAllowKey(action, verdict, config)
  if (key && ctx.taskAllowed?.includes(key)) return allow(`task_allow:${verdict.rule}`)
}
```

As built, after the policy audit: `taskAllowKey` also returns null for `risky_keys` and `type_newline` when the app is in `askApps`, because in Mail, Messages, Slack, Teams and Discord, Return sends the message (D81). `resolveApproval` records a tick only for the card on screen and only on a yes.

Note the order: `evaluateRisk` runs first, so every deny (limits, blocked apps, secure fields, terminals) is returned before the allowance is looked at.

A drag has two apps. `taskAllowKey` uses `action.app` only; a drag whose drop app is an always-ask app yields `ask_app` for that app. Simplest safe rule: return null for drags (a drag always asks). Add `if (action.kind === 'drag') return null`.

### Protocol and IPC

- `ApprovalRequest` in `shared/ipc.ts` gains `allowLabel?: string`: present only when the ask is eligible. Main builds it: `allowPhrase(verdict.rule, appName)` in a new pure file `shared/task-allow.ts`:

| Rule | `allowLabel` |
|---|---|
| `ask_app` | "Don't ask again in {App} during this task." |
| `type_newline` | "Don't ask again before typing a line that ends in Return in {App} during this task." |
| `risky_keys` (return) | "Don't ask again before pressing Return in {App} during this task." |
| `unknown_target` | "Don't ask again for clicks Klip can't read in {App} during this task." |

- `resolveApproval(id, approved)` becomes `resolveApproval(id, approved, forTask?: boolean)`. Schema: `forTask` optional boolean. Main ignores `forTask` unless `approved` is true **and** it recomputes `taskAllowKey` for the stored action and verdict and gets a key. The renderer's word is never enough.
- `SessionView` gains `taskAllowed: Array<{ key: string; label: string }>` for the chip. Empty when idle.
- New IPC `clearTaskAllowance(sessionId, key)`, validated: `key` must match `/^[a-z_]+\|[A-Za-z0-9.\-]+$/` and be at most 200 characters.

`approvals.ts` itself does not change: it still resolves to `approved`. The controller keeps a side map from approval id to "the user picked for-task" that it reads right after the promise resolves.

### Controller (`controller.ts`, in `onRequest`)

```ts
// in the evaluate() context:
taskAllowed: task ? [...task.allowed.keys()] : [],

// after an approval resolves as approved:
if (outcome === 'approved' && this.forTask.delete(msg.id)) {
  const key = taskAllowKey(msg.action, verdict, DEFAULT_POLICY)
  if (key) task.allowed.set(key, allowChipLabel(verdict.rule, msg.action))
}
```

- `task.allowed: Map<string, string>` lives on the task object, so it is dropped with the task. Nothing is written to the store.
- An item allowed this way is recorded with `rule: 'task_allow:…'`. `stepOf` (and so the receipt in spec 01) shows "allowed for this task" for that rule prefix.
- Switching to `run_free` or `ask_every` mid-task needs no special case: the mode switch in `evaluate` handles both.

### The card with the third choice

Panel card, when `approval.allowLabel` is set and the mode is not `ask_every`:

```
┌────────────────────────────────────────────────────────────────┐
│ (ghost)  Wisp asks                                             │
│          Type 24 characters in Slack?                          │
│          Every action in Slack needs your approval.            │
│          ┌──────────────────────────────────────────────┐      │
│          │ Thanks Katie, I'll send it over              │      │
│          └──────────────────────────────────────────────┘      │
│ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░ │
│ Declines in 42 s · ⌘Return approve       [Decline]  [Approve]  │
│ ────────────────────────────────────────────────────────────── │
│ ☐ Don't ask again in Slack during this task.                   │
└────────────────────────────────────────────────────────────────┘
```

- A checkbox, not a third button. Reasons: the two main buttons keep their place and size, so muscle memory is not broken; the default (unchecked) is the safe one; and the label states the scope in full.
- The row sits under the actions, separated by `border-top: 1px solid var(--line)`, `padding-top: var(--space-2)`, `margin-top: var(--space-2)`.
- The checkbox uses the existing checkbox style in `controls.css`. Label: `var(--text-small)`, `var(--text-2)`.
- When checked, the Approve button's text changes to "Approve and don't ask again", so the consequence is on the button being pressed.
- ⌘Return approves with whatever the checkbox says. The checkbox is reachable by Tab and toggled by Space.
- It resets to unchecked for every new card (`useEffect` on `approval.id`).
- The desktop bubble (`ApprovalBubble`) stays as it is: two buttons, no checkbox (open choice 3).
- The quick bar card gets the same checkbox row.

### The chip while an allowance is active

Above the composer, in the same stack as the queue list:

```
┌────────────────────────────────────────────────────────────────┐
│ ⚑ Not asking in Slack during this task           [Ask again]   │
└────────────────────────────────────────────────────────────────┘
```

- One row per allowance, at most 3 shown, then "+2 more" opening a small list.
- `background: var(--surface-2)`, `border: 1px solid var(--line)`, `border-radius: var(--radius-s)`, text `var(--text-2)`, `var(--text-small)`. No accent color: it is a state, not a call to action.
- "Ask again" is a `.linkbtn`. It calls `clearTaskAllowance`.
- The control pill on the desktop (`ControlTint` in `Overlay.tsx`) adds one line under "is using your Mac" while any allowance is active: "Not asking in Slack". It already shows a "Full access" mark for `run_free` in the caption; follow that pattern.

## Error handling

- `resolveApproval` with `forTask: true` on an ask that is not eligible: main approves the single step and ignores the flag. It logs nothing extra.
- An approval that expires with the checkbox ticked: declined as today. A ticked box is not an answer.
- `clearTaskAllowance` for a key that is not set: no-op.

## Security check

| Rule (`.kiro/steering/security.md`) | Effect |
|---|---|
| 1. Input only after `allow` for that request id | Unchanged. An allowance makes the policy return `allow` for the request; ghost-hands still waits for it |
| 2. No bridge, no input | Unchanged |
| 3. Policy is pure, not configurable from the CLI side | Holds. `taskAllowed` is context from Klip. The agent has no tool, message or field that sets it. Add a property test: for any action and any `taskAllowed`, a verdict that was `deny` without it is `deny` with it |
| 4. Secure fields | Unchanged; `secure_field` is a deny and is returned before the allowance |
| 5. 60-second expiry | Unchanged |
| 6. Screen text is untrusted | The allowance key is built from the rule id and the bundle id, never from a label or screen text |

Property tests to add in `policy.test.ts` (fast-check):

1. `taskAllowed` never changes a `deny`.
2. `taskAllowed` never changes a firm ask.
3. `taskAllowed` never allows a send-like action.
4. With `mode: 'ask_every'`, `taskAllowed` changes nothing.
5. An allowance for app A never allows the same rule in app B.
6. `taskAllowKey` returns null for every rule outside `TASK_ALLOW_RULES`.
7. With `taskAllowed` unset or empty, `evaluate` returns exactly what it returns today (run the existing generators against both).

The `policy-auditor` agent and the `security-review-on-policy-edit` hook in `.kiro/` should run on this change.

## Testing

- Part A: `shared/waiting.test.ts` (picks the earliest expiry, counts the others, ignores the selected agent). Component tests after spec 05: ⌘J focuses and does not approve; Esc on the card returns focus and leaves the card; the banner shows for another agent and "Show" selects it.
- Part B: the seven properties above; unit tests for `allowPhrase`; a controller-level test with fakes that an allowance is gone after the task ends and after Stop.
- Manual: a task in Slack that types into three fields without pressing Return. Tick the box on the first card; the next two do not ask; the receipt says "allowed for this task"; pressing Return and a Send still ask. Stop the task, start another: it asks again.
- Measure: approvals per run on the hero task before and after (the `safety-hardening` spec has this baseline task open as 0.2). Target from `docs/13` section 22: down 30% with no new unsafe action.
