# Design: Quick bar stays usable while a ghost holds the desktop

## Overview

The quick bar is already an NSPanel (`type: 'panel'`, non-activating) and already calls `setContentProtection(true)`, so R2 and R3's "non-activating" parts hold today. The one behavior that breaks the flow is `win.on('blur', () => win.hide())` in `WindowManager.createQuickBar`: when the ghost brings its target app forward (D6), the bar blurs and hides.

The fix is a single piece of state in the main process — whether a ghost holds the desktop — and a pure rule that decides, on blur, whether to hide. No renderer change is needed for R1–R3; R4 is already satisfied by the existing quick-bar-fresh-chat path and the bar's `Feed`, so the spec records it and the manual check confirms it.

## Architecture

```mermaid
flowchart LR
  lease["DesktopLease.holder\n(controller)"] -->|setDesktopHeld| win["WindowManager\n(quick bar)"]
  rule["shared/quickbar-blur.ts\nhideOnBlur(held, open)"] --> win
```

## Components

### `shared/quickbar-blur.ts` (new, pure, tested)

```ts
/** Whether the quick bar should hide when it loses focus. It stays open only while a ghost
 *  holds the desktop, so the user can add a next step while watching it work. */
export function hideOnBlur(desktopHeld: boolean): boolean {
  return !desktopHeld
}
```

Kept as a named function (not an inline `!held`) so the rule has one home and a test, and so the reason is written down once. A property/example test asserts `hideOnBlur(true) === false` and `hideOnBlur(false) === true`.

### `WindowManager` (`app/src/main/windows.ts`)

- Add `private desktopHeld = false` and `setDesktopHeld(held: boolean): void`.
- In `setDesktopHeld`, when it turns false and the quick bar is visible but not focused, hide it (R1.3): releasing the desktop returns the bar to normal dismissal, and a bar the user already clicked away from goes away.
- Change the blur handler from `win.hide()` to `if (hideOnBlur(this.desktopHeld)) win.hide()`.
- Leave `setContentProtection(true)`, `type: 'panel'`, `setAlwaysOnTop(true, 'pop-up-menu')` and `showInactive`/`show` behavior unchanged (R2, R3).

### `Controller` (`app/src/main/controller.ts`)

- `takeDesktop` and `releaseDesktop` are the only places the holder changes, and both already run when it does. After each, call `this.windows.setDesktopHeld(this.lease.holder !== null)`.
- No change to the lease, Esc, stop, or approval paths.

## Data and messages

No protocol, IPC or stored-data changes. `desktopHeld` lives only in the main process.

## Error handling

- If the quick bar window is null or destroyed, `setDesktopHeld` does nothing.
- If the lease changes many times quickly, each call just sets a boolean; the blur handler reads the latest value.

## Testing

- Unit/property test for `hideOnBlur`.
- Existing lease, controller and window tests keep passing.
- `docs-facts.test.ts` keeps passing.
- Manual: with a ghost typing into an app, press ⌥Space, confirm the bar stays open and overlaid, that typing lands only in the bar, that the bar is absent from a Glance/observe snapshot, that Esc still stops the ghost, and that after the ghost finishes the bar hides on the next click elsewhere.

## Security

- The bar stays content-protected (security rule 8 region: screenshots).
- No code path synthesizes input; every action still needs an `allow` over the bridge (security rule 1). `policy.ts`, `protocol.ts`, `bridge-server.ts` and `ghost-hands/` are untouched.
- Decision to record: the quick bar stays open while a ghost holds the desktop, so the user can add a next step while watching; it remains non-activating and content-protected.
