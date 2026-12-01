# agent-finished-glance-is-fresh: design

## Overview

A tapped "Look at my screen" offer already runs as a fresh incognito conversation; the defect is only in how it is shown and in that it can never offer to act. The fix presents a tapped glance on its own screen (the same full-screen incognito view routines and actions already use), and lets that glance, after it suggests the next step, offer one button that turns Remote control on and carries the step out. The glance stays look-only in the policy engine; the button is the user's own click.

## Root cause

- `session.view()` returns `messages: this.messages`, the normal saved chat. An off-the-record glance's messages live in a separate map (`OffRecordChats`), surfaced by `snap.proactive.offRecord[sessionId]`.
- `Chat.tsx` shows the normal chat, and renders an off-record glance only inside a collapsed `<details>` ("Incognito …") below it. Routine and action runs instead take the whole screen because `runOf(chat)` recognizes their first message's prefix (`Routine: ` / `Action: `). A glance's first message (`About my screen: …`) is not recognized, so it falls through to the buried section.
- The take-over offer (`offerRemote`, `shared/remote-offer.ts`) is applied only to the normal chat at the end of a look-only task (`endTask`, `!off` branch). An off-the-record glance never gets it, and the glance prompt says "Glance only looks", so the agent never proposes to act.

## Bug condition

```
isBugCondition(view) :=
  view is a tapped glance (off the record, task.glance)
  ∧ it is shown under the ghost's saved chat instead of on its own screen
  ∨ its reply can only describe, never offer to take over
```

## Fix

### Shared: `shared/routine-run.ts` (pure)

- Add `GLANCE_RUN_PREFIX = 'About my screen: '`.
- `RunKind` gains `'glance'`. `runOf` returns `{ kind: 'glance', … }` when the first off-record message starts with the glance prefix, so a tapped glance is a run with its own screen, like a routine or an action.

### Shared: `shared/ui-names.ts`

- `runLabel.glance = 'About my screen'`; `runKindLabel` accepts `'glance'`, so the run screen's subtitle reads "About my screen · {agent} · Incognito…".

### Shared: `shared/remote-offer.ts` (pure)

- Add `glanceOfferInstruction()`: tells a glance to suggest first, and only when the next step needs clicking, typing, scrolling or opening an app, to name that step and end with the existing `REMOTE_MARKER`. A step the user only reads or decides gets no marker. It reuses the one marker, so the existing `extractRemoteOffer` and the button words (`offerLabel`) are unchanged.

### Main: `main/controller.ts`

- `startTask`: the glance preamble adds `glanceOfferInstruction()` only for a tapped glance (`task.glance && off && screenAllowed`). A quick-bar glance (not off the record) is untouched (3.2).
- `Task.glanceQuestion`: for a tapped glance, keep the original question (from the display, minus the prefix and any direction suffix), in memory only.
- `endTask`: for an off-record glance that ended ok, strip the marker from the last ghost message, set `offerRemote: true` on it, and remember the question in `glanceTakeover[sessionId]` so the button can act. No marker means the entry is cleared.
- `enableRemoteAndContinue`: if `glanceTakeover` holds a question for the session, turn Remote control on and start a fresh on-the-record task that looks again and carries out the next step, under the usual policy and approvals. Otherwise behave as before (the normal-chat offer).
- The "Wipe now" path clears `glanceTakeover`, so the take-over context is forgotten with the incognito chat (3.4).

### Renderer: `renderer/panel/Chat.tsx`, `renderer/panel/RoutineRun.tsx`

- A glance run now renders through `RoutineRun`, so the saved chat is not shown under it (2.1).
- `RoutineRun` takes an optional `offer`. When the last message is a ghost reply with `offerRemote`, it shows one "Turn on Remote control and do it" button that calls `remoteAndContinue`, which invokes `enableRemoteAndContinue` (2.3, 2.4).

## Correctness properties

- **Fix checking (P1)**: `runOf` returns `kind: 'glance'` for a chat whose first message starts with `GLANCE_RUN_PREFIX`, and tells routine, action and glance apart (`routine-run.test.ts`).
- **Fix checking (P2)**: `glanceOfferInstruction` names the marker, says the glance only looks, and tells it to add the line only when the step needs acting (`remote-offer.test.ts`).
- **Preservation (P3)**: `routineRunOf` (routine only) still returns null for an `About my screen:` chat; routine and action runs still take the whole screen; `extractRemoteOffer` still strips the one marker and never invents one.
- **Privacy (P4)**: the glance's messages and its take-over question are memory-only and cleared on wipe; nothing is written to `session.messages` or the store (covered by the existing off-record service tests and the wipe path).

## Manual check

1. With an agent whose AI app can run without saving (Codex or Claude Code), let a CLI finish while you work in another window. Tap "Look at my screen".
2. The glance opens on its own screen (Back to chat at the top), with no old chat bubble above it. It suggests next steps.
3. When a next step needs a click or typing, a "Turn on Remote control and do it" button appears. Tapping it turns Remote control on and the agent looks again and does the step, asking before anything it can't undo.
4. Close the lid (or "Wipe now"): the glance and its offer are gone.
