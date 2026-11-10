# Design: quick bar, voice, Glance and Crew

> **Crew is a Labs feature** (D24): off by default, switched on in Settings → Labs. With it off, crew requests run as ordinary tasks.

Status: implemented. Related HLD decisions: D18 to D21.

Klip was a chat panel beside a ghost. These four features make it something you use mid-task without opening anything: summon it from any app, talk instead of typing, ask about what you are looking at, and let several ghosts split one job.

## 1. Quick bar

`⌥Space` (falls back to `⌃⌥Space` if another app owns it) opens a floating bar at the top third of the screen, over full-screen apps too.

- **Window:** frameless `NSPanel`, non-activating, native `popover` vibrancy, content-protected like the other windows. Typing works while the app you were in stays active, so closing the bar puts you straight back. Clicking elsewhere or Esc hides it.
- **Layout:** ghost avatar, one large input, mic, send. Below: one chip per ghost (⌘1 to ⌘5) and the two modes, Glance (⌘G) and Crew (⌘E). The reply streams in underneath, with approval cards, a Stop button (⌘.) and "Open chat".
- **Target:** the selected ghost if it is free, otherwise the first free ghost. A ghost waiting for approval shows as a nudge.
- **Height:** the window is exactly as tall as its content (`ResizeObserver` → `resizeQuickBar`, clamped 64 to 520 px).

## 2. Voice dictation

`⌥⇧Space` opens the bar already listening; press it again (or Return) to stop and send. The mic button (⌘D) in the bar and in the panel composer dictates into the text box without sending, so you can edit first.

- **Engine:** a small speech model on this Mac (faster-whisper `base.en`, int8) in `ghost_hands/local_dictation.py`, run as `python -m ghost_hands --dictate`. It needs only the microphone permission. Apple's Speech framework (`ghost_hands/dictation.py`) remains as `KLIP_DICTATION_ENGINE=apple`. It was the default until its permission prompt was found to hang in a child process (D47, `docs/14-voice-conversation.md`). Audio is never written to disk.
- **Protocol:** NDJSON over the helper's stdio. Commands `start`, `stop`, `cancel`; events `state`, `partial`, `final`, `level`, `error`. `main/dictation.ts` starts the helper on first use and relays events to the window that started dictation.
- **Permissions:** Electron asks for the microphone first, so the prompt names Klip. The helper asks for Speech Recognition. If macOS ends the helper for a missing usage description, the UI explains how to allow it.
- **Boundary:** dictation only fills Klip's own text boxes. It never types into other apps, so security rule 1 (no input without a policy decision) is untouched.

## 3. Glance

The Glance mode answers a question about the screen: the ghost observes once and replies in one to three sentences.

- **Enforced in code, not the prompt:** a Glance task sets `observeOnly` in the policy context, and the policy engine denies every action except `observe` and `wait` in every approval mode (property-tested). Delegation is refused too.
- **Visible:** the answer appears in the quick bar and in the ghost's chat, and each look is in the Activity log like any other observation. Glance has no features for hiding from screen sharing or proctoring software, and none will be added.

## 4. Crew

With Crew on, the ghost you give the task to leads. It can hand self-contained parts to other ghosts, which work in parallel and report back.

### Tools (ghost-hands)

| Tool | Arguments | Returns |
|---|---|---|
| `crew_delegate` | `task` (1 to 2000 chars), `helper` (a ghost's name, optional) | `{ job_id, helper }` |
| `crew_wait` | `job_ids` (up to 8, default all), `timeout_s` (0 to 120, default 90) | `{ all_done, jobs: [{ job_id, helper, status, result }] }` |

Both go over the authenticated bridge as `crew.request` / `crew.response` and fail closed (`BRIDGE_UNAVAILABLE`, `CREW_REFUSED`).

### Rules (`app/src/shared/crew.ts`, property-tested)

- Only a task the user started in crew mode may delegate; helpers never delegate.
- At most 4 jobs running per lead, 8 per task.
- Helper choice: the named ghost if free, else the first idle ghost, else a new ghost if fewer than five exist. Never the lead, never a busy ghost.
- A helper is an ordinary ghost task: its own chat shows "From Pumpkin: …", and every desktop action it takes goes through the policy engine.

### Sharing the desktop

The desktop lease (D10) still allows one ghost at a time. Inside a crew, a ghost that wants the desktop while a crewmate holds it waits up to 90 seconds instead of being denied, and a lead releases the lease while it waits in `crew_wait`. Ghosts outside the crew are still denied (`desktop_busy`).

### Ending

When a helper's task ends, its last reply becomes the job result and the lead's chat gets a one-line note. When the lead's task ends or is stopped, its running helpers are stopped too. Esc stops whichever ghost holds the desktop.

## 5. Panel refinements

- The title row and the four-tab bar are gone. Chat is home; Activity, Wardrobe and Settings open from icon buttons in the header and return with Back or Esc. This gives the conversation about 90 px more height.
- The status line shows crew roles ("Leading a crew", "Helping Pumpkin").
- Approval reasons now say why an action is risky ("“Submit expense” sounds like it could submit something.") instead of repeating the action the card's title already names.
- The composer has the mic, a Crew toggle and the quick bar shortcut in its hint line.
