# Design: press, hold and drag (`drag` tool)

Status: implemented. Owner: ghost-hands. Related: HLD decisions D4 (snapshots), D5 and D8 (user movement), D15.

## 1. Problem

`click_point` presses and releases in one step, so the ghost cannot do anything that needs the button held: rearranging iPhone Home Screen icons in iPhone Mirroring, swiping between Home Screen pages, dragging a file onto a folder, moving a slider. iPhone Mirroring exposes almost nothing to the AX tree, so these have to be done by screenshot coordinates.

## 2. Can the backend hold the button?

Yes. ghost-hands posts Quartz events at the HID tap. A held drag is three event types that macOS already supports: `kCGEventLeftMouseDown` at the start, a stream of `kCGEventLeftMouseDragged` while moving, and `kCGEventLeftMouseUp` at the end. The window server tracks the button as down between them, exactly as for a physical mouse. iPhone Mirroring turns a held press into a touch, so a long press then a drag rearranges icons, and a quick drag is a swipe.

Not verified yet: a live run against iPhone Mirroring on real hardware. Unit tests cover the event order, validation and abort handling with the fake desktop; nothing in the tests touches the real mouse.

## 3. API

```
drag(snapshot_id, from_x, from_y, to_x, to_y, hold_ms=150, duration_ms=600, end_hold_ms=150, steps=None) -> str
```

| Argument | Meaning | Range |
|---|---|---|
| `snapshot_id` | From the latest `observe_screen`. | must be the latest, at most 2 minutes old |
| `from_x`, `from_y` | Where to press, in screenshot pixels. | inside the screenshot |
| `to_x`, `to_y` | Where to release, in screenshot pixels. Equal to the start for a press-and-hold. | inside the screenshot |
| `hold_ms` | Hold still after pressing, before moving. Long presses start here. | integer 0 to 5000 |
| `duration_ms` | Time to travel from start to end with the button held. | integer 50 to 5000 |
| `end_hold_ms` | Hold still at the end before releasing, so drop targets can react. | integer 0 to 5000 |
| `steps` | Number of drag events along the way. Default: one per 1/60 s of `duration_ms`. | integer 2 to 300 |

Returns a one-line summary, for example `dragged Maps to the point`.

Recipes the tool description gives the model:

- Rearrange an iPhone Home Screen icon: `hold_ms=1200, duration_ms=900, end_hold_ms=600`. Observe again afterwards: icons shift, and the Home Screen may still be in edit mode (press Done or swipe up to leave it).
- Swipe between Home Screen pages: `hold_ms=0, duration_ms=200, end_hold_ms=0`. The release happens while moving, so iOS sees velocity.
- Drag a file onto a folder in Finder: the defaults.

## 4. Behavior

The order is the actuator's usual order (validate, decide, report progress, execute with checks, report result):

1. Validate every argument, the snapshot, and map both points through the snapshot's geometry (`image_to_point`). Nothing is requested from the bridge if this fails.
2. Resolve the AX element and app under both points (`element_at`). The request carries the start target and app and the drop target and app.
3. Ask the bridge. Deny or no bridge: stop; nothing moved.
4. Bring the start app to the front, glide to the start with the button up (same glide as a click, with the hands-off wait from D8), hover 180 ms.
5. Press. Hold for `hold_ms`, checking for abort and user movement every 50 ms.
6. Move to the end in `steps` straight-line drag events at constant speed. Straight, not the click glide's arc, so the dragged item passes only over what lies between the two points; constant speed, so a fast drag still has velocity at release. Check abort and user movement before every event.
7. Hold for `end_hold_ms` with the same checks, then release at the end.
8. Invalidate the snapshot (D4) and report the result.

Releasing is guaranteed: the press is paired with a release in a `finally`, so an abort, a user movement or a macOS error never leaves the button stuck down. The release goes to the last point ghost-hands posted, never to where the user's hand moved, so an abort drops the item where the ghost had it. The summary tells the model to observe again, because a cancelled drag may still have moved something.

The overlay ghost follows the gesture: a `moving` progress to the start, an `acting` progress at the press, and an `acting` progress to the end carrying `durationMs`, so the ghost travels with the held cursor.

## 5. Validation and errors

| Code | When |
|---|---|
| `INVALID_ARGUMENT` | A duration or `steps` is not an integer or is out of range. |
| `UNKNOWN_SNAPSHOT`, `STALE_SNAPSHOT` | Same rules as `click_point`. |
| `OUT_OF_BOUNDS` | Either point is outside the screenshot or not a finite number. Never clamped. |
| `PERMISSION_MISSING` | Accessibility is not granted. |
| `BRIDGE_UNAVAILABLE` | No authenticated bridge. Fails closed. |
| `POLICY_DENIED` | The policy engine denied, the user declined, or the approval expired. |
| `ABORTED` | Esc, Stop, Quit, or the user moved the mouse during the glide, hold or drag. The button is released first. |
| `ACTION_FAILED` | A macOS call failed. The button is released first. |

## 6. Policy

New action kind on the bridge, validated in `app/src/shared/protocol.ts`:

```ts
{ kind: 'drag', app, target, dropApp, dropTarget, from, to, holdMs, durationMs, endHoldMs }
```

The policy engine treats it as an input action, and judges both ends:

- Deny if either app is KiroGo itself or a blocked app, or either target is a password field.
- Ask if either app is an ask app, or either label contains a risky word ("Drag Report.pdf onto Trash?").
- Otherwise allow. Approval modes apply as for any input action: Ask every time asks, Run free turns asks into allows and never relaxes a deny.

## 7. Implementation plan

1. `ghost_hands/core/coords.py`: pure `drag_path(start, end, steps)`; Hypothesis properties: exactly `steps` points, ends on `end`, every point on the segment.
2. `ghost_hands/macos/interface.py` and `quartz.py`: `mouse_down`, `drag_to`, `mouse_up` (left button). Fake versions in `tests/fakes.py` record events.
3. `ghost_hands/actions.py`: `Actuator.drag` as in section 4, with tests for event order, release on abort, release on error, validation, denial and snapshot invalidation.
4. `ghost_hands/server.py`: register the `drag` tool and add one line to the instructions.
5. App: `drag` in the protocol parser, the policy engine (with fast-check arbitraries), the action describer ("Drag “Maps” in iPhone Mirroring"), the ghost state (acting progress may carry a duration), the input-kind sets, and the agent CLI tool allowlist.
6. HLD: FR-4 and decision D15.
