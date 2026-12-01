# Requirements: Quick bar stays usable while a ghost holds the desktop

## Introduction

When a ghost holds the desktop (remote control, actively clicking and typing), the user presses ⌥Space to add a next step. Two things go wrong today:

1. The quick bar hides the moment the ghost brings the target app forward, because the bar hides on blur (`windows.ts`, `win.on('blur', () => win.hide())`). The user cannot add a next step while watching the ghost work.
2. The user's keystrokes and the ghost's typing can land in the same place, because whichever window is key receives the keys. When the ghost's app is key, the user's typing goes there, not into the bar.

The fix keeps the quick bar open and overlaid while a ghost holds the desktop, keeps the user's typing isolated to the bar, and makes sure a message added this way starts its own chat rather than interleaving with the running task's stream. The bar is already an NSPanel (non-activating) and already content-protected, so it stays out of the ghost's screenshots; that behavior must be kept.

## Terminology

Use the project's terms: quick bar, ghost, possession, desktop lease, snapshot. "Holds the desktop" means `DesktopLease.holder` is set.

## Constraints

- C1. Do not commit. Leave changes in the working tree.
- C2. Do not touch `app/src/shared/protocol.ts`, `app/src/shared/policy.ts`, `app/src/main/bridge-server.ts` or `ghost-hands/**`.
- C3. Read `.kiro/steering/` first and follow it. Ask before adding a dependency.
- C4. A change that weakens a security rule needs a decision recorded in `docs/02-high-level-design.md`. This change does not weaken one: the bar stays content-protected, and no input action skips the policy engine.
- C5. Keep `app/src/main/docs-facts.test.ts` and all tests passing. Pure logic goes in `shared/` with a test.
- C6. Honor the tenets: the user takes control back in under a second (Esc, Stop, ⌥⌘.), and moving the mouse never stops an agent (D49). The bar must not interfere with Esc as the kill switch.

## Requirements

### R1. The quick bar stays open while a ghost holds the desktop
1. WHEN a ghost holds the desktop AND the quick bar is open THEN the bar SHALL NOT hide when it loses focus (for example when the ghost brings the target app forward).
2. WHEN no ghost holds the desktop THEN the bar SHALL keep hiding on blur, as today (click elsewhere to dismiss).
3. WHEN a ghost releases the desktop AND the bar lost focus while it was held THEN the bar SHALL return to hide-on-blur, and SHALL hide on the next blur.
4. The bar SHALL stay dismissible by Esc and by its close control at all times.

### R2. The bar stays overlaid and out of the ghost's screenshots
1. The quick bar SHALL remain always-on-top while a ghost holds the desktop.
2. The quick bar SHALL remain content-protected (`setContentProtection(true)`), so it is absent from the snapshots ghost-hands captures. This behavior SHALL NOT change.

### R3. The user's typing is isolated to the bar
1. WHEN the bar is open while a ghost holds the desktop THEN keystrokes typed into the bar's input SHALL go only to that input, never to the app the ghost is driving.
2. The bar SHALL stay the key window while open and held, so the ghost's typing into its own target window does not appear in the bar's input.
3. The bar SHALL remain non-activating: showing or keeping it open SHALL NOT change which app macOS treats as the active application for the user.

### R4. A next step added this way starts its own chat
1. WHEN the user sends a message from the bar while the selected ghost is running THEN that message SHALL be queued as the running task's next step or start a fresh chat, per the existing quick-bar-fresh-chat behavior, and SHALL NOT interleave into the running reply's stream shown in the bar.
2. The running task's reply and the user's new input SHALL be visually distinct in the bar (the user's line labeled, the ghost's reply separate), as today.

### R5. No new way to act
1. This change SHALL NOT create any code path that synthesizes input. Every input action SHALL still require an `allow` decision over the bridge.
2. The policy engine, protocol and bridge SHALL be untouched.

## Done means

- Typecheck and all tests pass, including `docs-facts.test.ts`.
- A pure helper decides hide-on-blur, with a test.
- Each behavior checked in the running app, with a list of what was verified and what could not be.
- A decision recorded in `docs/02-high-level-design.md` (the bar stays open during possession).
- A summary of files changed, grouped by requirement.
