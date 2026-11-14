# Proactive settings, Helping hand and ghost motion

| Field | Value |
|---|---|
| Status | Phases 1 to 6 built (see "As built" at the end). Phase 7 is not |
| Owner | Donald Lee |
| Last updated | November 9, 2026 |
| Related | [Clippy, reborn](11-clippy-reborn.md), [Proactive HLD](09-proactive-mode-hld.md) and [LLD](10-proactive-mode-lld.md), [Backlog](08-backlog.md) |
| Surfaces | Settings → Proactive (panel), the nudge bubble and quick bar, the overlay |

## 1. Why

Three problems, all from using the app as it is today.

1. **Proactive settings are a list of mechanisms, not choices.** Settings → Proactive has about 14 controls on one page (switch, helper select, per-day stepper, quiet-hours checkbox and two time inputs, a site list, calendar, two agent hook rows, a Routines page, a learned list, a wipe button). The things a person actually wants to decide ("do I want stretch reminders?") are spread across that page and a second page of ten routines in a flat list. Turning on one kind of tip means finding it in Routines by name.
2. **Saying yes to a tip gives you no way to say what you want.** "Do the rest?" runs a fixed prompt. The bubble has no text field, so Klip guesses what you mean.
3. **The ghost runs home between every step.** While an agent is using the Mac, the ghost flies to each target, then flies back to its corner every time the agent is thinking, then out again for the next action. It looks fidgety and it hides where the work is.

Also asked for: let Klip move around when idle, if it isn't distracting.

## 2. Goals and non-goals

Goals:
- Pick what Klip does for you in five clear groups. Under 30 seconds from "off" to "set up the way I like".
- Every group says, in its own words, what it notices. No wall of text.
- Accepting a Helping hand offer lets you add a line of direction, in one keystroke if you have none.
- While a task runs, the ghost stays with the work.
- Idle motion that is calm, rare, and gone the moment it could get in the way.

Non-goals:
- No new background model calls. Local facts still decide when; the agent only works after a tap (doc 11, section 9).
- No new permissions. Nothing here reads content.
- No loosening of policy, approvals or the kill switch. Text typed in the new input is the user's own instruction and is handled like any other prompt.

## 3. Information architecture

### 3.1 Five groups

Every built-in tip belongs to exactly one group. The group is fixed by Klip (like `TRAITS` in `shared/builtin-recipes.ts`), never by a routine's own text, so a model-proposed routine can't claim one.

| Group | One line | Tips inside (today) | Candidates later |
|---|---|---|---|
| **Helping hand** | Spots work you repeat and offers to take over. | Copying by hand, Stuck? (the Inbox tip was removed) | Same form filled again, same two files renamed again |
| **Productivity** | Keeps your day moving. | Agent finished, Meeting soon, Welcome back (D74), TL;DR (D76) | Start-of-day plan |
| **Focus** | Protects deep work. | Doomscroll, Agent still going, Meeting quiet | Focus session (section 3.4) |
| **Health** | Looks after you. | Break (with eye rest folded in, D74), Focus streak, Wind down | none |
| **Shortcut tips** | Teaches Klip's own keyboard shortcuts, only when you'd use one. | none yet | See section 3.5 |

Your own routines (made in Routines, or proposed by an agent and approved) sit in a sixth row, **Your routines**, below the five. They have no group switch; each keeps its own.

Placement notes:
- Stuck? offers to look at your screen, so it is Helping hand, not Productivity.
- The Inbox tip (it offered to triage a webmail inbox) was removed: it guessed from a browser tab title and was more interruption than help.
- Doomscroll is about attention, so it is Focus, not Health. "Agent still going" is the same trigger with an agent working, so it sits beside it.
- Calendar and "Connect Claude Code / Codex" move out of "More" and into the group that needs them (Productivity), where the reason for them is visible.

### 3.2 The page

One page, top to bottom. Wireframe (also in the artifact "Proactive settings mock"):

```
Tips                                             [ on  ]
Klip offers a hand when it can help. 1 of 3 today.

How often    ( Rarely )  [ Sometimes ]  ( Often )
Quiet hours  10:00 PM to 8:00 AM                    >

  Helping hand                                  [ on  ]
  Spots work you repeat and offers to take over.      v
    Copying by hand                             [ on  ]
    Stuck?                                      [ on  ]
    Klip checks: how often you copy between apps.

  Productivity                                  [ on  ]  >
  Focus                                         [ off ]  >
  Health                                        [ off ]  >
  Shortcut tips                                 [ off ]  >

  Your routines  2 on                                    >

Advanced                                                 >
```

Rules for the page:
- **One master switch, five group switches.** A tip shows only if the master, its group and its own switch are all on. Turning a group on turns on the tips that ship on in it (the defaults today); the user can then turn individual tips off inside the group.
- **Groups are disclosure rows.** Collapsed, a group is one line: name, a one-sentence promise, a switch. Expanded, it shows its tips (name, a plain line, a switch) and the one or two settings that belong to that group only (table below). One group is open at a time, so the page never grows past a screen.
- **"How often" replaces the 0 to 10 stepper.** Three choices: Rarely (1 a day), Sometimes (3, the default), Often (5). A custom value set before (including by an older version) shows as "Custom (7)" and stays. The stored field is still `perDay`.
- **Quiet hours is one row** that opens a small sheet with the two times, because most people set it once.
- **Advanced** holds what people rarely touch: who nudges you (the agent), open at login, Wander (section 6), What I've learned, Wipe now, the recent-tips list, and the Routines editor (renamed "Edit routines").
- **The status line under the master switch** says what is true now: "On. 1 of 3 today." or "Paused until 3:40 PM" with a Resume button, or "Off".

Per-group settings:

| Group | Setting shown when expanded |
|---|---|
| Helping hand | Skip the details box next time (section 4.4) |
| Productivity | Use my calendar; Connect Claude Code; Connect Codex |
| Focus | Distracting sites (chips and an add field); Start a focus session |
| Health | Nothing at first. Later: eye rest interval |
| Shortcut tips | Nothing |

### 3.3 First run: choose, then read, then go

Today turning the switch on opens one pact for everything. With groups, the pact can say less per screen and be more honest, because each group needs different signals.

1. Turn on the master switch. A sheet opens: "What should Klip help with?"
2. Five rows, each with a switch and one line of exactly what it notices (table below). Helping hand and Productivity start on; the rest start off. This matches which built-in tips ship enabled today.
3. A short footer carries the lines that apply to all of them: what Klip forgets (and when), what it remembers (only how you react), and what leaves the Mac (nothing, unless you tap Look or Take over).
4. **Turn on.** One click. Pact accepted, groups saved, helper set to the selected agent.

| Group | The line shown in the sheet |
|---|---|
| Helping hand | Notices how often you copy between apps. Never what you copy. |
| Productivity | Notices when an agent finishes and, if you turn on your calendar, event times and video links. |
| Focus | Notices which app and browser tab are in front, and whether your mic or camera is on. |
| Health | Notices how long you've worked and the time of day. |
| Shortcut tips | Notices how you open Klip's own windows. Nothing outside Klip. |

Later versions can stop sampling a signal when no group that needs it is on (for example, no mic or camera check without Focus or Productivity). That is a privacy gain, not a requirement for the first release; see phase 4.

### 3.4 Focus group: a session, not only tips

Focus is the one group that is also a mode. Beside the group's switch sits **Start focus**: 25 minutes, 50 minutes, or a number. While a session runs:
- Every other group's bubbles are held back (dropped, not queued), except an approval or something the user asked for.
- The distracting-site tip fires after 1 minute instead of 5.
- Meeting quiet behaviour (the sleepy mood) is on.
- The ghost shows a small timer ring. When it ends, one quiet line: "Focus session done. 50 minutes."

The session is in memory only (like `pausedUntil` for the menu bar item); closing the lid ends it. It reuses `pauseGate` and `allowNudge` rules; the only new input is `focusUntil`.

### 3.5 Shortcut tips: what can honestly be built

The ask was "shortcut tips". Klip can't see keystrokes in other apps (no key logging, and the pact says so), so macOS app shortcuts ("⌘⇧T reopens a tab") are out. What Klip does see is how the user opens **its own** windows. So v1 teaches Klip's own shortcuts, each once, only after the user did it the long way:

| After the user… | The tip says | Shortcut | Retires after |
|---|---|---|---|
| Opens the panel by clicking the ghost 3 times | "⌥⌘G opens this from anywhere." | ⌥⌘G | The shortcut is used twice |
| Opens the quick bar from the menu bar 3 times | "⌥Space is quicker." | ⌥Space | Used twice |
| Clicks Stop in the panel | "Esc stops it too, from any app." | Esc | Used once |
| Hides all ghosts from the menu | "⌃⌥H hides and shows them." | ⌃⌥H | Used once |

Each has a one-line action ("Show me" focuses the shortcuts list in Settings). They are the weakest tips and are **off by default**; they follow every rule in doc 11 section 3 (one tip at most, never mid-typing, "never show this" ends it). The shortcut strings come from the registered accelerators in `controller.ts`, so a remapped key is shown correctly.

Open question 1 asks whether "shortcut tips" meant this or the macOS Shortcuts app.

## 4. Helping hand: offer, details, go

### 4.1 Flow

1. **Notice.** Local facts only. Today: the copy loop (four rounds between the same two apps in five minutes). The bubble names the apps and counts, nothing else.
2. **Offer.** "Copied from Preview to Chrome 4 times. Want me to take over?" Buttons: **Take over** and ×.
3. **Details.** Take over does not start the task yet. A compact input opens next to the ghost: "Anything I should know?" with a placeholder that fits the tip ("Put each total in the Amount column"). **Return with nothing typed starts the task**; typed text is sent with the task. Esc cancels. A small mic button reuses dictation.
4. **Go.** The ghost moves to the first target and works as it does now, with the same approvals and limits.

The result reads as a conversation: Klip noticed, you said yes, you added a hint, it did the work.

### 4.2 Where the input lives

The overlay window is non-focusable on purpose (D6, tenet 2 of doc 11): a bubble must never take the keyboard from what you're typing. A text field needs the keyboard. Two ways to square that:

| Option | How | Cost | Verdict |
|---|---|---|---|
| A. Reuse the quick bar window | The quick bar already takes focus on demand, accepts text, attachments and dictation, and sends with Return. Open it in "reply mode", placed beside the ghost, with a context chip ("Copying from Preview to Chrome") and the tip's placeholder. | Small. One new mode, no new window | **Recommended** |
| B. Make the overlay focusable while the field is open | Toggle focusability on tap. | Risky: restoring focus to the app the user was in is fiddly, and it changes the one window whose whole job is not stealing focus | Not now |

With A, focus moves only after the user tapped Take over, so nothing steals typing. Esc hides the quick bar today (`hideQuickBar`). Whether macOS then hands the keyboard back to the app the user was in has not been checked; verify it in phase 3 before shipping.

### 4.3 Wiring

- **Recipe schema.** A choice whose step is `task` or `glance` gains `ask: { placeholder }` (placeholder at most 80 characters). Built-in copy loop sets it. The Routines form gets a checkbox: "Let me add details first". Checked by `parseRecipe` like every field.
- **Main.** `choose()` on a choice with `ask` records a pending reply `{ nudgeId, helperId, recipeId, expiresAt }`, closes the bubble as `tapped`, and opens the quick bar in reply mode. The pending reply lasts 2 minutes, not the bubble's 20 seconds.
- **IPC.** One new call, `submitNudgeReply(nudgeId, text)`. Main checks that a pending reply exists for that id, that it has not expired, and that `text` is a string of at most 1000 characters, before using it. Anything else is rejected, never partly applied.
- **Prompt.** The recipe's fixed prompt, then a blank line, then `What I'd like: <text>` when text is not empty. Text is the user's own instruction; it can't change policy, which runs in code on every action.
- **Policy and privacy.** The task still runs off the record, so nothing is saved. Typed text is kept out of the audit log beyond its length (security rule 8).
- **Counting.** Take over counts as a tap when the task starts. Esc from the input counts as "Not now" (a soft no), so backing out makes the tip rarer instead of being ignored.

### 4.4 Friction control

Someone who always leaves the box empty shouldn't press Return every time. After three tasks started with an empty box, the next offer shows both **Take over** (runs now) and **Add details…**. A switch in the group ("Skip the details box") turns this on or off by hand. Open question 2.

## 5. Ghost motion while it works

### 5.1 What happens today

`destination()` in `Overlay.tsx` sends the ghost to the action's target only while its status is `moving`, `acting` or `asking`. The reducer clears `target` on `action.requested`, `action.finished`, a denial and a decline (`cleared` in `ghost-state.ts`). So between two actions, while the agent thinks, `target` is null and the ghost glides back to its dock slot (500 to 1200 ms), then glides out again for the next action. The same happens when a task ends, which is intended.

### 5.2 The change

- Add `perch: Point | null` to `GhostState`: the last place the ghost worked. It is set from `action.progress`, kept through `thinking` and `observing`, and cleared on `task.started`, `aborted` and `settle`.
- `destination()` becomes: a live `target` while moving, acting or asking; else `perch` while the task is active; else home.
- **When the task ends** (done, error, aborted), the ghost stays at the perch while its result line shows. `settle` (2.6 seconds today) is when it goes home. Going home is a slow glide, so it reads as putting itself away. Open question 3 asks whether it should instead stay put until the next task.
- Abort by Esc or mouse movement still lets go within one second (tenet 2). Nothing here changes that.

This is a pure-reducer change: it is covered by fast-check properties (section 8), and no side effects move.

## 6. Ambient motion (Wander)

### 6.1 Principle

Tenet 1 allows idle ghosts to play, and stops the moment they get work. The risk is the opposite of an annoying bubble: motion in peripheral vision pulls the eye. So wandering is rare, slow, small, and only when it can't cost anything.

### 6.2 Rules

An idle ghost may take a short walk only when **all** of these hold:

| Condition | Why |
|---|---|
| No task, no nudge, no approval, no unread reply on any ghost | Work and questions always win |
| Not full screen, not in a call or meeting | Never over a presentation or a call |
| Activity state is not `focused` and no focus session is on | Never while you're concentrating |
| Key-idle at least 20 seconds, and the cursor is more than 160 points from the ghost | Not while you type, never at the cursor |
| Wander is not Off and Reduce Motion is not on | User's choice and the OS setting |
| Sensing is running | With no signal, the gate fails closed and the ghost stays put |

How it moves:
- **Where.** Within the bottom band of the display it lives on (about 160 points tall) and within about 40% of the display width. Never over the menu bar, never across the middle of the screen.
- **How slowly.** At most 40 points per second, eased, with the existing lean. A walk is 6 to 10 seconds, then it returns to its slot.
- **How often.** Wander "Occasionally" (default): one walk every 4 to 8 minutes. "Playful": every 1 to 3 minutes. "Off": never. The setting lives under Advanced.
- **Visits.** With two or more ghosts, now and then one walks to another's slot, they exchange a small wave, and it walks back. Same gate, same limits.
- **Instant stop.** Any condition above turning false ends the walk within 150 ms by retargeting to the slot, not by snapping.

### 6.3 Where it is decided

Main decides whether wandering is allowed (it has the sensors); the renderer picks the waypoints (they're cosmetic).
- New pure function `ambientAllowed(ctx)` in `shared/ambient.ts`. Inputs: the facts in the table above. Output: boolean. No Node or DOM imports.
- The snapshot carries `ambient: { allowed: boolean; level: 'off' | 'occasionally' | 'playful' }`.
- The overlay's walking logic lives in `renderer/overlay/wander.ts` and uses `makeTween` from `motion.ts` with its own slow speed. It writes through the same `useGhostMotion` path, so the ghost has one source of position.

## 7. Data model

```ts
// shared/categories.ts (pure)
export type GroupId = 'hand' | 'productivity' | 'focus' | 'health' | 'shortcuts'
export const GROUP_OF: Readonly<Record<string, GroupId>>   // builtin id → group; missing = custom

// shared/nudge.ts, ProactiveSettings gains:
groups: Record<GroupId, boolean>        // default: hand, productivity on; others off
wander: 'off' | 'occasionally' | 'playful'   // default 'occasionally'
skipDetails: boolean                    // default false
```

- **Effective rule:** a tip can fire only if `on && groups[group] && recipe.enabled` (custom routines skip the group check). `allowNudge` gets one added early check; nothing else about gating changes.
- **Migration.** For someone with proactive already on: set `groups[g]` true for every group that has at least one enabled built-in tip. The set of tips that can fire is then exactly what it was. The migration never turns anything on that was off, and never turns anything off that was on (doc 11, section 6).
- **Pact version.** Bump `PACT_VERSION` only if the new sheet adds a signal the old pact did not cover. Shortcut tips read only Klip's own events, so it should not need a bump; confirm when the pact copy is written.
- **Validation.** `parseProactiveSettings` validates every new field and falls back to defaults, as it does today.
- **In memory only:** `focusUntil`, the pending reply, the `perch`.

## 8. Tests

Property-based (fast-check), per the project rules:
- A tip whose group is off never fires, whatever the recipe's own switch says.
- Migration: for any stored settings and any set of enabled built-ins, the set of tips that can fire before and after is equal.
- `ambientAllowed` is false whenever any of: a task runs, a nudge or approval shows, full screen, in a call, `focused`, a focus session, key-idle under 20 s, Wander off, Reduce Motion, or no sensing.
- Ghost state machine: with an active task and any event sequence, the ghost never gets a home destination before `task.ended`, `aborted` or `settle`; `perch` is null before the first target and after `settle`; abort still always lands in `aborted`.
- Bridge-style: `submitNudgeReply` with a missing, expired, wrong-id or oversize payload is rejected and starts nothing.

Unit tests:
- The Settings page renders from a fixture snapshot: collapsed groups show their promise; expanding one shows its tips; turning a group off disables its tips' switches.
- Recipe parser: `ask.placeholder` limits, and rejects `ask` on steps other than `task` and `glance`.
- Pact sheet: the lines shown match the groups switched on.

No test moves the real mouse or captures the real screen. The overlay motion is tested through the pure functions.

## 9. Build plan

| Phase | Ships | Main files | Done when |
|---|---|---|---|
| 1. Stay with the work | `perch`, the `destination()` change, settle behaviour | `shared/ghost-state.ts`, `renderer/overlay/Overlay.tsx` | Properties in section 8 pass; a captured run of the hero task shows no return trips between actions |
| 2. Groups | `GROUP_OF`, `groups` setting, migration, the new page, the first-run sheet, How often, Advanced | `shared/categories.ts`, `shared/nudge.ts`, `main/proactive/service.ts`, `panel/Proactive.tsx`, `panel/Routines.tsx` | Existing users see no change in what fires; a new user reaches "set up" in under 30 seconds |
| 3. Details box | `ask` on choices, reply mode in the quick bar, `submitNudgeReply`, copy-loop wording | `shared/recipes.ts`, `shared/builtin-recipes.ts`, `main/proactive/service.ts`, `main/windows.ts`, `renderer/quickbar/QuickBar.tsx`, `preload/index.ts`, `shared/ipc.ts` | Take over → type → Return runs the task with the text; Esc starts nothing |
| 4. Wander | `ambientAllowed`, snapshot field, walking, visits, the Advanced setting | `shared/ambient.ts`, `renderer/overlay/wander.ts`, `main/controller.ts` | Gate properties pass; a screen recording over a typing session shows no movement |
| 5. Focus session | `focusUntil`, Start focus, held bubbles, timer ring | `shared/nudge.ts`, `main/proactive/service.ts`, `panel/Proactive.tsx`, `renderer/overlay/Overlay.tsx` | A session holds other groups' tips and ends on time or on lid close |
| 6. Shortcut tips | The four tips of section 3.5, off by default | `shared/builtin-recipes.ts`, `main/controller.ts` (events), `shared/categories.ts` | Each retires after use; none fires for a shortcut already used |
| 7. Per-group sensing (optional) | Stop sampling signals no switched-on group needs | `main/proactive/sensor-host.ts`, `ghost-hands/sense.py` | A group off means its signal isn't read; pact copy matches |

Phase 1 is independent and fixes the most visible annoyance, so it can ship first.

## 10. Decisions to record in the HLD when each phase ships

- **Groups are fixed by Klip, not by routine text.** A model-proposed routine is always "Your routines", signal class inference, bubble. (Extends the trait rule.)
- **The quick bar doubles as the details box.** Focus moves only after a tap. The overlay stays non-focusable (D6 stands).
- **The ghost has a perch.** A working ghost stays at its last work position until the task ends and settles.
- **Wander is cosmetic and gated in main.** It never runs without sensing, and a change to its gate needs a property test.

## 11. Open questions

1. **"Shortcut tips".** Does it mean Klip's own shortcuts (section 3.5), or running macOS Shortcuts? The second already exists as a routine step ("Run a Shortcut"). If the first is too thin, drop the group from v1 rather than ship filler.
2. **Details box friction.** Always show it after Take over, or learn to skip it after three empty sends? The second is faster for repeat users; the first is simpler and more predictable. Proposal: always show it at first, add the skip switch.
3. **After a task.** Go home after the result line (proposed), or stay where the work ended until you move it or start the next task? Staying is less fidgety but can leave the ghost over content.
4. **Wander default.** Occasionally (proposed) or off until chosen? Off is the safe answer to "not distracting"; Occasionally is more alive. Worth a test with five people.
5. **Health: eye rest.** A 20-minute eye-rest tip is the most useful health tip, but at that interval it needs its own tight cap so it doesn't use up the day's budget. Wellbeing tips ride the same daily cap today.

## 12. Docs this changes

- `11-clippy-reborn.md`: sections 2 and 5.3 still say "two dismissals = a week". The code uses the ladder (1, 3, 7, 30 days). Section 7 lists the natural-pause gate as Planned; `pauseGate` in `shared/nudge.ts` already holds a tip until the user pauses typing (and drops it after 2 minutes).
- `09` and `10`: the settings screen description, and the "More" section of the LLD.
- The website's FAQ ("Two dismissals snooze a tip for a week") when the group page ships.

## 13. As built

Phases 1 to 6 are in. Where the build differs from the design above:

- **Quiet hours** stays one inline row (checkbox and two time inputs), not a sheet.
- **Group switches** are `ProactiveSettings.groups`; a tip runs only with the master, its group and its own switch on. Switching one tip on brings its group on with it, so the old Routines page still works.
- **Details box** reuses the quick bar (`DetailsBar` in `QuickBar.tsx`). It opens at the quick bar's usual spot, not beside the ghost, and has no mic button. It is a `task`/`glance` step field, `ask` (a placeholder), not a field on the choice. The "learn to skip after three empty sends" idea was not built; only the "Skip the details box" switch exists (open question 2 stands). Esc hides the quick bar, and any hide (Esc or a click elsewhere) counts as Not now. Whether macOS then returns the keyboard to the previous app has **not** been checked.
- **Wander** needs *input* idle of 20 seconds (keyboard, mouse or trackpad), not only key idle, so a moving mouse also stops it. There is no separate cursor-distance rule and no ghost-to-ghost visits. Needs Tips on, since that is what provides the sensing.
- **Focus session** holds other groups' bubbles and gives a drift comment about four minutes into a distracting site (three for the classifier, then one). It does not turn on Meeting quiet. The countdown shows as a "Focus · N min" caption on the agent, not a ring.
- **Shortcut tips**: three, not four (panel, hide agents, stop). There is no quick bar tip because the quick bar has no click route. They are `wellbeing` signals with no action, off by default, and the counts are kept in memory only (wiped with everything else), so the pact did not change.
- **Phase 7** (stop sensing signals no group needs) is not built.
- Not verified by running the full app: the app was already running on this Mac, so the Electron capture harness couldn't start a second copy. The Tips page was rendered on its own in headless Chrome with the app's real CSS and a mock snapshot instead; the overlay stroll, the quick bar box and the perch have unit and property tests but have not been seen on screen.

## 14. Breaks, welcome back and the health budget (D74)

Built, not seen on screen. Pure logic in `shared/wellbeing.ts` (fast-check tests), trigger kinds in `shared/recipes.ts`, budget in `shared/nudge.ts`, wiring in `main/proactive/service.ts`.

| Tip | Group | When | Bubble | Choices |
|---|---|---|---|---|
| **Break** (`builtin-break`) | Health | 50 minutes of continuous use: input with no gap of 5 minutes or more, and no lock or sleep. Once per stretch. | "50 minutes in. Stand up, look 20 feet away for 20 seconds?" | Done (starts the count again), In 10 min (the same offer 10 minutes later, not a timer bubble), × for Not now |
| **Welcome back** (`builtin-welcome-back`) | Productivity | The first input after 5 to 30 minutes with none, when the 10 minutes before were mostly (60%) work or agent apps, or focused, and covered at least 5 of those minutes. The offer stays open 2 minutes, so a typing pause and the classifier leaving "away" don't lose it. | "Welcome back. You were in Code, with an agent working. Pick up where you left off?" (the agent part only when one is working) | Go back (brings that app to the front with the existing open-app step), × for Not now |

- **Trigger kinds:** `{ on: 'break_due', afterMin: 20..180 }` and `{ on: 'returned' }`. Events: `{ type: 'break_due', minutes, offered }` once per new minute of use, and `{ type: 'returned', app, bundleId, awayMin }` on each sample while the offer is open. A routine of the user's own can use them, but never with a cooldown under the built-ins' (10 minutes for a break, 60 for welcome back), and a break routine still shows once per stretch. In a break routine a timer choice is a snooze; Settings says "Ask again in 10 minutes".
- **The app:** Go back is `open` with `bundleId: 'previous'`, filled in by main from the event; anywhere else that choice is dropped. A blocked app is never remembered. The name in the bubble is cleaned by `showName` and never reaches an agent.
- **Health budget:** health-group bubbles have their own limit, 4 a day (`HEALTH_PER_DAY`, `DurableCounters.health`), and don't count toward How often. How often at none still means none. Every other gate holds: a typing pause, meetings and calls, full screen, quiet hours (a break is a `wellbeing` signal), a focus session, study mode, Pause, and an agent waiting on the user (a break or welcome back gives way to it).
- **Defaults:** `DEFAULT_GROUPS` has Health and Focus on. Break, Welcome back and Doomscroll ship on, beside Agent finished, Agent needs you and Stuck, which already did. Proactive mode itself stays off behind the pact.
- **Migration:** saved settings keep their group switches (only a group missing from storage falls back to the default), so an existing user with Health off gets no break until they turn Health on (Break is already on inside it). A built-in the user never switched is not in the store, so it gets the new default; one they switched keeps its switch. Settings saved before groups existed get groups from their enabled tips, which now include Break and Doomscroll, so Health and Focus come on for them.
- **Settings → Assistant:** the tips list themselves in their groups (name and one line). The heading says "for all agents"; Health adds "Up to 4 a day, apart from How often."
- **Privacy and energy:** no new fact is read. Continuous use comes from the idle time and lock state already in each sample, and the look-back keeps only times, a work flag and the front app, in memory, wiped with everything else. No new timer: everything is computed when a sample arrives.
- **Not verified:** not run in the app or seen on screen; the snooze, the 45-second bubble and Go back on a real Mac. The focus-streak tip (off by default) still exists and overlaps Break if a user turns both on.

