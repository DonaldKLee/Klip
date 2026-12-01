# nudge-dismiss-opens-chat: bugfix requirements

## Introduction

Dismissing a proactive bubble (×, "Not now", "Less often", "Never show this", or a habit offer's "Not now" / "Never here") sometimes opens the helper's chat panel as well. The user said no to Klip; Klip then took over the screen anyway. This breaks tenet 1 of proactive mode (a no is a no) and the bubble's own promise that "tapping a choice leaves the user's app active" (`overlay/Bubble.tsx`, D6).

Reported: "If I dismiss a proactive message, it opens the chat. I don't want it to open the chat each time I dismiss something."

## Glossary

- **Bubble**: the proactive nudge drawn by `NudgeBubble` above (or below) the helper ghost in the overlay.
- **Ghost button**: `.overlay__button` in `GhostActor` (`overlay/Overlay.tsx`). Releasing the pointer on it calls `openGhost`, which shows or toggles the chat.
- **Answer**: any of `dismissNudge`, `chooseNudge` or `answerHabitOffer` for the bubble on screen.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN the user presses on a bubble control and the pointer is released over the ghost button (the bubble sits 12 px from the ghost, and the ghost lifts 3 px on hover), THEN the ghost button's `onPointerUp` calls `openGhost` and the chat opens, although the press never started on the ghost.

1.2 WHEN the helper is working (`session.taskRunning`), THEN `onPointerDown` returns early without recording a press, but `onPointerUp` still calls `openGhost`, so any release over the ghost opens the chat.

1.3 WHEN a bubble is answered and a second click event for the same gesture reaches main (macOS hands a first click to a non-activating panel and the overlay toggles `setIgnoreMouseEvents` mid-gesture), THEN `Controller.openGhost` has no guard and opens the chat.

### Expected Behavior (Correct)

2.1 WHEN the user answers a bubble in any way that does not itself ask for the chat, THEN the system SHALL NOT open, focus or toggle the chat panel.

2.2 WHEN a pointer is released over the ghost button, THEN the system SHALL open the chat only if the primary-button press for that gesture started on the same ghost button.

2.3 WHEN `openGhost` arrives for the proactive helper within 700 ms after a bubble answer, THEN the system SHALL ignore it.

2.4 WHEN the user presses inside the bubble, THEN the press SHALL NOT reach the ghost button or start a ghost drag.

### Unchanged Behavior (Regression Prevention)

3.1 WHEN the user clicks the ghost (press and release on it) with no bubble answer in the last 700 ms, THEN the system SHALL CONTINUE TO show its chat, or hide the panel if that chat is already showing.

3.2 WHEN the user drags the ghost and drops it, THEN the system SHALL CONTINUE TO dock it at the nearer bottom corner and SHALL NOT open the chat.

3.3 WHEN the user picks a bubble choice that runs a task or opens the details box, THEN the system SHALL CONTINUE TO run it exactly as today (an off-record run with `show: true` still shows its own chat).

3.4 WHEN a habit offer is answered, THEN the ladder, the habit log and the outcome ledger SHALL CONTINUE TO record the same outcome as today.

3.5 Esc on the bubble SHALL CONTINUE TO mean Not now.
