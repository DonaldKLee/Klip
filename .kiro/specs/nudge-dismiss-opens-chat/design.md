# nudge-dismiss-opens-chat: design

## Overview

Two small guards, one in each process, so neither a stray release in the overlay nor a late click in main can turn a "no" into an open chat. No IPC shape changes.

## Root cause

`GhostActor.onPointerUp` assumes every pointer-up on the ghost button follows a press on it. It does not check. `onPointerDown` also bails out before recording anything when the helper is working, so in that state every release is treated as a click. The bubble is a sibling of the ghost button inside `.overlay__ghost`, centred 12 px above it, and the "Less often / Never show this" row grows the bubble on hover, so the release point of a press that began on × can land on the ghost.

Main trusts `openGhost` completely. Nothing ties it to the bubble that was just answered.

## Bug condition

```
isBugCondition(gesture) :=
  gesture.pressTarget ∈ bubble ∧ gesture.releaseTarget = ghostButton
  ∨ session.taskRunning ∧ gesture.releaseTarget = ghostButton ∧ gesture.pressTarget ≠ ghostButton
  ∨ openGhost(helperId) arrives < 700 ms after an answer to helperId's bubble
```

## Fix

### Renderer: `overlay/Overlay.tsx`

- Add `pressed = useRef(false)`. In `onPointerDown`, for the primary button only, set `pressed.current = true` *before* the early return for a working helper or a missing position.
- In `onPointerUp`, read and clear `pressed`. If it was not set, return without calling `openGhost`.
- Clear it in `onPointerCancel`.

### Renderer: `overlay/Bubble.tsx`

- `onPointerDown` and `onPointerUp` on the bubble root call `stopPropagation()`, so a press inside the bubble never bubbles to a parent handler. (Today there is none, but the ghost and bubble share `.overlay__ghost`; this keeps it that way.)

### Main: `proactive/service.ts` and `controller.ts`

- `ProactiveService` records `answeredAt` (ms) and `answeredHelper` in `dismiss`, `choose` and `answerHabitOffer`, before anything else runs.
- New `justAnswered(helperId: string): boolean` returns true for that helper while `now - answeredAt < ANSWER_SETTLE_MS` (700).
- `Controller.openGhost(id)` returns early when `this.proactive.justAnswered(id)`.

Why 700 ms: the panel already uses `PANEL_SETTLE_MS` for the same class of "two events for one gesture" problem; a bubble answer plus a late click is well under that, and a deliberate second click on the ghost after saying no takes longer.

## Correctness properties

- **Fix checking (P1)**: for every gesture where `isBugCondition` holds, `openGhost` is not called (renderer) or is a no-op (main).
- **Preservation (P2)**: for every gesture where the press and release are both on the ghost button and no answer happened in the last 700 ms, behaviour is identical to before.

P1 and P2 for main are tests in `proactive/service.test.ts`, including a fast-check property over answer kinds. The renderer guard has no overlay component harness to test it in, so it is covered by the manual check below.

## Manual check

1. Proactive on, preview a tip (`KIROGO_CAPTURE_NUDGE`). Click ×. The chat stays closed.
2. Hover the bubble so the extra row shows, click "Less often". The chat stays closed.
3. With the helper working, press on the desktop and release over the ghost. Nothing opens.
4. Click the ghost normally. Its chat opens. Click again. It hides.
