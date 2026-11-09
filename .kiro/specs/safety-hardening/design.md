# Design Document

## Overview

Six small changes to the safety core. All but the last two are pure logic in `app/src/shared/policy.ts` with property tests; the last two are measurement and a settings side effect.

| # | Change | Where | Why |
|---|---|---|---|
| 1 | Esc failure lowers the task to Ask before every step | `controller.ts` (`takeDesktop`), `policy.ts` | Tenets 2 and 4: fail closed |
| 2 | Unknown click target asks in Ask before important steps | `policy.ts` | Tenet 3: the engine decides, and it should not skip a check because a label is missing |
| 3 | Wider block list | `policy.ts` | README promise, rule 1 of what Klip never touches |
| 4 | `limit_sends` | `policy.ts`, `controller.ts`, `session.ts` | Backlog 2.9 |
| 5 | Run free no longer resolves waiting cards | `controller.ts` (`setApprovalMode`) | A settings click must not approve an action |
| 6 | Abort timing | `controller.ts`, `ghost-hands` fakes, `tests/` | Goal G4 |

## Architecture

```mermaid
flowchart LR
    gh["ghost-hands: click_point / click_element"] -->|"action.request: target may be null"| bridge["bridge-server"]
    bridge --> ctl["controller.onRequest"]
    ctl -->|"mode = effectiveModeForTask(mode, escapeOk)"| pol["policy.evaluate"]
    pol --> verdict{"allow / ask / deny"}
    verdict -->|ask| card["Approval card, 60 s"]
    ctl -->|"task.escapeOk, task.sends"| pol
```

## Components and Interfaces

### 1. Esc availability

`takeDesktop` already calls `globalShortcut.register('Escape', …)`. Today the boolean goes into `escapeRegistered` and nothing else uses it. The change:

```ts
// controller.ts
const ok = globalShortcut.register('Escape', onEscape)
this.escapeRegistered = ok
if (task) task.escapeOk = ok
if (!ok) this.addMessage(s, 'system', 'Esc is taken by another app, so I will ask before every step. Move the mouse, press Stop, or press ⌥⌘. to stop me.')
```

`Task` (`session.ts`) gains `escapeOk: boolean` (default true). A pure helper in `policy.ts`:

```ts
/** A task without a working Esc asks before every step, whatever it was set to. */
export function effectiveModeForTask(mode: ApprovalMode, escapeOk: boolean): ApprovalMode {
  return escapeOk || mode === 'ask_every' ? mode : 'ask_every'
}
```

`onRequest` passes `effectiveModeForTask(s.mode(this.approvalMode), task.escapeOk)` as `ctx.mode`. The message is added once per task.

### 2. Unknown targets

`PolicyContext` is unchanged. In `evaluateRisk`, for `click` and for each end of a `drag`:

```ts
if (action.target === null) return ask('unknown_target', 'Klip could not read what is under the pointer.')
```

placed after the blocked-app, secure-field and terminal checks (so those still deny) and before the risky-word check. `run_free` turns the ask into an allow because it is not a firm ask. `ask_every` already asks.

Exception found while building: iPhone Mirroring exposes no accessibility tree by design, so every click there has an unknown target, and an existing test (and feature) allows dragging icons on its Home Screen. `PolicyConfig.noAxApps` (default `com.apple.ScreenContinuity`) exempts such apps from the rule.

Trade-off: `click_point` is the fallback tool for places without an accessibility tree (canvas, some web content). In Ask before important steps, those clicks will now ask. Requirement 7 measures this on the hero task. If it costs more than 2 approvals per run, narrow the rule to clicks whose app is a browser (the places a form lives) and keep the other apps as today.

### 3. Block list

`DEFAULT_POLICY.blockedApps` gains the ids below. Ids for apps installed on the build Mac were confirmed with `mdls -name kMDItemCFBundleIdentifier`; the rest are from the apps' published bundle ids and are harmless if wrong (a deny list entry that matches nothing). Confirm them when a Mac that has the apps is available.

| App | Bundle id | Checked |
|---|---|---|
| Alacritty | `org.alacritty` | not installed here; id from the app's public bundle |
| kitty | `net.kovidgoyal.kitty` | not installed here |
| WezTerm | `com.github.wez.wezterm` | not installed here |
| Hyper | `co.zeit.hyper` | not installed here |
| Tabby | `org.tabby` | not installed here |
| LastPass | `com.lastpass.LastPass` | not installed here |
| Dashlane | `com.dashlane.dashlanephonefinal` | not installed here |
| Enpass | `in.sinew.Enpass-Desktop` | not installed here |
| KeePassXC | `org.keepassxc.keepassxc` | not installed here |
| Script Editor | `com.apple.ScriptEditor2` | yes (`mdls`, Nov 9) |
| Automator | `com.apple.Automator` | yes (`mdls`, Nov 9) |
| Console | `com.apple.Console` | yes (`mdls`, Nov 9) |
| Activity Monitor | `com.apple.ActivityMonitor` | yes (`mdls`, Nov 9) |
| Shortcuts | `com.apple.shortcuts` | yes (`mdls`, Nov 9) |

The existing property test "blocked apps are never allowed" iterates the list, so new ids get coverage with no new test. Add one test that no id is duplicated and each matches `BUNDLE_RE`.

### 4. Send limit

```ts
// policy.ts
limits: { maxActionsPerTask: 120, maxTaskMs: 10 * 60_000, maxConsecutiveErrors: 5, maxSendsPerTask: 10 }

export const SEND_WORDS = ['send', 'submit', 'post', 'publish', 'reply all'] as const
export const SEND_KEYS = ['cmd+return'] as const   // in askApps only
```

`PolicyContext.sendsThisTask: number`. In the limits block:

```ts
if (ctx.sendsThisTask >= limits.maxSendsPerTask && isSendLike(action, config)) return deny('limit_sends', `This task already sent ${limits.maxSendsPerTask} things. Start a new task to send more.`)
```

`isSendLike` is pure: a click or drag whose label matches a `SEND_WORDS` entry (reusing `matchRiskyWord`), or `cmd+return` in an app in `askApps`. The controller increments `task.sends` when an approved send-like action's result is `ok`. The check sits with the other limits, so `run_free` cannot waive it.

### 5. Run free and waiting cards

`setApprovalMode` today ends with `if (mode === 'run_free') for (const s of …) if (s.approvals.current && …) s.approvals.resolve(s.approvals.current.id, true)`. Delete that loop. The Settings text for Full access gains one sentence: "Cards already showing still need an answer."

### 6. Abort timing

`abort()` records `performance.now()` in `task.abortedAt`. ghost-hands already sends `action.result` for the interrupted action and stops posting input. In `onResult`, when `task.aborted`, compute `now - abortedAt` and push to a ring buffer of 50 in `Controller` (memory only). Settings → Safety shows min, median and max under a toggle that is off by default. This is a development aid, not a user feature.

For the automated side: `ghost-hands/tests/test_actuator.py` gets a test that, with `FakeDesktop`, an abort set between steps of a glide posts no further move or click events and always posts `mouse_up` if a button was down.

## Data Models

```ts
// session.ts
interface Task { /* existing */ escapeOk: boolean; sends: number; abortedAt?: number }

// policy.ts
interface PolicyContext { /* existing */ sendsThisTask: number }
interface PolicyConfig['limits'] { /* existing */ maxSendsPerTask: number }
```

No new stored data.

## Error Handling

- Esc registration throws instead of returning false: treat as failure.
- `sendsThisTask` missing from a context built by an older test helper: the helper defaults it to 0. The type makes it required, so the compiler finds every caller.
- A label that is `undefined` and a target that is not `null`: unchanged (the risky-word check sees an empty string).

## Testing Strategy

Property tests (fast-check, `policy.test.ts`):

1. For every action kind, mode and context, `effectiveModeForTask(mode, false)` never lets an input action be `allow` unless it was `allow` in Ask before every step, which is never.
2. A click or drag with `target === null` in an app that is not blocked is never `allow` in Ask before important steps.
3. Blocked apps, secure targets and editor terminals are still `deny` when the target is unknown.
4. Past `maxSendsPerTask`, a send-like action is `deny` in every mode; below it, nothing changes.
5. Existing property: no mode allows what Ask before important steps denies.

Example tests: each new blocked id denies `observe`; the reason text for `unknown_target` contains no label.

Controller-level (with the lease extraction in the `backend-reliability-and-ci` spec): Esc failure produces the system message once and the next request asks; `setApprovalMode('run_free')` leaves a waiting card in place.

Measurement (Requirement 7): record approvals per hero run before and after, in this file.

| Run set | Approvals per run (5 runs) | Average |
|---|---|---|
| Before Requirement 2 | _to fill in_ | |
| After Requirement 2 | _to fill in_ | |

## Out of Scope

- A per-app "allow for the rest of this task" memory (HLD open question 3). It deserves its own spec because it adds state to the policy.
- Localized or icon-only risky-word matching (needs a role-aware design; see `docs/13`, section 6).
- Changing the 60-second approval window (a security rule; needs an HLD decision).
