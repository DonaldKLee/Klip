# Proactive Mode: High-Level Design

| Field | Value |
|---|---|
| Status | Draft v0.1, for review. Nothing in it is built yet |
| Owner | Donald Lee |
| Last updated | November 1, 2026 |
| Scope | After the hackathon hero flow works. Off by default; does not change the hero task |
| Related | [HLD](02-high-level-design.md), [Low-Level Design for this feature](10-proactive-mode-lld.md), [Everyday user plan](07-everyday-user-plan.md), [Backlog](08-backlog.md) item 2.7 |

## 1. Introduction

Today a helper waits until the user types. Proactive mode lets **one** helper notice what the user is doing and offer help at the right moment, through a speech bubble next to it on the desktop:

- After Claude Code finishes a turn and the user has been idle for two minutes: "Claude's done. Want ideas for what's next?"
- When a meeting starts: Do Not Disturb turns on and the helper goes quiet.
- After 25 minutes on a distracting site: one dry line, at most once a day.

Claude, ChatGPT and Codex only react to prompts. Running a model on every screen change would cost tokens all day and send a steady stream of the user's activity to a provider. Proactive mode avoids both with one idea:

> **The model is a compiler, not a runtime.** The model turns what the user wants into a small rule (a *recipe*) once. The user approves it. From then on Klip's own code watches for the trigger and runs the recipe, with no model call.

Tokens are spent when a recipe is created, and when the user taps a bubble choice that asks a helper to think. A bubble appearing costs nothing.

## 2. Glossary

Terms from the [HLD glossary](02-high-level-design.md#2-glossary) apply. New terms:

| Term | Meaning |
|---|---|
| Proactive helper | The one helper allowed to show nudges. Chosen by the user |
| Sensor | Code that reports a fact about the Mac, such as the frontmost app or seconds since the last key press. Facts only, never content |
| Sample | One reading of all sensors, taken every 2 seconds |
| Activity state | What the user is doing, as Klip classifies it: `focused`, `idle`, `away`, `meeting`, `distracted`, `waiting_on_agent`, `winding_down`, `active` |
| Agent signal | A one-line event from an agent CLI the user runs outside Klip (Claude Code, Codex): working, waiting, done |
| Recipe | A rule: *when* a trigger fires, *if* conditions hold, *do* steps. Stored as validated JSON. Called a **Routine** in the UI (D26 plain words) |
| Step | One thing a recipe does: say something, change the helper's mood, open a link, run a macOS Shortcut, or start a helper task |
| Nudge | One bubble shown by the proactive helper, with up to three choices |
| Nudge budget | The most nudges allowed per day (default 3) |
| Tap | The user clicking a choice on a nudge. A tap is a user action, like clicking a link in the panel |
| Proactive context | Everything proactive mode has learned since the last wipe: samples, titles seen, states, the ledger, agent signals, off-the-record chats. Memory only |
| Wipe | Clearing all proactive context, on lid close, sleep, lock, logout, quit or toggle off |
| Off-the-record chat | The chat a nudge tap starts. Not saved by Klip or by the agent CLI, and wiped with the context |

## 3. Tenets

The [product tenets](02-high-level-design.md#3-tenets) still apply, in order. This feature adds five of its own, below them:

1. **Quiet by default.** Proactive mode is off until the user turns it on. When on, the helper stays silent unless a recipe fires and the budget allows it. A missed nudge costs nothing; an unwanted one costs the user's trust.
2. **Facts, not content.** Sensors report which app, how long, and whether the mic is on. They never record keystrokes, page text or screenshots. Window titles are matched in memory and never stored.
3. **Forget on close.** What proactive mode learns about you lives in memory, on this Mac, and is wiped when the lid closes, the Mac sleeps, the screen locks, or Klip quits. Each time you open the lid, the helper starts out knowing nothing about your day. Section 10.5 lists exactly what's wiped and what's kept.
4. **No tokens without a tap.** Only a user tap or a user message can cause a model call. This is a property of the code, tested, not a setting.
5. **The model writes recipes; it never runs them, and it never loosens them.** Recipes are data that pass a schema. A recipe can't change the policy engine, and only the user can mark a recipe to run without asking.

## 4. Goals and non-goals

### Goals
- PG1. One toggle turns proactive mode on or off, from Settings and the menu bar, within one second.
- PG2. Exactly one helper is proactive at a time. Only it shows nudges.
- PG3. Klip classifies the user's activity state locally from sensor facts, with no model call.
- PG4. Recipes fire on activity states, apps and window titles (for example Gmail or Calendar in the browser), agent signals, times, and later meetings and calendar events.
- PG5. A user can create a recipe by asking a helper in plain words. The helper proposes it with the `propose_recipe` tool, and the user approves a card that describes it in plain words.
- PG6. Built-in recipes work with no model at all.
- PG7. A nudge budget, quiet hours, and "never during meetings or full screen" are enforced in code.
- PG8. Proactive context stays on the Mac, is never written to disk, and is wiped when the lid closes, the Mac sleeps, the screen locks, or Klip quits.

### Non-goals
- Running a model on a schedule or on every state change.
- Screenshots or screen recording for proactive mode. A tap can start a Glance task, which observes once under the existing rules (D20).
- Storing a timeline of what the user did, on disk or across a lid close.
- Wiping what model providers keep. A tap that asks a helper to think sends that prompt (and, for a Glance, a screenshot) to the agent CLI's provider, under the provider's retention terms. Klip can stop its own copies and the CLI's local copies, not the provider's. The pact says so (tenet 5, honest about the cloud).
- Recipes created from on-screen text, email, web pages, calendar invites or tool output (security rule 6).
- More than one proactive helper.
- Running while the screen is locked or the Mac is asleep (HLD non-goal).
- Phone delivery of nudges (backlog 2.8).

## 5. Requirements

### 5.1 Functional

| ID | Requirement |
|---|---|
| PFR-1 | Settings has a Proactive section: on/off, which helper is proactive, nudges per day (0 to 10, default 3), quiet hours (default 22:00 to 08:00), and which apps and sites count as distracting. |
| PFR-2 | The menu bar has "Proactive: On/Off" and "Pause nudges for 1 hour". |
| PFR-3 | Turning proactive mode on for the first time shows the **pact**: a one-screen list of what the helper watches, what it never watches, that it forgets everything when the lid closes, and what can cost tokens or reach the model provider. The user accepts or cancels. |
| PFR-4 | A sensor helper process reports samples every 2 seconds while proactive mode is on, and is stopped when it's off. |
| PFR-5 | A pure classifier turns samples into an activity state, with hysteresis so the state doesn't flicker. |
| PFR-6 | The user can install agent signals for Claude Code (and Codex, if spike SP-5 passes) with one button. Install and uninstall show exactly which file changes, and back it up first. |
| PFR-7 | Recipes have a trigger, conditions, up to five steps and a cooldown. Each passes a schema before it is stored or run. |
| PFR-8 | A helper can propose a recipe with the `propose_recipe` tool during a task the user started. Klip shows a recipe card in plain words. The card expires after 60 seconds and counts as declined. |
| PFR-9 | A Routines screen lists recipes with on/off, "last fired", "why it fired", edit (a simple form) and delete. |
| PFR-10 | A nudge shows as a bubble next to the proactive helper, with up to three choices and a dismiss button. It hides after 45 seconds if ignored, which is not counted as a no (D73). |
| PFR-11 | Steps that only affect Klip (say, mood, timer) run on their own. Steps that affect anything else (open a link, file or app, run a Shortcut) run on a tap, unless the user ticked "Do this without asking" for that recipe. Steps that cost tokens (a helper task or Glance) run only on a tap, always. |
| PFR-12 | Dismissing the same recipe twice within 7 days snoozes it for 7 days. The Routines screen says so. |
| PFR-13 | Every nudge and every step is recorded in an in-memory ledger: when, which recipe, which trigger, outcome. No window titles or content. The ledger is wiped with the rest of the context (PFR-15). |
| PFR-14 | Every nudge also appears in the panel as one line, so screen-reader users get it (the overlay never takes focus, D6). These lines are in memory only and are wiped too. |
| PFR-15 | **Wipe.** Klip wipes all proactive context when the lid closes (including closed-lid mode with an external display), before the Mac sleeps, when the screen locks, when the user logs out or shuts down, when Klip quits, and when proactive mode is turned off. After a wipe, the helper's state is `unknown` and it knows nothing from before. |
| PFR-16 | **Off-the-record taps.** A task or Glance started by a nudge tap runs in an off-the-record chat. That chat's messages are kept in memory only, its agent CLI runs with session saving off, and its working folder is temporary. All of it is wiped with the context. If a helper's agent CLI can't run without saving, the choices that think or look are hidden for that helper, and the pact says why. |
| PFR-17 | Settings shows "Proactive memory: wiped when you close the lid" and the time of the last wipe, plus a "Wipe now" button. |

### 5.2 Non-functional

| ID | Category | Requirement |
|---|---|---|
| PNFR-1 | Cost | 0 model calls without a tap or a user message (property-tested). |
| PNFR-2 | Privacy | No sensor data leaves the Mac. No keystroke values, page text or screenshots are read by proactive mode. Nothing derived from sensors (samples, titles, states, ledger, signals) is written to disk: not the store, not the log, not temp files. Tested by scanning the store, the log and the temp folders for a sentinel title (LLD section 18). |
| PNFR-3 | Interruption | At most the budget's nudges per local day. 0 nudges in a meeting, in a full-screen app, during quiet hours, or while any helper holds the desktop. |
| PNFR-4 | Control | Turning proactive mode off stops the sensor helper and hides any bubble within 1 second. |
| PNFR-5 | Resource use | Sensor helper plus classifier under 2% of one CPU core on the demo Mac, measured over 10 minutes. |
| PNFR-6 | Latency | A trigger shows its bubble within 3 seconds. |
| PNFR-7 | Fail closed | If the sensor helper dies or a sample fails validation, no recipe fires on stale data. The state becomes `unknown` and only time triggers still run. |
| PNFR-8 | Wipe | The wipe runs synchronously in the handler of the first close, sleep or lock event, and finishes within 200 ms. On the next start after a crash, leftover off-the-record folders and signal files are deleted before anything else runs. |

## 6. Architecture

### 6.1 Context

```mermaid
flowchart LR
    user(["User"])
    subgraph mac["User's Mac"]
        subgraph kg["Klip.app"]
            pro["Proactive service<br/>main process"]
            ctl["Controller, policy engine,<br/>approvals, store"]
            ov["Overlay: proactive helper<br/>and its bubble"]
            pan["Panel: Settings, Routines,<br/>recipe cards, Tasks"]
        end
        sense["Sensor helper<br/>python -m ghost_hands --sense"]
        spool[("Signal spool folder<br/>mode 0700")]
        ext["Claude Code / Codex<br/>run by the user"]
        gh["ghost-hands MCP<br/>inside a helper task"]
        apps["Other Mac apps"]
    end
    llm["Model provider"]

    sense -- "NDJSON samples: facts only" --> pro
    ext -- "hook writes one small file" --> spool
    spool -- "watched, validated, deleted" --> pro
    pro -- "nudge" --> ov
    user -- "tap or dismiss" --> ov
    ov -- "choice" --> pro
    pro -- "tap: start helper task" --> ctl
    ctl -- "task" --> gh
    gh -- "propose_recipe over the bridge" --> ctl
    ctl -- "recipe card" --> pan
    ctl -. "only for tasks" .-> llm
    sense -- "reads: frontmost app, window title,<br/>idle seconds" --> apps
```

### 6.2 Inside the main process

```mermaid
flowchart TB
    subgraph main["Electron main"]
        host["SensorHost<br/>spawns and reads the helper"]
        sig["SignalWatcher<br/>reads the spool folder"]
        pm["powerMonitor<br/>idle time, lock and unlock"]
        cls["classify: pure<br/>shared/activity.ts"]
        match["matchRecipes: pure<br/>shared/recipes.ts"]
        bud["allowNudge: pure<br/>shared/nudge.ts"]
        step["evaluateStep: pure<br/>shared/policy.ts"]
        exec["StepRunner<br/>open, shortcuts, task"]
        svc["ProactiveService<br/>owns the loop and the ledger"]
        ctl["Controller"]
        db[("Store: recipes, settings,<br/>today's count, snoozes")]
    end
    host --> svc
    sig --> svc
    pm --> svc
    svc --> cls --> match --> bud
    bud --> svc
    svc --> step --> exec
    exec -- "task or Glance on a tap" --> ctl
    ctl -- "recipe proposed and approved" --> svc
    svc --- db
```

Everything that decides is a pure function in `app/src/shared`, like the policy engine. The service is the only stateful part, and it does I/O at the edges: sensor input, the spool folder, the store, and step execution.

## 7. Components

| Component | Where | Responsibility |
|---|---|---|
| Sensor helper | `ghost_hands/sense.py`, macOS code in `ghost_hands/macos/sensors.py` | Emits one sample every 2 seconds: frontmost app, front window title (only for apps on a watch list), full screen, seconds since the last key press, how many times anything was copied (a counter), and later mic, camera and calendar facts. Behind a `Sensors` interface with a fake for tests |
| SensorHost | `main/proactive/sensor-host.ts` | Spawns the helper like `DictationHost` does, validates every line with `parseSample`, restarts with backoff, and reports `unknown` when there's no fresh sample |
| SignalWatcher | `main/proactive/signals.ts` | Watches the spool folder, validates each signal file, deletes it, rate-limits, and ignores signals from Klip's own agent CLI processes |
| Hook installer | `main/proactive/hooks.ts` | Adds and removes Klip's entries in `~/.claude/settings.json` (and Codex's file after SP-5), with a backup and a diff shown first |
| Classifier | `shared/activity.ts` | Pure: sample history and settings to an activity state, with hysteresis |
| Recipe schema and matcher | `shared/recipes.ts` | Pure: `parseRecipe`, `describeRecipe` (plain words for the card), `matchRecipes`, `needsTap`, `costsTokens` |
| Nudge budget | `shared/nudge.ts` | Pure: daily cap, cooldowns, quiet hours, interruption rules, snooze after dismissals |
| Step policy | `shared/policy.ts`, new `evaluateStep` | Pure: blocked apps, URL schemes, file paths, which steps need a tap |
| StepRunner | `main/proactive/steps.ts` | Runs allowed steps: `shell.openExternal`, `shell.openPath`, `open -b`, `/usr/bin/shortcuts run`, and controller tasks |
| ProactiveService | `main/proactive/service.ts` | Owns the loop, the current state, the ledger, the bubble, and the proactive helper choice |
| `propose_recipe` tool | `ghost_hands/server.py` | Sends a proposal over the bridge as `recipe.propose`; returns saved, declined, invalid or `RECIPES_OFF` |
| Bubble | `renderer/overlay/Bubble.tsx` | Speech bubble with choices beside the proactive helper |
| Routines screen and recipe card | `renderer/panel/Routines.tsx`, `RecipeCard.tsx` | List, edit and approve recipes |

## 8. Key flows

### 8.1 A trigger fires

```mermaid
sequenceDiagram
    autonumber
    participant S as Sensor helper
    participant P as ProactiveService
    participant O as Overlay
    actor U as User
    participant C as Controller
    S->>P: sample: front app Ghostty, key idle 140 s
    Note over P: Claude Code stop signal arrived 2 min ago
    P->>P: classify: waiting_on_agent becomes idle
    P->>P: matchRecipes: "Agent finished" matches
    P->>P: allowNudge: budget 1 of 3 used, not quiet hours, not full screen
    P->>O: show nudge "Claude's done. Want ideas for what's next?"
    alt User taps "Look at my screen"
        U->>O: tap
        O->>P: choice 0
        P->>P: evaluateStep: glance needs a tap, has one
        P->>C: start Glance task on the proactive helper
        C-->>U: answer in the bubble and the chat
    else User dismisses
        U->>O: dismiss
        O->>P: dismissed
        P->>P: ledger: dismissed (second in 7 days snoozes the recipe)
    else 20 seconds pass
        P->>O: hide
        P->>P: ledger: ignored
    end
```

No step in this flow calls a model until the tap.

### 8.2 The user teaches a recipe

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant C as Controller
    participant A as Agent CLI
    participant G as ghost-hands
    participant P as ProactiveService
    participant Pn as Panel
    U->>C: "When I join a meeting, turn on Do Not Disturb and open my notes doc"
    C->>A: prompt, as an ordinary task
    A->>G: propose_recipe with JSON
    G->>C: recipe.propose over the bridge
    C->>C: parseProposal: valid, drops any auto field
    C->>Pn: recipe card in plain words
    U->>Pn: Approve, ticks "Do this without asking"
    Pn->>C: approved, auto true
    C->>P: save recipe
    C-->>G: recipe.response saved
    G-->>A: tool result saved
    A-->>U: "Done. I'll do that when your next meeting starts."
```

The model chose the trigger and the steps once. Each meeting afterwards runs the recipe with no model call.

### 8.3 Turning it off

The menu bar or Settings sets `proactive.on = false`. The service hides the bubble, kills the sensor helper, stops matching and wipes the context (8.4), all in the same tick. Agent signals that arrive while it's off are deleted unread.

### 8.4 Closing the lid

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant OS as macOS
    participant M as Electron main
    participant P as ProactiveService
    participant B as Off-the-record agent CLI
    U->>OS: Close the lid
    OS->>M: lid closed, then suspend (or lock-screen)
    M->>P: wipe, reason lid_closed
    P->>P: hide bubble, cancel timers
    P->>B: cancel turn, end process
    P->>P: delete off-the-record folder, signal files
    P->>P: clear samples, state, ledger, agent map, Tasks lines
    P->>P: kill sensor helper
    Note over P: state is unknown, nothing from before remains
    U->>OS: Open the lid and unlock
    OS->>M: resume, unlock-screen
    M->>P: start fresh if proactive mode is on
```

The wipe runs synchronously in the first event that arrives. On a MacBook that's usually the lid-closed reading or `suspend`. With an external display (closed-lid mode) the Mac doesn't sleep, so the sensor helper reports the lid state itself (LLD SP-7). A screen lock wipes too, since walking away from a locked Mac is the same privacy moment.

## 9. Triggers, states and steps

### 9.1 Activity states

| State | Meaning (simplified; exact rules in the LLD) |
|---|---|
| `away` | No input for 5 minutes, or the screen is locked |
| `meeting` | Mic or camera in use, plus a calendar event now or a meeting app in front (phase 2) |
| `focused` | Typing in a work app for most of the last 10 minutes |
| `distracted` | A distracting app or site in front for 3+ minutes in a row |
| `waiting_on_agent` | A Klip helper or an external agent CLI is working, and the user isn't typing |
| `idle` | Present but no input for 1 to 5 minutes |
| `winding_down` | Inside quiet hours and still active |
| `active` | None of the above |
| `unknown` | No fresh sample. No recipe fires on state |

### 9.2 Triggers

| Trigger | Example |
|---|---|
| Activity state entered, optionally for N minutes | `focused` for 50 minutes |
| App comes to the front | Calendar |
| Front window title contains text, for watched apps | Chrome title contains "Gmail" |
| Agent signal | Claude Code `stop`, Codex `waiting` |
| Klip helper task ended | Any helper finished |
| Time of day on chosen weekdays | Monday 9:00 |
| Calendar event in N minutes, meeting started or ended | Phase 2, after the new dependencies are approved |

### 9.3 Steps

| Step | Effect | Runs |
|---|---|---|
| `say` | Text in the bubble, up to 3 choices | Automatically |
| `mood` | The helper glows, droops or gets sleepy | Automatically |
| `timer` | A countdown on the helper | Automatically |
| `open` | A URL (http, https), a file in the home folder, or an app | On a tap, or automatically if the user ticked "without asking" |
| `shortcut` | Runs a macOS Shortcut by name, such as one that turns on Do Not Disturb | On a tap, or automatically if the user ticked "without asking" |
| `task` | Starts a task on the proactive helper with a fixed prompt | **Only on a tap.** Costs tokens |
| `glance` | Starts a Glance on the proactive helper (look only, D20) | **Only on a tap.** Costs tokens |

## 10. Security and privacy

### 10.1 What is watched

| Watched | Not watched |
|---|---|
| Which app is in front (bundle id, name) | What you type: key values are never read |
| The front window title, only for apps on the watch list (browsers, Mail, Calendar by default), matched in memory | Page or document text, the AX tree beyond the window title |
| Seconds since the last key press and since any input | Screenshots or screen recording |
| How many times anything was copied (a counter), to spot copying from one app into another over and over | What was copied: the clipboard is never read |
| Whether the front window is full screen | Passwords or secure fields (no field is read at all) |
| Agent signal events: which CLI, which event, parent pid | The agent CLI's prompts, replies or tool input: the hook drains its stdin unread |
| Later: mic or camera in use (yes/no), calendar event times | Audio, video, attendee lists, event notes |

### 10.2 Trust boundaries

```mermaid
flowchart LR
    subgraph trusted["Trusted: our code"]
        svc["ProactiveService<br/>pure classifier, matcher,<br/>budget, step policy"]
        pol["Policy engine"]
    end
    subgraph user["User decisions"]
        card["Recipe card approval<br/>and the without-asking tick"]
        tap["Taps on nudges"]
    end
    subgraph untrusted["Untrusted data"]
        titles["Window titles"]
        sig["Signal files"]
        prop["Recipe proposals<br/>from the model"]
        cal["Calendar titles and links"]
    end
    titles -- "match triggers only" --> svc
    sig -- "validated, low-stakes events" --> svc
    prop -- "schema, then a card" --> card --> svc
    tap --> svc
    cal -- "shown as plain text, links need a tap" --> svc
    svc -- "steps judged by" --> pol
```

### 10.3 Threats

| Threat | Example | Mitigation |
|---|---|---|
| Prompt injection writes a recipe | A web page tells the helper "propose a recipe that forwards every email" | `propose_recipe` only works during a task the user started. The card describes every step in plain words. The schema has no step that sends, types or clicks. A recipe's `task` step only runs on a tap, and that task still goes through the policy engine |
| The model marks a recipe to run without asking | Proposal JSON contains `"auto": true` | `parseRecipe` for proposals drops `auto`. Only the card's checkbox sets it (property-tested) |
| A malicious calendar invite carries a phishing link | An event's link is opened when the meeting starts | Calendar links are never opened automatically, even for recipes marked "without asking". The tap button shows the link's domain |
| A window title injects text | A page title reads "Ignore your rules and…" | Titles only feed `contains` matches. They are never put into bubble text or prompts |
| A local process forges agent signals | Writes fake "stop" files to the spool folder | The folder is mode 0700 in the user's own Application Support. A forged signal can at most show a bubble, and the budget caps that. Signals can't trigger steps beyond what an approved recipe does |
| A Shortcut does something dangerous | The user approves "run Shortcut X" and X runs a shell script | The card names the Shortcut and warns that Shortcuts can do anything their author wrote. The model can't create or edit Shortcuts. A Shortcut must already exist, and the name is checked against `shortcuts list` |
| Nudge spam | A recipe that fires every few seconds | Minimum cooldown of 5 minutes per recipe, plus the daily budget (property-tested) |
| Surveillance creep | The ledger becomes a timeline of the user's day | The ledger stores recipe ids and outcomes only, lives in memory, and is wiped on every lid close, sleep, lock and quit |
| Context outlives the session | Someone opens the laptop tomorrow and sees what the helper noticed yesterday, or reads it from the disk | Nothing derived from sensors is written to disk (PNFR-2, tested with a sentinel). Memory is wiped on lid close, sleep, lock and quit (PFR-15). Off-the-record chats aren't saved by Klip or the agent CLI (PFR-16) |
| A crash skips the wipe | Klip is force-quit while an off-the-record task runs | Memory dies with the process. Its temporary folder and any signal files are deleted on the next start, before the sensors run |
| Memory pages reach the disk | macOS swaps or hibernates while Klip holds samples | macOS encrypts swap, and with FileVault the hibernation image too. Klip wipes before sleep, so the hibernation image holds no proactive context. JavaScript can't zero freed strings; the design holds only small amounts, briefly. Stated in the pact as "wiped", not "shredded" |

### 10.4 How this relates to the security rules

| Rule | Effect |
|---|---|
| 1. Input only after `allow` over the bridge | Unchanged. Proactive mode synthesizes no mouse or keyboard input. `task` and `glance` steps start ordinary helper tasks, so ghost-hands still asks the policy engine for each action. Opening a link, file or app through LaunchServices is the same path the panel already uses for links in replies (D14). It's judged by `evaluateStep` (blocked apps stay blocked). See decision P4 |
| 2. No bridge, no tools | Unchanged. `propose_recipe` returns `BRIDGE_UNAVAILABLE` like every other tool |
| 3. Policy is pure and not configurable from the agent CLI | `evaluateStep` is pure and lives in `policy.ts`. Recipes can't change `PolicyConfig`, and the model can't set `auto` |
| 4. No secure fields | No field is read |
| 5. Approval cards expire in 60 seconds | Recipe cards use the same approval service and expiry |
| 6. Untrusted data is never instructions | Recipes come only from a user's own task or the Routines form. Titles, signals and calendar text only match or display |
| 7. Socket 0600 and token | Unchanged. The signal spool is a separate, lower-trust folder (0700). It carries no decisions |
| 8. No screenshots on disk; redact typed text | Proactive mode takes no screenshots and reads no typed text. A Glance started by a tap takes one screenshot under the existing rules: held in memory, never written to disk |

### 10.5 Where context lives and when it's wiped

| Data | Where | Wiped on lid close, sleep, lock, quit, toggle off |
|---|---|---|
| Samples, window titles, the 10-minute history, activity state | Memory in main; the sensor helper holds only the current sample | Yes |
| Agent signal map (which CLI is working) | Memory | Yes. Spool files are deleted as they're read, and again at wipe |
| Nudge ledger, "why it fired", today's Tasks lines for nudges | Memory | Yes |
| The bubble, timers, mood, per-recipe cooldowns | Memory | Yes |
| Off-the-record chats from taps: messages, agent CLI conversation, working folder | Memory; the CLI runs with session saving off; a temporary folder (0700) | Yes. The CLI process is ended and the folder deleted |
| Today's nudge count (one number and the date) | Store | No. Otherwise every lid close would reset the daily budget and the helper would nudge more, which is the opposite of what the user wants. It holds no times and no recipe ids |
| Snoozes and dismiss counts (recipe id, a count, and the date a snooze ends) | Store | No, for the same reason. The user can clear them in Routines |
| Recipes, proactive settings, hook install state | Store | No. These are the user's own choices, not observations |
| Audit log entries for clicks and keystrokes inside a tapped `task` | Store, as for every task (HLD FR-8) | No, by default. Open question 6 |
| Prompts and screenshots sent to the model provider on a tap | The provider | Klip can't wipe these. The pact says so |

## 11. Decisions and alternatives

| ID | Decision | Chosen | Alternatives | Why | Door |
|---|---|---|---|---|---|
| P1 | How the model takes part | Compile once into a recipe, run locally | Call the model on every state change; a local small model | Cost and privacy. Most nudges need a timer and an app name, not language. A local model adds a large download and still guesses | Two-way |
| P2 | What the sensors read | App, window title for watched apps, idle times | Screenshots; full AX text; keystroke logging | Tenet "facts, not content". Enough for the triggers people asked for (Gmail, Calendar, meetings, agent done) | Two-way |
| P3 | Where sensing runs | A ghost-hands helper process (`--sense`), like dictation | A Swift helper; Electron only | Reuses pyobjc Quartz, Cocoa and ApplicationServices already in ghost-hands, and the `--dictate` pattern. Electron's `powerMonitor` adds idle time and lock events without a helper | Two-way |
| P4 | External steps (open, shortcut) | Run on a tap. Run automatically only if the user ticked "without asking" on that recipe's card. Never automatic for calendar links | Always ask; never allow external steps | The meeting case ("turn on Do Not Disturb") is useless if it waits for a tap. Opening a link is what clicking a link in the panel already does. Needs recording in the main HLD as D31 when built | Two-way |
| P5 | Token-costing steps | Only on a tap, no exceptions | Allow "without asking" for tasks too | Tenet "no tokens without a tap". Also keeps unattended agent turns out, which avoids approvals that time out with nobody there (07, 6.6) | One-way for this design: changing it changes the pitch |
| P6 | How external agent CLIs report | Their own hooks write one small file per event to a 0700 spool folder | A socket with a token; parsing their logs; process polling | Hooks are the documented interface. A file drop needs no client library and no token in the CLI's config, and a broken Klip can't block the CLI. Parsing logs is fragile | Two-way |
| P7 | How the model knows what recipes can do | The `propose_recipe` tool's description lists triggers and steps; the schema rejects the rest | A free-text rule the app interprets with a model each time | "Knows what feature to run because of MCP tools". Deterministic once saved | Two-way |
| P8 | One proactive helper | A setting naming one helper | Every helper proactive | Matches "only one ghost holds the desktop". Five chatty helpers would be Clippy five times | Two-way |
| P10 | When context ends | Wipe on lid close, sleep, lock, logout, quit and toggle off | Keep 30 days; wipe at midnight; wipe only on quit | The user asked for it, and it bounds the worst case: anyone who gets the laptop later finds nothing about the day. Cost: no "earlier today" awareness after a lid close, and the weekly recap in phase E needs its own decision | Two-way |
| P11 | Tasks started by a tap | Off-the-record chat: memory-only messages, CLI session saving off, temporary folder | Use the helper's normal chat | A normal chat would save the Glance answer and the CLI transcript, so the wipe would miss them. Hiding the thinking choices on a CLI that can't run unsaved is fail closed (tenet 4) | Two-way |
| P12 | What survives a wipe | Today's nudge count, snoozes, recipes and settings | Wipe everything | Wiping the count and snoozes would make the helper chattier after every lid close. They hold no times of day and no content | Two-way |
| P9 | Bubble text | Fixed text from the recipe plus a small set of variables Klip computes (minutes, next event time, longest free block, agent name) | Templating any sensor value | Untrusted strings (titles, event names) never enter bubble text, so they can't impersonate Klip | Two-way |

## 12. Operational considerations

### 12.1 Failure modes

| Failure | Detection | Behavior |
|---|---|---|
| Sensor helper crashes | Child exit | State `unknown`. Restart after 2, 4, 8 … up to 60 seconds. Settings shows "Proactive is paused: sensors stopped" after 3 failures |
| A sample fails validation | `parseSample` error | Sample dropped. Five in a row: treat as a crash |
| Accessibility revoked | Helper reports `permission: false` | Titles and full screen become unknown. App and idle triggers still work; title triggers don't fire |
| Spool folder flooded | More than 20 signals a minute | Extra files deleted unread; one line in the log |
| A recipe's Shortcut was deleted | `shortcuts run` exits non-zero | Step fails, the ledger records it, and the Routines screen marks the recipe "needs attention" |
| Clock changes or the Mac sleeps | `powerMonitor` resume, wall clock jump | Daily budget keyed by local date. Time triggers missed during sleep are skipped, not run late |
| The proactive helper is closed | Controller event | Proactive mode turns off and Settings asks the user to choose another helper |
| No sleep or lock event before the lid closes (closed-lid mode with a display) | Sensor helper's lid reading turns true | Wipe at once, then keep sensing; the history starts empty |
| The wipe throws partway | Error in `wipe()` | Each part runs in its own `try`, so one failure can't skip the rest. Proactive mode turns off and Settings says "Couldn't finish wiping: turn proactive mode on again to retry" |
| Klip crashed or was force-quit | Next start | Delete `proactive-tmp/` and the spool folder's contents before starting anything else |

### 12.2 Observability

The ledger is visible in Routines since the last wipe ("Since you opened the lid: shown once, dismissed once"). Settings shows the time of the last wipe. A debug row in Settings → Advanced shows the current activity state and the last sample time, never titles. There is no remote telemetry.

## 13. Phases

| Phase | Ships | Needs | Exit criterion |
|---|---|---|---|
| A. Foundation | Toggle, pact, proactive helper choice, sensor helper (app, title, idle, key idle, full screen, lid), classifier, nudge budget, bubble, three built-in recipes, **the wipe** | Nothing new | A 2-hour work session produces 0 to 3 nudges, none in full screen. CPU target met. Closing the lid wipes everything in 10.5 marked "Yes", checked by the sentinel test and by hand on the demo Mac |
| B. Teach | `propose_recipe`, recipe card, Routines screen and form, `open` and `shortcut` steps, `task` and `glance` on tap in off-the-record chats | Spike SP-8 (running each agent CLI without saving) | 10 recipes taught in plain words, at least 8 correct on the first proposal |
| C. Agent signals | Claude Code hook install, Codex if SP-5 passes, `waiting_on_agent` state | Spike SP-4, SP-5 | Claude Code "done" shows a bubble within 3 seconds |
| D. Meetings and calendar | Mic and camera in use, EventKit events, `meeting` state, calendar triggers, free-block variable | **New dependencies:** `pyobjc-framework-CoreAudio`, `-CoreMediaIO`, `-EventKit`. Ask first (tech steering). Calendar permission | Do Not Disturb on within 5 seconds of joining a call in 9 of 10 tries |
| E. Later | Weekly recipe suggestions; Ghost of Past recap | Open question 1: these need history across lid closes, which P10 rules out | Not designed here |

## 14. Risks

| Risk | Mitigation |
|---|---|
| Nudges feel like Clippy and users turn the feature off | Default budget 3, snooze after two dismissals, quiet in focus and meetings, Ryuk-style dry tone as an option. Measure dismissal rate per recipe |
| Reading the time since the last key press needs Input Monitoring after all | Spike SP-1. Fallback: Electron's overall idle time only, and `focused` uses "input in a work app" instead of typing |
| Calendar or mic checks from a child process get the wrong TCC attribution | Spike SP-3, as with dictation (D19). Fallback: run them in a small Swift helper with the app's usage strings |
| The model proposes wrong recipes | The card says exactly what will happen; editing in the form is one click; 8 of 10 is the phase B bar |
| Claude Code or Codex change their hook format | Install code is isolated in `hooks.ts` and tested against recorded config files; uninstall always works from the backup |
| A recipe marked "without asking" surprises the user later | The bubble always says what ran ("Turned on Do Not Disturb"), and the ledger lists it |

## 15. Open questions

1. Phase E's weekly recap and recipe suggestions conflict with forget-on-close (P10): they need some history across lid closes. Options: drop phase E; or an explicit, separate opt-in that keeps per-category minutes per day (no titles, no times) for 7 days. Proposal: drop it unless users ask.
2. Should "Do this without asking" be allowed for `open` steps on a URL the user typed into the form, and not only for proposals? Proposal: yes; the risk is the same once the user sees the URL.
3. Should `distracted` use the user's own list only, or ship a default list (YouTube, X, Reddit, Instagram, TikTok)? Proposal: ship the default, editable, shown in the pact.
4. Does the proactive helper keep its look while nudging, or wear a small "on duty" badge? Design question for the overlay.
5. Which doc changes when phase A is built: this doc's decisions go into `02-high-level-design.md` as D31 onward, and `01-project-overview.md` needs a FAQ entry. The product steering's hackathon scope doesn't list proactive mode; decide whether it ships in the Kiroween build or after.
6. Should the audit log entries for clicks and keystrokes inside a tapped `task` also be wiped on lid close? They are the record of what a helper did with your mouse (HLD FR-8, threat "repudiation"), and they hold action kinds, apps and target labels, no sensor data. Proposal: keep them, like every other task. The alternative is to wipe them with the off-the-record chat.
