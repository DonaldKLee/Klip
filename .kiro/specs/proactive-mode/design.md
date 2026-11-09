# Design Document

## Overview

Proactive mode already decides *whether* a routine may fire. This design adds three things around that decision:

1. **How loud it may be.** Each routine gets a signal class and an attention level, so most signals end as an ambient cue.
2. **When it may appear.** A pause gate holds a nudge until the user stops typing, and preference memory backs off when they don't respond.
3. **What the agent sees after a tap.** A structured read returns the window's text from the AX tree, so a screenshot becomes the fallback.

The rule behind all three: **detection stays local and content-free, and content is read only after the user asks.** Sensors keep reporting facts. Page text enters the picture only after a tap or a message, the same moment a screenshot does today.

### What exists, and what this design changes

| Area | Today | Change |
|---|---|---|
| Gate | `allowNudge` in `app/src/shared/nudge.ts`: pause state, meeting, full screen, quiet hours, budget, cooldown, snooze | Add class, attention level, grace period and ladder. Narrow the full-screen exception to routines about distracting sites, which the user must turn on. It came from a real case: a video playing full screen is when Doomscroll is for |
| Back-off | Two dismissals snooze a routine for 7 days | Replace with the ladder from `docs/11-clippy-reborn.md` section 5.3 |
| Defaults | Agent finished, Copying by hand, Focus streak and Doomscroll ship on | Focus streak and Doomscroll are Wellbeing, so they ship off |
| Agent `waiting` | The hook, signal and trigger exist, but no built-in routine uses them | Add "Agent needs you" |
| Stuck | Fires after 3 idle minutes, which also matches walking away | Require input without typing (Requirement 8) |
| Looking | `observe_screen` returns a screenshot and clickable elements. `include_screenshot=False` returns no page text, because `elements()` keeps only `ACTIONABLE_ROLES` | Add a text reader and make it the first step |

## Architecture

```mermaid
flowchart TD
    sense["Sensors: facts only<br/>app, idle, mic, camera, copies, focus role"] --> classify["Classifier: activity state"]
    hooks["Agent and shell hooks"] --> events["Trigger events"]
    classify --> events
    usage["Usage reports"] --> events
    events --> match["Routine matcher"]
    match --> gate{"allowNudge<br/>class, level, budget,<br/>ladder, bad times"}
    gate -- "ambient" --> cue["Ambient cue"]
    gate -- "bubble" --> pause{"Pause gate"}
    pause -- "held up to 120 s" --> pause
    pause -- "pause started" --> bubble["Nudge bubble"]
    bubble -- "reaction" --> prefs[("Preference memory<br/>reactions only")]
    prefs --> gate
    bubble -- "tap" --> task["Off-the-record task<br/>at least Ask before important steps"]
    task --> read["Structured read<br/>observe, policy checked"]
    read -- "partial" --> shot["Screenshot"]
```

Everything left of the tap runs locally and costs no tokens. Nothing left of the tap reads content.

## Components and Interfaces

### Signal class and attention level

`Recipe` gains two optional fields. User routines default to Inference and bubble.

```ts
type SignalClass = 'fact' | 'inference' | 'wellbeing'
type Attention = 'silent' | 'ambient' | 'bubble'
```

| Routine | Class | Attention | Ships | Note |
|---|---|---|---|---|
| Agent needs you (new) | Fact | Ambient, then bubble after 2 minutes | On | Claude Code only until Codex has a `waiting` signal |
| Agent finished | Fact | Bubble until task 6.2, then ambient first | On | The bubble text stays a fact, with "Look at my screen" as a choice |
| Meeting soon | Fact | Bubble | Turns on with the calendar setting, unless the user already decided | |
| Meeting quiet | Fact | Silent | Off | A mood only |
| Limit running out (new) | Fact | Ambient, bubble if an agent is working | On | Uses existing usage reports |
| Copying by hand | Inference | Bubble | On | The hero task |
| Long form (new) | Inference | Bubble | Off | On after the spike passes |
| Stuck | Inference | Bubble | Off | New trigger |
| Same command failing (new) | Fact | Bubble | Off | Needs the shell hook |
| Inbox | Inference | Bubble | Off | |
| Focus streak, Wind down | Wellbeing | Ambient | Off | |
| Doomscroll, Agent still going | Wellbeing | Bubble | Off | Doomscroll's "Even I'm bored" is rewritten (Requirement 13) |

Class and level are looked up by routine id in `builtin-recipes.ts`, not stored on the routine. A proposal gets a fresh id, so a model can never claim its routine is a Fact.

Existing users keep any switch they changed. Routines they never touched take the new defaults, except that nothing turns on by itself (Requirements 2.4 and 2.5). A stored built-in keeps its switch, but words listed in `RETIRED_TEXT` are replaced, because toggling a routine stores a full copy of its old text.

### Gate order

`allowNudge` stays pure and checks in this order, cheapest and most absolute first:

1. Proactive off, paused, or study mode.
2. Retired, or on a ladder wait.
3. Bad time: meeting, mic, camera, full screen, desktop held.
4. Class rules: quiet hours, wake grace, dismissal grace, day-long cool-down.
5. Part-of-day rule.
6. Cooldown and the daily cap, for bubbles only.

A pass returns the attention level. `ProactiveService` then either shows the cue or hands the nudge to the pause gate.

### Pause gate

A pure function decides from the sample's idle times:

```ts
type PauseDecision = 'show' | 'hold' | 'drop'
function pauseGate(heldAt: number, signal: SignalClass, s: { keyIdleS: number; idleS: number; now: number; watching: boolean }): PauseDecision
```

`ProactiveService` keeps one held nudge in memory. A newer nudge replaces it only if its class ranks higher. The wipe clears it.

`keyIdleS` can't see scrolling, but `idleS` covers all input, so a pause needs both. It can't tell scrolling from moving the mouse, so both count as activity. The 300-second limit uses `idleS`, not `keyIdleS`: someone reading for six minutes without typing isn't an empty room, and Stuck depends on that. A switch of app isn't a pause, because switching with ⌘Tab is still typing.

### Preference memory

New module `app/src/shared/prefs-memory.ts`, pure and property-tested, as planned in `docs/11-clippy-reborn.md` section 11.

```ts
interface RoutinePrefs {
  shown: number
  tapped: number
  dismissed: number
  ignored: number
  ignoredStreak: number
  ladder: 0 | 1 | 2 | 3 | 4 | 5 // 0 normal, 5 retired
  waitUntilDate: string | null
  never: boolean
  parts: Record<'morning' | 'afternoon' | 'evening', { tapped: number; dismissed: number }>
}
```

It stores counts and local dates, never titles, content or clock times. The in-memory ledger stays as it is. Existing `snoozedUntil` values migrate to a ladder wait, so nobody gets a snoozed nudge back after an update.

This is why the pact moves to version 3 now: it used to say nothing is saved to disk, and reactions are. Anyone with proactive mode on has to accept the new wording.

× is Not now, a soft no. A stored routine's "Not now" choice, or any choice that only sets a mood, also counts as a soft no, not a tap. A nudge that Klip took away itself, because a meeting started or the helper got a task, records no reaction.

### Agent watching

`SignalWatcher` already tracks external sessions. `ProactiveService` adds a small per-session map of `waitingSince`, memory only, which drives the 2-minute bubble and combines several waiting agents into one nudge. Connecting an agent in Settings states what each CLI reports, because Codex has only `working` and `stop` today.

The limit projection is a pure function in `app/src/shared/usage.ts`. It compares two reports of a window and returns minutes until empty, or null without two usable readings.

### Form detection

The sensor sample gains two facts: `focusRole` and `focusId`, a hash of the element kept in memory only. It never reads `AXValue`.

```ts
interface FieldTrail { windowKey: string; fields: Set<string>; firstAt: number; offered: boolean }
```

Only editable roles count: `AXTextField`, `AXComboBox`, `AXPopUpButton`, `AXCheckBox` and `AXRadioButton`. A lone `AXTextArea` doesn't, which rules out chat boxes and email bodies. A secure field seen in the window ends the trail. The sensitive terms list is matched in memory against labels and titles, the same way titles are handled today, and is never stored or shown.

This is the first sensor to look inside a window, so it raises `PACT_VERSION` to 4. The sensor must not set `CHROMIUM_FLAGS` every 2 seconds: forcing a browser to build its AX tree can slow it. Spike SP-1 settles whether a focused role can be read without doing that. The title match from `docs/11-clippy-reborn.md` is the fallback.

### Structured read

Why the AX tree and not HTML:

| Option | Setup | Works outside browsers | Hidden content risk | Decision |
|---|---|---|---|---|
| **AX tree** | None: Klip already has Accessibility | Yes | Low: mostly what the page exposes to assistive tech | **Use this** |
| Browser extension | User installs and reviews it | No | Medium | Later, only if AX falls short |
| AppleScript `execute javascript` | User enables a browser developer setting | No | High: raw DOM | No |
| Chrome debugging port | Chrome relaunched with an open port | No | High, and any local process can drive the browser | No |

Raw HTML also carries comments, hidden inputs, tokens and invisible text. A screenshot can't show any of those, so raw HTML would widen prompt injection. That's why Requirement 11.7 rules it out.

**ghost-hands.** `Desktop` gains `read_text(app, max_chars)`, with a fake for tests:

- Walk the focused window with the existing node and depth limits.
- Keep `AXStaticText`, `AXHeading`, `AXLink`, labelled fields, and image descriptions.
- Blank `AXSecureTextField`, as `_raw_from_values` already does.
- Skip elements outside the window's visible frame, and `AXHidden` elements.
- Keep reading order, and stop at 12,000 characters.

**Tool.** `observe_screen` gains `include_text: bool = True`, and `include_screenshot` defaults to `False`, so snapshot ids and clickable elements keep working. The result adds:

```ts
interface ReadResult {
  text: string          // returned inside an "untrusted screen text" block
  coverage: 'full' | 'partial' | 'none'
  truncated: boolean
}
```

`coverage` is `partial` when images or canvases take more than 30% of the window, or the text is very short for the window's size. It's `none` when the app exposes no text, which often means a canvas app. Physics diagrams, charts, photos and PDFs rendered as images will usually need the screenshot, so the fallback is a normal path and not an error.

**Policy.** The `observe` action gains `text: boolean`. Policy step 4 already denies blocked apps for every action kind, so reads inherit it. The action log records `screenshot` and `text`.

**Prompts.** `ghostBrief` in `app/src/main/backends/types.ts` and the Glance prompt in `Controller.sendPrompt` both name `observe_screen`, and they change to "read first, screenshot only if needed". The disclosure and pact say that screen text can go to the model provider after a tap.

### Nudge tasks and Full access

`PolicyContext.mode` is set in `Controller.onRequest` from `s.mode(...)`. For a task with `offRecord` set, which is every task started from a nudge, the controller passes `ask_risky` in place of `run_free`. Reading page text makes injection easier to attempt, so a tap must never start an unattended task. The check is in the controller and tested, because a prompt isn't enforcement (tenet 3).

The separate editor terminal fix also changes `app/src/shared/policy.ts`. Merge whichever lands second with care.

### Study mode

A setting with an optional end time, in the menu bar and the quick bar. It's checked first in the gate. The study terms list starts with "quiz", "exam", "midterm", "final" and "test", is user-editable, and matches watched titles in memory. Titles won't catch everything, so the manual switch is the guarantee and the list is a convenience.

### Settings

`app/src/renderer/panel/Proactive.tsx` adds study mode, "What I've learned", tap rates and the lowered-cap note. The bubble's × opens "Not now", "Less often", "Never show this" and "Why this?".

## Data Models

| Data | Where | Lifetime |
|---|---|---|
| Samples, states, titles, focus role and hash, field trails, held nudge, `waitingSince`, command hashes | Memory | Until the next wipe |
| `RoutinePrefs`, daily count, lowered cap | Local store | Until the user forgets it |
| Study mode, term lists, class and level overrides | Local store | Until changed |
| Structured read text | Sent to the agent CLI after a tap, in an off-the-record task | Never stored by Klip. The provider's retention terms apply |

## Correctness Properties

Property tests use fast-check for TypeScript and Hypothesis for Python, per `.kiro/steering/testing.md`.

1. **No interruption while typing.** For any state with `keyIdleS < 4`, `pauseGate` never returns `show`. _Validates 3.1_
2. **Bad times win.** For any routine, budget and class, a meeting, mic, camera or held desktop never allows a bubble, and neither does full screen outside the opt-in exception. _Validates 4.1, 4.2_
3. **Study mode wins.** With study mode on, `allowNudge` never allows anything. _Validates 4.5_
4. **The ladder only moves by reactions.** No sequence of days, updates or wipes changes a routine's level without a reaction, and a retired routine stays retired without a user action. _Validates 5.1, 5.2, 5.8_
5. **Ambient is free.** No ambient cue changes the daily count. _Validates 1.2, 5.9_
6. **No content in preference memory.** For any event sequence, stored prefs contain no string from the sample's title or app fields. _Validates 14.3_
7. **No tokens without a tap.** For any trigger sequence, no model call or structured read happens. _Validates 11.10, 14.4_
8. **Secure fields stay unread.** For any AX tree, `read_text` output contains no value from a secure field. _Validates 11.6_
9. **Hidden text stays out.** For any tree, text outside the visible frame or marked hidden is never returned. _Validates 12.5_
10. **Blocked apps stay blocked.** Any `observe` with `text: true` in a blocked app is denied in every mode. _Validates 11.8_
11. **Nudge tasks never run free.** For any action in an `offRecord` task, the mode used is never `run_free`. _Validates 12.2_
12. **Words stay in bounds.** Every built-in nudge's text has at most 12 words, and no placeholder can take a title or page text. _Validates 13.1, 13.4_
13. **Updates never turn anything on.** For any saved settings, migrating never moves a routine from off to on. _Validates 2.4, 2.5_

## Error Handling

| Failure | Behavior |
|---|---|
| Sensor dies or a sample fails validation | State becomes `unknown`, and no state or inference routine fires (existing PNFR-7) |
| A held nudge goes stale | Drop it, and record no reaction |
| AX read times out or returns nothing | Return `coverage: 'none'`, so the agent can ask for a screenshot |
| App exposes no AX text | Same. The agent says it needs to see the screen, and normal rules apply |
| Preference memory fails to parse | Keep the highest back-off found and don't reset to normal. Fail quiet |
| Hook signal missing | The ambient cue never shows. The Settings row says what each CLI reports, so nothing implies coverage it doesn't have |

## Testing Strategy

- **Pure logic:** property tests for the 13 properties above, in the existing `*.test.ts` files plus `prefs-memory.test.ts`.
- **Service:** `app/src/main/proactive/service.test.ts` with fakes covers holding, dropping and combining nudges.
- **ghost-hands:** `read_text` runs against the fake desktop in `ghost-hands/tests/fakes.py`. No test touches the real screen.
- **Real apps, by hand:** run the read against Chrome, Safari, Mail, Notes, Preview and a canvas app, and record coverage for each.
- **Dogfood:** use it for a week against the targets in Requirement 15, then cut what fails.

## Open Questions

1. **SP-1: Can a focused role be read in Chrome without forcing its AX tree on?** This decides between role-based and title-based form detection.
2. **SP-2: How much does a structured read save?** The token and speed benefit is expected, not measured. Compare it with screenshots on 20 real pages.
3. **SP-3: Can Klip detect screen sharing?** There's no sensor for it today. The overlay stayed out of `screencapture` when tested, so a viewer probably won't see a nudge, but the sharer still would.
4. **Should eyes follow the cursor?** `docs/11-clippy-reborn.md` section 8 says never, but `Ghost.tsx` does it today. Pick one and update the other.
5. **Bubble placement.** `docs/11-clippy-reborn.md` section 7 plans to keep the bubble away from the cursor. It isn't in this spec's tasks yet.
6. **Sensitive terms.** Label and title matching is best effort and will miss some pages. It reduces risk, but it isn't a guarantee.
