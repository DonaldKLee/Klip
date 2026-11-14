# Proactive Mode: Low-Level Design

| Field | Value |
|---|---|
| Status | Phases A to D built. Differences from this draft: calendar events carry times and an https video link only, never the title; Codex hooks use only `Stop` and `PostToolUse` (the events confirmed in a real `~/.codex/hooks.json`); Klip's own agent runs set `KIROGO_HELPER=1` and the hook script skips them, instead of matching pids; "Meeting quiet" ships with a mood only (add a Do Not Disturb Shortcut step in Routines). Not yet checked on hardware: SP-7 (lid event order), the Calendar permission prompt from the sensor helper (SP-3), and hooks firing in a live Claude Code or Codex session |
| Owner | Donald Lee |
| Last updated | November 1, 2026 |
| Related | [Proactive mode HLD](09-proactive-mode-hld.md) (requirements PFR-n, PNFR-n, decisions P1 to P9), [HLD](02-high-level-design.md) |

This document says what to build, file by file, for phases A to D of the [proactive mode HLD](09-proactive-mode-hld.md#13-phases). Pure logic goes in `app/src/shared` and is property-tested; side effects sit at the edges in `app/src/main/proactive/` and `ghost-hands`.

## 1. File map

| File | New or changed | Phase | Contents |
|---|---|---|---|
| `app/src/shared/activity.ts` | New | A | `Sample`, `ActivityState`, `ActivityConfig`, `categorize`, `classify` |
| `app/src/shared/recipes.ts` | New | A, B | Recipe types, `parseRecipe`, `parseProposal`, `matchRecipes`, `needsTap`, `costsTokens`, `describeRecipe`, `renderSay` |
| `app/src/shared/nudge.ts` | New | A | `LedgerEntry`, `DurableCounters`, `allowNudge`, `recordOutcome`, `isSnoozed` |
| `app/src/shared/privacy.ts` | New | A | `WipeReason`, `isWipeEvent`, `EMPTY_CONTEXT` |
| `app/src/shared/signals.ts` | New | C | `parseSignal` |
| `app/src/shared/policy.ts` | Changed | B | `evaluateStep` (new, pure); `evaluate` unchanged |
| `app/src/shared/protocol.ts` | Changed | B | `recipe.propose` inbound, `recipe.response` outbound, `parseRecipeProposal` |
| `app/src/shared/ipc.ts` | Changed | A, B | `ProactiveSettings`, `ProactiveView`, `NudgeView`, `RecipeCardView`, API additions |
| `app/src/shared/builtin-recipes.ts` | New | A | Built-in recipes as data |
| `app/src/main/proactive/service.ts` | New | A | `ProactiveService`: loop, state, in-memory ledger, bubble, `wipe()` |
| `app/src/main/proactive/off-record.ts` | New | B | Off-the-record chat: memory-only messages, temporary folder, its own backend instance |
| `app/src/main/backends/*.ts`, `types.ts` | Changed | B | `TurnContext.ephemeral`: run the CLI without saving the session (SP-8) |
| `app/src/main/index.ts` | Changed | A | `powerMonitor` `suspend`, `lock-screen`, `shutdown` and `before-quit` call `proactive.wipe` first |
| `app/src/main/proactive/sensor-host.ts` | New | A | Spawns and reads `ghost_hands --sense` |
| `app/src/main/proactive/steps.ts` | New | B | `StepRunner` |
| `app/src/main/proactive/recipe-cards.ts` | New | B | Recipe approval queue, same 60-second expiry as `Approvals` |
| `app/src/main/proactive/signals.ts` | New | C | `SignalWatcher` |
| `app/src/main/proactive/hooks.ts` | New | C | Hook installer for Claude Code (and Codex after SP-5) |
| `app/src/main/controller.ts` | Changed | A, B | Creates the service; routes `recipe.propose`; exposes `startProactiveTask` |
| `app/src/main/bridge-server.ts` | Changed | B | `onRecipe` handler, like `onCrew` |
| `app/src/main/store.ts` | Changed | A | Schema v4: `recipes` table. Counters and snoozes in `settings`. No ledger table |
| `app/src/main/tray.ts` | Changed | A | "Proactive: On/Off", "Pause nudges for 1 hour" |
| `app/src/preload/index.ts`, `api.d.ts` | Changed | A, B | New API calls |
| `app/src/renderer/overlay/Bubble.tsx` | New | A | Speech bubble with choices |
| `app/src/renderer/overlay/Overlay.tsx` | Changed | A | Renders the bubble and mood for the proactive helper |
| `app/src/renderer/panel/Proactive.tsx` | New | A | Settings section and the pact |
| `app/src/renderer/panel/Routines.tsx` | New | B | List, form, "why it fired" |
| `app/src/renderer/panel/RecipeCard.tsx` | New | B | Approval card for a proposed recipe |
| `ghost-hands/src/ghost_hands/sense.py` | New | A | Sensor loop, NDJSON on stdout |
| `ghost-hands/src/ghost_hands/macos/sensors.py` | New | A, D | `QuartzSensors` (the real macOS implementation) |
| `ghost-hands/src/ghost_hands/macos/interface.py` | Changed | A | `Sensors` protocol |
| `ghost-hands/src/ghost_hands/server.py` | Changed | A, B | `--sense` flag; `propose_recipe` tool |
| `ghost-hands/src/ghost_hands/bridge.py` | Changed | B | `recipe()` request, like `crew()` |
| `ghost-hands/tests/fakes.py` | Changed | A | `FakeSensors` |
| `app/resources/kirogo-signal` | New | C | POSIX sh hook script |

## 2. Sensor helper (ghost-hands)

### 2.1 Process

`python -m ghost_hands --sense`, spawned by `SensorHost` the same way `DictationHost` spawns `--dictate` (`uv run --quiet --directory <ghost-hands> python -m ghost_hands --sense`, `PYTHONPATH=<ghost-hands>/src`). It runs only while proactive mode is on.

- **stdin**, one JSON object per line: `{"cmd":"config","watch":["com.google.Chrome", …],"exclude_pids":[…]}`, `{"cmd":"stop"}`. Closing stdin stops the helper.
- **stdout**, one JSON object per line, at most 4 KB each. A sample every 2 seconds, plus a `hello` at start.
- **stderr** is drained and ignored, as for dictation.

### 2.2 Interface

Added to `macos/interface.py`. The real implementation lives only in `macos/sensors.py` (tech steering); tests use `FakeSensors`.

```python
class Sensors(Protocol):
    def permissions(self) -> dict[str, bool]:
        """{"accessibility": bool}. Screen Recording is not used by sensing."""

    def frontmost(self, exclude_pids: set[int]) -> AppInfo | None:
        """App owning the front-most normal window, skipping Klip's own windows."""

    def window_title(self, app: AppInfo) -> str | None:
        """AXTitle of the app's focused window. Only called for apps on the watch list."""

    def is_full_screen(self, app: AppInfo) -> bool:
        """Front window covers the display (CGWindowListCopyWindowInfo bounds) or AXFullScreen."""

    def lid_closed(self) -> bool | None:
        """AppleClamshellState from the IO registry (`/usr/sbin/ioreg -r -k AppleClamshellState -d 1`,
        no shell). None on Macs without a lid. Spike SP-7."""

    def seconds_since_key(self) -> float:
        """CGEventSourceSecondsSinceLastEventType(HIDSystemState, kCGEventKeyDown). Spike SP-1."""

    def mic_in_use(self) -> bool | None:      # phase D: CoreAudio kAudioDevicePropertyDeviceIsRunningSomewhere
        ...
    def camera_in_use(self) -> bool | None:   # phase D: CoreMediaIO kCMIODevicePropertyDeviceIsRunningSomewhere
        ...
    def events(self, within_s: int) -> list[CalendarEvent] | None:  # phase D: EventKit
        ...
```

Phase D methods return `None` until their dependencies are approved and installed. `None` means "unknown", never "false".

### 2.3 Sample message

```json
{"type":"sample","v":1,"at":1793551200123,
 "app":{"name":"Google Chrome","bundleId":"com.google.Chrome","pid":812},
 "title":"Inbox (23) - katie@example.com - Gmail",
 "fullScreen":false,"keyIdleS":3.4,"lidClosed":false,
 "mic":null,"camera":null,"events":null,"copies":1001,
 "permissions":{"accessibility":true}}
```

| Field | Rule |
|---|---|
| `title` | Present only for watched apps, truncated to 256 characters, control characters stripped in Python and checked again in TS. Never logged and never stored. The helper keeps no history: each sample replaces the last |
| `lidClosed` | Read every sample (2 s). A change to `true` makes main wipe at once (section 8.6), even when the Mac stays awake in closed-lid mode with an external display |
| `keyIdleS` | Seconds, 0 to 86 400 |
| `scrollIdleS` | Seconds since the last scroll-wheel or trackpad scroll (one CGEventSource call, like `keyIdleS`), 0 to 86 400, or null. Sent only when main's config has `scroll: true`, which it sets only once the user accepted pact 5 (D76). Never logged or stored |
| `domain` | The bare lowercase host of a watched browser's front tab (from its accessibility URL; `core/sensing.clean_domain`), or null: no scheme, path, query, fragment, port or user info, and IP addresses, localhost and private names become null. Sent only with `domain: true` in the config (pact 5, D76) and for browsers only; TS refuses anything not already in that form (`normaliseHost`). Memory only, wiped like titles, never written to disk or the habit log |
| `copies` | The pasteboard's change count (`NSPasteboard.changeCount`): how many times anything was copied, never what. No permission needed. A whole number, or null when unknown (an older helper sends none). Main uses it only to spot copy-and-switch loops (section 3.5) |
| `events` | Phase D. Up to 5 events in the next 30 minutes: `{startAt, endAt, title (≤120), hasVideoLink, link}`. `link` is kept only if its scheme is https; otherwise null |

Main adds what Electron already knows to each sample: `idleS` from `powerMonitor.getSystemIdleTime()`, `locked` from the `lock-screen` and `unlock-screen` events, and `agents` (section 4).

### 2.4 Python tests

- `FakeSensors` returns scripted values. Test: the loop emits one well-formed line per tick and skips the title for unwatched apps.
- Hypothesis: for any title string, the emitted title is at most 256 characters, has no control characters, and is valid JSON.

## 3. Activity classifier (`shared/activity.ts`)

### 3.1 Types

```ts
export type AppCategory = 'work' | 'comms' | 'distracting' | 'meeting' | 'agent' | 'other'

export type ActivityState =
  | 'unknown' | 'away' | 'meeting' | 'focused' | 'distracted'
  | 'waiting_on_agent' | 'idle' | 'winding_down' | 'active'

export interface Sample {
  at: number
  app: { bundleId: string; name: string } | null
  title: string | null
  fullScreen: boolean
  keyIdleS: number
  idleS: number
  locked: boolean
  mic: boolean | null
  camera: boolean | null
  eventNow: boolean | null      // a calendar event is in progress
  agentsWorking: number         // Klip helpers with a task + external agents in "working"
  scrollIdleS: number | null    // D76: null without pact 5, or unknown
  domain: string | null         // D76: bare host, browsers only; null without pact 5
}

export interface CategoryRule {
  bundleId: string
  /** Lowercase substring of the window title; only for watched apps. */
  titleContains?: string
  /** D76: a bare host, matching it and its subdomains; browsers only. The user's own rules may use it too. */
  domain?: string
  category: AppCategory
}

export interface ActivityConfig {
  rules: CategoryRule[]          // first match wins; user rules come before defaults
  quietHours: { start: string; end: string } | null   // "22:00", "08:00", local time
}

export interface ClassifierState {
  state: ActivityState
  since: number
  /** Ring buffer of the last 10 minutes of samples (300 at 2 s). */
  history: Sample[]
}
```

### 3.2 Rules

`categorize(sample, rules)` returns the first matching rule's category, else `other`. Title rules apply only when `sample.title` is non-null.

`classify(prev: ClassifierState, sample: Sample, cfg: ActivityConfig, localMinutes: number): ClassifierState` picks the **first** state whose condition holds, in this order:

| Order | State | Condition |
|---|---|---|
| 1 | `unknown` | No sample in the last 10 s (the service passes a synthetic stale sample) |
| 2 | `away` | `locked`, or `idleS ≥ 300` |
| 3 | `meeting` | (`mic` or `camera`) and (`eventNow` or category is `meeting`); or `mic` and `camera` both true |
| 4 | `distracted` | Category `distracting` in every sample of the last 3 minutes |
| 5 | `waiting_on_agent` | `agentsWorking > 0` and `keyIdleS ≥ 30` |
| 6 | `focused` | Category `work` or `agent` in ≥ 70% of the last 10 minutes, and any input (`min(keyIdleS, idleS) < 60`) in ≥ 60% of them (D73) |
| 7 | `idle` | `idleS ≥ 60` |
| 8 | `winding_down` | `localMinutes` inside quiet hours |
| 9 | `active` | Otherwise |

`distracted` comes before `waiting_on_agent` on purpose: scrolling while an agent works is still `distracted`, and recipes tell the two cases apart with the `agents` condition (section 5.1).

**Hysteresis:** a new state replaces the current one only if it holds for 2 consecutive samples, except `away`, `unknown` and `meeting`, which apply at once. `since` updates only when the state changes.

### 3.3 Default category rules

| Bundle id | Title contains | Category |
|---|---|---|
| `com.microsoft.VSCode`, `com.todesktop.230313mzl4w4u92` (Cursor), `dev.kiro.desktop`, `com.apple.dt.Xcode`, `com.figma.Desktop`, `com.apple.iWork.*` | | `work` |
| `com.mitchellh.ghostty`, `com.googlecode.iterm2`, `com.apple.Terminal`, `com.anthropic.claudefordesktop`, `com.openai.codex` | | `agent` |
| `com.tinyspeck.slackmacgap`, `com.apple.mail`, `com.apple.MobileSMS` | | `comms` |
| `us.zoom.xos`, `com.microsoft.teams2`, `com.apple.FaceTime` | | `meeting` |
| browsers (`com.google.Chrome`, `com.apple.Safari`, `company.thebrowser.Browser`, `org.mozilla.firefox`) | `youtube`, `reddit`, `instagram`, `tiktok`, `/ x`, `twitter` | `distracting` |
| browsers | `gmail`, `outlook` | `comms` |
| browsers | `google calendar` | `work` |
| browsers | `meet.google.com`, `meet -` | `meeting` |

The exact bundle ids are verified during phase A with `osascript -e 'id of app "…"'`. Wildcards are not supported in the matcher; the table lists each id.

### 3.4 Properties (fast-check)

- `locked: true` always yields `away`, from any previous state.
- A stale sample always yields `unknown`.
- Apart from `away`, `unknown` and `meeting`, the state never changes on a single sample (hysteresis).
- `classify` never throws for any `Sample` with fields in range.

### 3.5 Copy-and-switch loops (`shared/repetition.ts`)

Repetitive work, spotted without reading it. Each sample adds a mark to an in-memory trail: a `switch` when the front app changes, then a `copy` when `copies` went up (the copy was made in the app now in front). A round is a copy in app A followed by a switch to a different app B. Four rounds between the same A and B within five minutes is a loop: main raises a `copyLoop` trigger event once and starts the trail over, so the next one needs four new rounds. A counter that goes down is a new baseline, not a copy. Blocked apps (`DEFAULT_POLICY.blockedApps`, such as password managers) never take part. The trail holds at most 200 marks, and the wipe drops it.

The event carries the two app names cleaned by `showName` (letters, digits, a little punctuation, at most 32 characters) for the bubble only. The routine's task prompt is fixed text and never contains them, so an app's name can't steer the agent.

## 4. Agent signals (phase C)

### 4.1 Spool folder

`~/Library/Application Support/KiroGo/signals/`, mode 0700, created by main at start. Klip watches it with `fs.watch` plus a 2-second `readdir` fallback.

### 4.2 Hook script (`resources/kirogo-signal`)

Copied to `~/Library/Application Support/KiroGo/bin/kirogo-signal` (0700) when the user installs hooks. It reads nothing from the agent CLI.

```sh
#!/bin/sh
# Klip agent signal. Never blocks the agent CLI and never reads its input.
cat >/dev/null 2>&1
case "$1" in claude|codex) ;; *) exit 0 ;; esac
case "$2" in working|waiting|stop|session_start|session_end) ;; *) exit 0 ;; esac
dir="$HOME/Library/Application Support/KiroGo/signals"
[ -d "$dir" ] || exit 0
tmp=$(mktemp "$dir/.sig.XXXXXX") 2>/dev/null || exit 0
printf '{"v":1,"agent":"%s","event":"%s","pid":%d,"at":%d}\n' "$1" "$2" "$PPID" "$(date +%s)" > "$tmp"
mv "$tmp" "$tmp.json" 2>/dev/null
exit 0
```

`$PPID` is the agent CLI process, which tells concurrent sessions apart.

### 4.3 Hook config

`hooks.ts` merges these entries into `~/.claude/settings.json` (exact format confirmed in spike SP-4):

| Claude Code hook event | Signal |
|---|---|
| `UserPromptSubmit` | `working` |
| `Notification` | `waiting` |
| `Stop` | `stop` |
| `SessionStart` / `SessionEnd` | `session_start` / `session_end` |

Install steps:
1. Read the file. If it isn't valid JSON, refuse and say so.
2. Copy the original to `settings.json.kirogo-backup-<timestamp>`.
3. Add entries tagged with the command path. Never edit or reorder the user's own entries.
4. Show the diff in the panel and write only after the user confirms.
5. Write atomically: temp file, then rename.

Uninstall removes only entries whose command is Klip's script path. Codex gets the same treatment if spike SP-5 confirms its hook events and config file. Otherwise the Codex button is hidden.

### 4.4 Validation (`shared/signals.ts`)

```ts
export interface AgentSignal { agent: 'claude' | 'codex'; event: 'working' | 'waiting' | 'stop' | 'session_start' | 'session_end'; pid: number; at: number }
export function parseSignal(text: string, nowS: number): ParseResult<AgentSignal>
```

`parseSignal` rejects:
- files over 512 bytes
- non-JSON
- unknown fields or values
- `at` more than 60 s old or 5 s in the future

`SignalWatcher` deletes every file it reads, valid or not. It keeps at most 20 a minute and deletes the rest unread. It ignores signals whose `pid` belongs to an agent CLI that Klip spawned for a helper, since Klip already knows those states.

It also keeps a per-pid map `pid → {agent, event, at}`. An entry counts as working when its last event is `working` and is less than 30 minutes old. `agentsWorking` in the sample is the number of working entries plus Klip helpers with a running task.

## 5. Recipes (`shared/recipes.ts`)

### 5.1 Types

```ts
export const RECIPE_LIMITS = { name: 60, say: 140, choiceLabel: 32, prompt: 600, steps: 5, choices: 3, minCooldownMin: 5 } as const

export type Weekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun'

export type Trigger =
  | { on: 'state'; state: Exclude<ActivityState, 'unknown'>; forMin?: number; from?: ActivityState[] }  // forMin 1..240; from: the state before
  | { on: 'app'; bundleId: string }
  | { on: 'title'; bundleId: string; contains: string }                                 // contains 2..64, lowercased
  | { on: 'agent'; agent: 'claude' | 'codex' | 'helper'; event: 'stop' | 'waiting' }
  | { on: 'time'; at: string; days: Weekday[] }                                         // "HH:MM"
  | { on: 'calendar'; minutesBefore: number }                                           // phase D, 1..30
  | { on: 'meeting'; edge: 'start' | 'end' }                                            // phase D

export type Condition =
  | { if: 'state'; is: ActivityState[] }
  | { if: 'notState'; is: ActivityState[] }
  | { if: 'between'; from: string; to: string }
  | { if: 'days'; days: Weekday[] }
  | { if: 'idleAtLeast'; seconds: number }
  | { if: 'agents'; working: boolean }          // any Klip helper or external agent CLI working

export type Target =
  | { kind: 'url'; url: string }                 // https or http only
  | { kind: 'file'; path: string }               // absolute, inside $HOME, no ".."
  | { kind: 'app'; bundleId: string }
  | { kind: 'eventLink' }                        // phase D: the current event's link; always needs a tap

export type Step =
  | { do: 'say'; text: string; choices?: Choice[] }
  | { do: 'mood'; mood: 'glow' | 'droop' | 'sleepy' | 'cheer' }
  | { do: 'timer'; minutes: number }             // 1..120
  | { do: 'open'; target: Target }
  | { do: 'shortcut'; name: string }             // 1..64 chars, must exist in `shortcuts list`
  | { do: 'task'; prompt: string }               // costs tokens
  | { do: 'glance'; question: string }           // costs tokens, look only

export interface Choice { label: string; then: Exclude<Step, { do: 'say' }> }

export interface Recipe {
  id: string
  name: string
  enabled: boolean
  when: Trigger
  conditions: Condition[]          // all must hold; at most 4
  steps: Step[]                    // 1..5; at most one 'say'
  cooldownMin: number              // ≥ 5
  /** Set only by the user on the recipe card or in the form. Never by a proposal. */
  auto: boolean
  origin: 'builtin' | 'taught' | 'form'
  createdAt: number
}
```

### 5.2 Functions

| Function | Contract |
|---|---|
| `parseRecipe(v: unknown): Recipe` | Throws on any invalid field. Rebuilds the object from checked fields only, as `parseAction` does. Used for stored and form recipes |
| `parseProposal(v: unknown): Omit<Recipe, 'id' \| 'enabled' \| 'auto' \| 'origin' \| 'createdAt'>` | Same checks. Ignores `auto`, `id`, `origin` and `enabled` if present. `cooldownMin` defaults to 30. Used for `propose_recipe` |
| `costsTokens(step)` | true for `task`, `glance`, and choices whose `then` costs tokens |
| `needsTap(step, recipe)` | `task`, `glance`: always true. `open` with `eventLink`: always true. `open`, `shortcut`: true unless `recipe.auto`. `say`, `mood`, `timer`: false |
| `matchRecipes(recipes, event, ctx): Recipe[]` | Enabled recipes whose trigger matches `event` and whose conditions all hold. Pure |
| `describeRecipe(r): string[]` | Plain-language lines for the card, one per trigger, condition and step. Example: "When Claude Code finishes and you've been idle 2 minutes", "Say: …", "Open docs.google.com (asks first)". Shortcut steps add "Shortcuts can do anything their author built into them." |
| `renderSay(text, vars)` | Replaces `{minutes}`, `{agent}`, `{nextEventIn}`, `{freeBlock}` with values Klip computed. Any other `{…}` stays literal. Untrusted strings are never in `vars` (P9) |

### 5.3 Trigger events

The service turns inputs into events for `matchRecipes`:

```ts
export type TriggerEvent =
  | { type: 'state'; state: ActivityState; prev: ActivityState; forMin: number }   // also re-emitted every minute while it holds
  | { type: 'app'; bundleId: string }
  | { type: 'title'; bundleId: string; titleLower: string }                         // edge: only when the match result flips to true
  | { type: 'agent'; agent: 'claude' | 'codex' | 'helper'; event: 'stop' | 'waiting' }
  | { type: 'time'; hhmm: string; day: Weekday }
  | { type: 'calendar'; minutesBefore: number }
  | { type: 'meeting'; edge: 'start' | 'end' }
```

Title triggers fire on the edge, when a title starts matching, not on every sample while it matches.

### 5.4 Properties (fast-check)

- **Schema:** any value that fails `parseRecipe` is rejected whole. For any valid recipe, `parseRecipe(JSON.parse(JSON.stringify(r)))` deep-equals `r`.
- **No auto from the model:** for any object, `parseProposal(o)` has no `auto` field, and saving a proposal without the card's tick yields `auto: false`.
- **No tokens without a tap:** for any recipe, `needsTap(s, r)` is true for every step with `costsTokens(s)`.
- **Calendar links:** `needsTap({do:'open', target:{kind:'eventLink'}}, r)` is true for every `r`.
- **Untrusted text:** `renderSay` output for any `vars` built from `computeVars` never contains a sample title or an event title.

## 6. Nudge budget (`shared/nudge.ts`)

```ts
export interface ProactiveSettings {
  on: boolean
  helperId: string | null
  perDay: number                         // 0..10, default 3
  quietHours: { start: string; end: string } | null
  pausedUntil: number | null
  pactAcceptedAt: number | null
  rules: CategoryRule[]                  // user category rules, before defaults
}

export type Outcome = 'shown' | 'tapped' | 'dismissed' | 'ignored' | 'ran' | 'failed' | 'blocked'

/** In memory only. Wiped with the rest of the context. */
export interface LedgerEntry { at: number; recipeId: string; trigger: Trigger['on']; outcome: Outcome; choice?: number }

/**
 * The only proactive data that survives a wipe (HLD P12). No times of day, no content:
 * a count for today, and per recipe a dismiss streak and the date a snooze ends.
 */
export interface DurableCounters {
  date: string                                   // local date the count belongs to
  shown: number
  recipes: Record<string, { dismissStreak: 0 | 1; snoozedUntil: string | null }>   // "2026-11-08"
}

export interface NudgeContext {
  now: number
  localDate: string                      // "2026-11-01"
  localMinutes: number
  state: ActivityState
  fullScreen: boolean
  desktopHeld: boolean                   // any helper holds the desktop lease
  helperBusy: boolean                    // the proactive helper has a task
  bubbleShowing: boolean
}

export function allowNudge(r: Recipe, ledger: readonly LedgerEntry[], counters: DurableCounters, s: ProactiveSettings, ctx: NudgeContext):
  { ok: true } | { ok: false; why: string }
```

`allowNudge` applies to recipes that would show a bubble: a `say` step, or any step that needs a tap (the bubble asks for it). Silent recipes (only `mood`, `timer`, or `open`/`shortcut` marked without asking) don't count against the daily budget. They still follow rules 1, 2 and 7, and rule 3 unless their trigger is `meeting` (so "Meeting quiet" can run as a meeting starts).

It refuses, in this order:
1. `!s.on` or `s.helperId === null`
2. `pausedUntil > now`
3. `state` is `meeting` or `away`; or `unknown`, unless the trigger is `time` (PNFR-7)
4. `fullScreen`, or `desktopHeld`, or `helperBusy`, or `bubbleShowing`
5. Inside quiet hours, unless the recipe's trigger is `state: winding_down`
6. `counters.date === ctx.localDate` and `counters.shown ≥ perDay`
7. Within `cooldownMin` of this recipe's last `shown` or `ran` in the in-memory ledger (so a wipe resets cooldowns, but not the daily count)
8. `isSnoozed(r, counters, ctx.localDate)`: the recipe's `snoozedUntil` is today or later

`recordOutcome(ledger, counters, entry, localDate)` returns a new ledger and new counters:
- `shown`: `counters.shown + 1`, or 1 if the date changed.
- `dismissed`: if `dismissStreak` is 1, set `snoozedUntil` to 7 days from today and reset the streak; otherwise set the streak to 1.
- `tapped` or `ran`: reset the streak to 0.

The ledger lives in memory and is emptied by every wipe. Counters are saved to the store after each change.

### Properties (fast-check)

- For any sequence of contexts and recipes, the number of `shown` entries per `localDate` never exceeds `perDay`.
- No recipe is shown while `state` is `meeting`, `fullScreen` is true, or the time is in quiet hours (except `winding_down` recipes).
- Two dismissals in a row always snooze, with or without a wipe between them; a tap or a run in between resets the streak.
- A wipe never lowers `counters.shown` for today: for any event sequence with wipes anywhere in it, nudges shown per day stay ≤ `perDay`.
- `DurableCounters` contains no number that is a timestamp: every key is a date string, a recipe id, or a small count.
- `allowNudge` is pure: the same inputs always give the same answer.

## 7. Step policy (`shared/policy.ts`)

```ts
export interface StepContext {
  tapped: boolean
  recipeAuto: boolean
  homeDir: string
  knownShortcuts: readonly string[]
}

export function evaluateStep(step: Step, config: PolicyConfig, ctx: StepContext): Verdict
```

| Step | Deny | Ask (show a choice instead of running) | Allow |
|---|---|---|---|
| `say`, `mood`, `timer` | | | Always (`internal`) |
| `open` url | Scheme not http/https (`url_scheme`) | Not tapped and not `recipeAuto` | Tapped, or `recipeAuto` |
| `open` file | Not absolute, contains `..`, outside `homeDir`, or inside `~/Library` (`file_path`) | As above | As above |
| `open` app | Bundle id in `blockedApps` (`blocked_app`) | As above | As above |
| `open` eventLink | Link not https (`url_scheme`) | Not tapped, in every case | Tapped |
| `shortcut` | Name not in `knownShortcuts` (`unknown_shortcut`) | Not tapped and not `recipeAuto` | Tapped, or `recipeAuto` |
| `task`, `glance` | | Not tapped, in every case | Tapped |

`evaluate` (actions) is unchanged. A `task` or `glance` step starts a normal helper task, so every action inside it is judged by `evaluate` as today.

### Properties (fast-check)

- A step with `costsTokens` is never `allow` when `tapped` is false, for any `recipeAuto`.
- An `open` app step on a blocked bundle id is always `deny`, tapped or not.
- `eventLink` is never `allow` untapped.

## 8. Main process

### 8.1 `ProactiveService`

```ts
export interface ProactiveDeps {
  store: Store
  now(): number
  emit(): void                                     // controller snapshot
  helperBusy(id: string): boolean
  desktopHeld(): boolean
  helperTasksRunning(): number
  kirogoAgentPids(): number[]
  offRecord: OffRecordChats                        // section 8.7; tap tasks never use the helper's normal chat
  log(item: ActivityItem): void                    // in-memory Tasks line (PFR-14), never saved with saveAction
}

export class ProactiveService {
  constructor(deps: ProactiveDeps, sensors: SensorHost, signals: SignalWatcher | null, steps: StepRunner)
  settings(): ProactiveSettings
  setSettings(patch: Partial<ProactiveSettings>): void   // validates; turning off is synchronous (PNFR-4)
  view(): ProactiveView                                   // for AppSnapshot
  recipes(): Recipe[]
  saveRecipe(r: Recipe): void
  deleteRecipe(id: string): void
  choose(nudgeId: string, choice: number): void
  dismiss(nudgeId: string): void
  onHelperTaskEnded(helperId: string): void               // 'helper' agent trigger
  /** Synchronous. Clears every piece of proactive context (section 8.6). */
  wipe(reason: WipeReason): void
  dispose(): void                                          // calls wipe('quit') first
}
```

**Loop.** On every sample (about every 2 s):
1. Parse the sample. Add `idleS`, `locked` and `agentsWorking`.
2. `classify`.
3. Build trigger events: state change and per-minute re-emits, app change, title edge, and time (checked once per minute boundary).
4. `matchRecipes`.
5. Recipes are ordered by origin (`taught`, then `form`, then `builtin`), then by `createdAt`. Show at most one bubble per tick: the first bubble recipe that `allowNudge` accepts. Silent recipes all run.
6. For each step, `evaluateStep` with `tapped: false`. Run `allow`s. Turn `ask`s into bubble choices (an automatic open becomes "Open notes doc"). Record `deny`s as `blocked`.

Signal files and helper task ends feed step 3 directly, without waiting for the next sample.

**Bubble.** One at a time:

```ts
interface NudgeView {
  id: string
  recipeId: string
  helperId: string
  text: string
  choices: string[]
  expiresAt: number      // 45 s (D73)
  ran: string[]          // "Turned on Do Not Disturb"
}
```

The bubble is ignored after 45 s (not counted as a no, D73), and hidden at once if the state becomes `meeting`, the helper gets a task, or the user turns the feature off.

**Taps.** `choose(nudgeId, i)` checks that the nudge is current and `i` is in range. It then calls `evaluateStep(choice.then, …, { tapped: true })` and runs the step if allowed. For `task` and `glance` it calls `deps.offRecord.start(helperId, …)` (section 8.7), which goes through `Controller.startTask` with `{ glance, offRecord: true }`. A Glance therefore sets `observeOnly` (D20), and both kinds use the normal lease, policy and approvals.

### 8.2 `SensorHost`

Same structure as `DictationHost`:
- spawn on `start()`, kill on `stop()`
- line buffering; each line goes through `parseSampleLine` (in `shared/activity.ts`, max 4 KB)
- backoff restarts: 2, 4, 8, 16, 32, then 60 s
- after 3 failures in 5 minutes, report `sensorProblem` in `ProactiveView`

It sends `config` on start and whenever the watch list or Klip's pids change.

### 8.3 `StepRunner`

| Step | Implementation |
|---|---|
| `open` url | `shell.openExternal(url)` after `new URL(url)` re-checks the scheme |
| `open` file | `fs.realpath`, then check it's still inside `$HOME` (no symlink escape), then `shell.openPath` |
| `open` app | `execFile('/usr/bin/open', ['-b', bundleId])`, no shell |
| `shortcut` | `execFile('/usr/bin/shortcuts', ['run', name], { timeout: 30_000 })`, no shell. `knownShortcuts` from `shortcuts list`, cached 10 minutes |
| `timer` | In-memory timer; the helper shows the countdown; a `say` when done |
| `mood` | Sets `ProactiveView.mood` for 10 minutes |

Every run writes an in-memory ledger entry and one in-memory Tasks line ("Proactive: opened docs.google.com"). Both go at the next wipe.

### 8.4 `RecipeCards`

A queue like `Approvals`, using `APPROVAL_TTL_MS` (60 s, security rule 5):

```ts
interface RecipeCardView { id: string; helperId: string; recipe: ProposedRecipe; lines: string[]; costsTokens: boolean; hasExternal: boolean; expiresAt: number }
request(helperId: string, proposal: ProposedRecipe): Promise<{ outcome: ApprovalOutcome; auto: boolean }>
resolve(id: string, approved: boolean, auto: boolean): void
```

The "Do this without asking" checkbox appears only when `hasExternal` is true, and it's unchecked by default. Only `resolve` from the panel IPC can set `auto`.

### 8.5 Controller changes

- Construct `ProactiveService` after the store and sessions. Start it only if `settings.on`.
- `endTask` calls `proactive.onHelperTaskEnded(s.id)`.
- `closeGhost` calls `proactive.setSettings({ on: false, helperId: null })` when the proactive helper closes.
- New bridge handler `onRecipe(sessionId, msg)`:
  1. Deny with `NO_TASK` if `s.task` is null, `RECIPES_OFF` if proactive mode was never enabled (no pact), `GLANCE_ONLY` if the task is a Glance, and `OFF_RECORD` if the task is off the record. A tap's task acts on whatever is on screen, so it must not turn that into a lasting rule (security rule 6), and a saved recipe would outlive the wipe.
  2. `parseProposal`, returning `INVALID` with the error.
  3. `recipeCards.request`.
  4. On approval, `saveRecipe({ …proposal, id, enabled: true, auto, origin: 'taught', createdAt })`.
- `startProactiveTask(helperId, display, prompt, { glance })` wraps `startTask` with `offRecord: true`. It returns false if the helper is busy or not ready, or if its agent CLI can't run without saving (SP-8).
- `startTask` with `offRecord: true` uses the off-the-record chat's backend instance and messages instead of the helper's current chat. `addMessage` skips `store.saveMessage`, `record` skips `store.saveAction` for observations, and `endTask` skips `touchChat`, so no `resume` id is saved. Input actions inside the task still go to the audit log (HLD open question 6).

### 8.6 The wipe

**Events.** `index.ts` registers these and calls `proactive.wipe(reason)` as the **first** statement of each handler, before any other work:

| Event | Reason |
|---|---|
| Sample with `lidClosed` turning true (SensorHost calls it directly, without waiting for the classifier) | `lid_closed` |
| `powerMonitor` `suspend` | `sleep` |
| `powerMonitor` `lock-screen` | `lock` |
| `powerMonitor` `shutdown` (logout, restart, shutdown) | `shutdown` |
| `app` `before-quit` | `quit` |
| Proactive toggle off, from Settings, the menu bar or closing the proactive helper | `off` |
| "Wipe now" in Settings | `user` |

`WipeReason` and `isWipeEvent` live in `shared/privacy.ts` so the mapping is tested.

**What `wipe()` does.** The steps run in this order. Each runs in its own `try`, so a failure in one never skips the next:

1. Hide the bubble, clear the nudge, timers, mood and pending recipe-card proposals that came from off-the-record tasks.
2. `offRecord.wipe()` (8.7): cancel the turn, dispose the backend (which ends the agent CLI process), drop messages, and `rmSync` the temporary folder.
3. Clear the classifier state (`history: []`, `state: 'unknown'`), the last sample, title-edge memory, the agent pid map, the ledger, and the in-memory Tasks lines for nudges.
4. `SensorHost.stop()`, which kills the helper so it holds no sample either. `SignalWatcher` deletes every file in the spool folder.
5. Record `lastWipeAt` and the reason in memory (shown in Settings), and `emit()` so the renderers drop their copies.

Then, unless the reason is `off`, `quit` or `shutdown`, sensing restarts on the next `resume`, `unlock-screen`, or `lidClosed` turning false. It restarts from `EMPTY_CONTEXT`.

**Renderers.** The overlay and panel keep proactive data only in the snapshot they receive. After a wipe the snapshot carries `EMPTY_CONTEXT`, so React state derived from it resets. No renderer stores proactive data in `localStorage` or IndexedDB (checked in review; renderers have no other storage API in use today).

**Start-up.** Before the controller starts anything, `index.ts` deletes `<userData>/proactive-tmp/` and empties `<userData>/signals/`. If Klip crashed or was force-quit, this removes what an off-the-record task left behind.

**Logs.** The structured log (HLD 12.2) never receives a sample, a title, a signal body, a ledger entry, or off-the-record text. `SensorHost` and `SignalWatcher` log error codes only ("sample_invalid", "spool_flood"). The sentinel test (section 16) checks this.

**Limits, stated in the pact.** JavaScript frees memory but can't overwrite it, so the wipe drops every reference and ends the processes that held data. macOS encrypts swap, and with FileVault on, the hibernation image. The wipe runs before sleep, so that image holds no proactive context. The pact says "forgets" and "wipes", not "securely erases".

### 8.7 Off-the-record chats (`main/proactive/off-record.ts`)

```ts
export class OffRecordChats {
  /** False if this helper's agent CLI can't run without saving (SP-8). Hides the thinking choices. */
  available(helper: Session, agent: BackendId): boolean
  start(helperId: string, display: string, prompt: string, opts: { glance: boolean }): boolean
  messages(helperId: string): ChatMessage[]       // shown in the panel under "Off the record"
  wipe(): void
}
```

- **One per helper, created on the first tap after a wipe.** It has its own `Backend` instance (`makeBackend`), separate from the helper's normal chat, so nothing carries over in either direction.
- **Working folder:** `<userData>/proactive-tmp/<random>/`, mode 0700, created per off-the-record chat and deleted by `wipe()`.
- **Agent CLI without saving.** `TurnContext.ephemeral = true` adds:

  | CLI | Flag | Status |
  |---|---|---|
  | Claude Code | `--no-session-persistence` (with `-p`) | In the recorded `claude --help` fixture. Without it the session can't be resumed, so the off-the-record backend keeps the process context in memory for one turn only: each tap is a fresh conversation |
  | Codex | To be found in SP-8 | Until verified, `available()` is false for Codex |
  | Kiro CLI | To be found in SP-8 | Until verified, `available()` is false for Kiro CLI |

  A pure `ephemeralArgs(agent): string[] | null` in `backends/types.ts` returns the flags, or null when the CLI has no verified way. `available()` is `ephemeralArgs(agent) !== null`. Unit-tested against the recorded help output.
- **Panel:** the helper's chat shows a collapsible "Off the record" section with these messages and the note "Forgotten when you close the lid." It's never listed in the chat sidebar and never has a title saved.
- **Approvals and policy:** unchanged. A tapped `task` can still ask for approval; its card expires in 60 s like any other.
- **Provider copy:** the prompt, and for a Glance the screenshot, go to the CLI's model provider. The pact and the bubble choice's tooltip say so: "Sends this to Claude to answer."

## 9. Bridge protocol additions (`shared/protocol.ts`)

```ts
// inbound
| { type: 'recipe.propose'; id: string; recipe: unknown }        // validated by parseProposal in the controller
// outbound
| { type: 'recipe.response'; id: string; ok: boolean; status: 'saved' | 'declined' | 'expired' | 'refused' | 'invalid'; error: string | null }
```

`parseInbound` checks `id` and that `recipe` is an object under 8 KB once serialized. Field validation is `parseProposal`'s job. The bridge-protocol property ("any message that fails the schema is rejected, never partially applied") is extended with arbitrary `recipe.propose` messages.

## 10. ghost-hands tool

```python
@mcp.tool()
@tool_errors
def propose_recipe(recipe: dict) -> str:
    """Propose a Routine: something Klip will do by itself later, without you.
    Use it when the user asks for something to happen automatically ("when I …", "every …").
    The user sees a card and approves or declines it. You can't make it run without asking:
    only the user can.

    recipe = {name, when, conditions?, steps, cooldownMin?}
    when: {on:"state", state, forMin?} | {on:"app", bundleId} | {on:"title", bundleId, contains}
        | {on:"agent", agent:"claude"|"codex"|"helper", event:"stop"|"waiting"}
        | {on:"time", at:"HH:MM", days:[...]} | {on:"calendar", minutesBefore} | {on:"meeting", edge}
    states: away, meeting, focused, distracted, waiting_on_agent, idle, winding_down, active
    steps: {do:"say", text, choices?:[{label, then}]} | {do:"mood", mood} | {do:"timer", minutes}
        | {do:"open", target:{kind:"url"|"file"|"app"|"eventLink", ...}} | {do:"shortcut", name}
        | {do:"task", prompt} | {do:"glance", question}
    Returns {"status": "saved" | "declined" | "expired"}."""
    return actuator().propose_recipe(recipe)
```

`Actuator.propose_recipe` checks that `recipe` is a dict under 8 KB and sends it with `bridge.recipe(recipe, timeout_s=75)`, which waits for the card. Errors: `BRIDGE_UNAVAILABLE`, `RECIPE_REFUSED` (new `ErrorCode`), `INVALID_ARGUMENT`. The tool is listed in `GHOST_TOOLS` in `backends/types.ts` so stream parsers recognize it.

**Built-in data the model needs:** in phase B, the tool description is the only source. The bundle ids of the user's apps come from `open_app`'s existing `resolve_app`, which the model can call first.

## 11. Store (schema v4)

```sql
CREATE TABLE IF NOT EXISTS recipes (
  id TEXT PRIMARY KEY,
  body TEXT NOT NULL,              -- JSON, parsed with parseRecipe on load; invalid rows are skipped and logged
  updated_at INTEGER NOT NULL
);
```

Migration v3 to v4 creates the table in one transaction. A test migrates a v3-shaped database, as the v2 to v3 test does.

`settings` keys:

| Key | Value | Survives a wipe |
|---|---|---|
| `proactive` | `ProactiveSettings` | Yes: the user's choices |
| `proactiveCounters` | `DurableCounters` (section 6) | Yes: HLD P12 |

There is **no ledger table**. Nothing proactive mode observes is written to the store: no samples, states, titles, signals, ledger entries, off-the-record messages, or calendar data. URLs and file paths inside a recipe's steps are stored because the user approved them as part of the recipe.

## 12. IPC and preload

Additions to `KiroGoApi`, each validated in main:

```ts
setProactive(patch: Partial<ProactiveSettings>): Promise<{ ok: true } | { ok: false; error: string }>
acceptPact(): Promise<void>
wipeProactive(): Promise<void>                    // "Wipe now"; reason 'user'
clearSnoozes(): Promise<void>
chooseNudge(nudgeId: string, choice: number): Promise<void>
dismissNudge(nudgeId: string): Promise<void>
saveRecipe(recipe: unknown): Promise<{ ok: true } | { ok: false; error: string }>   // form; parseRecipe in main
setRecipeEnabled(id: string, on: boolean): Promise<void>
deleteRecipe(id: string): Promise<void>
resolveRecipeCard(id: string, approved: boolean, auto: boolean): Promise<void>
installAgentHooks(agent: 'claude' | 'codex'): Promise<{ diff: string; confirmId: string } | { error: string }>
confirmAgentHooks(confirmId: string): Promise<{ ok: true } | { ok: false; error: string }>
removeAgentHooks(agent: 'claude' | 'codex'): Promise<void>
```

`AppSnapshot` gains `proactive: ProactiveView`:

```ts
interface ProactiveView {
  settings: ProactiveSettings
  state: ActivityState            // shown in Settings → Advanced only
  nudge: NudgeView | null
  mood: 'glow' | 'droop' | 'sleepy' | 'cheer' | null
  timer: { endsAt: number } | null
  recipes: Array<{ recipe: Recipe; lines: string[]; lastFired: number | null; snoozedUntil: string | null; needsAttention: boolean; sinceWipe: { shown: number; tapped: number; dismissed: number } }>   // lastFired and sinceWipe: from the in-memory ledger
  lastWipe: { at: number; reason: WipeReason } | null      // memory only; null after a restart
  offRecord: Record<string, ChatMessage[]>                 // per helper, memory only
  cards: RecipeCardView[]
  hooks: { claude: 'absent' | 'installed' | 'unknown'; codex: 'absent' | 'installed' | 'unsupported' }
  sensorProblem: string | null
  shownToday: number
}
```

## 13. Renderer

### 13.1 Bubble (`overlay/Bubble.tsx`)

- Anchored above the proactive helper, flipping below near the top edge. Up to 280 points wide.
- Plain text only, no Markdown. Choices are buttons, followed by a dismiss ×.
- The overlay's bubble region becomes interactive while it shows (existing `setOverlayInteractive`). It never takes focus (D6), so a tap doesn't activate Klip's panel.
- A thin bar shows the 20 s countdown. With Reduce Motion, there's no slide-in and the bar is static text ("Hides in 20 s").
- Mood: `glow` brightens the tint, `droop` lowers the ghost 6 points and slows its bob, `sleepy` half-closes the eyes, `cheer` plays the existing `done` bounce. These are idle visuals only. The ghost state machine is untouched, so a working helper still shows only real work (tenet 1).

### 13.2 Settings → Assistant → Suggestions (`panel/Proactive.tsx`; called Tips before D55)

> Superseded in layout by [docs/12](12-proactive-settings-and-motion.md): one master switch, five groups (Helping hand, Productivity, Focus, Health, Shortcut tips), a three-way "How often", and everything rarely touched under Advanced. The pact, quiet hours, distracting sites, calendar and agent hooks below still exist, now inside those groups. The text below describes the first version.

The rows are: the toggle, a helper picker, nudges per day (a stepper), quiet hours, distracting apps and sites (an editable list showing defaults), and "Connect Claude Code" / "Connect Codex" with the diff dialog. A memory row reads "Proactive memory: forgotten when you close the lid. Last wiped 9:14 (lid closed)", with a **Wipe now** button. Under Advanced: the current state and the last sample time.

**The pact**, shown the first time the toggle turns on, in four short lists:
- **I watch:** which app is in front, the window title of browsers, Mail and Calendar (matched here, never saved), how long since you last typed, and whether a meeting is on.
- **I never watch:** what you type, what's on the page, your screen, passwords.
- **I forget:** everything I noticed, when you close the lid, lock the screen, or quit. It stays on this Mac until then and is never saved to disk.
- **Leaves your Mac:** nothing, unless you tap a choice that asks me to think or look. Then that question (and, to look, a screenshot) goes to your AI app's provider, which keeps it under its own terms. That's also the only thing that costs tokens.

Buttons: "Turn on" and "Not now".

### 13.3 Routines (`panel/Routines.tsx`)

- Each row: name, its `describeRecipe` lines, an on/off switch, "Last ran 2 h ago" and "Since you opened the lid: shown 1, tapped 1" (both from the in-memory ledger, so empty after a wipe), and Snoozed or Needs attention when they apply. "Clear snoozes" sits at the bottom of the list.
- **Form:** a trigger picker, up to 4 conditions, up to 5 steps, and the without-asking checkbox. Saving goes through `saveRecipe`, which uses `parseRecipe` in main.
- **Why it fired:** the trigger and conditions that matched, from the ledger and the recipe, with no sensor values.

### 13.4 Recipe card (`panel/RecipeCard.tsx`)

The card shows in the helper's chat, like approval cards:
- title "Save this routine?"
- the `describeRecipe` lines
- a token note if any step costs tokens
- the without-asking checkbox if it applies
- Approve and Decline, with the 60 s countdown

`⌘Return` and `⌘Delete` work only while the card has focus (D30).

## 14. Built-in recipes (`shared/builtin-recipes.ts`)

Agent finished, Copying by hand, Focus streak and Doomscroll ship on; the user turns the others on in Routines.

| Name | When | If | Steps | Cooldown |
|---|---|---|---|---|
| Agent finished | `agent` `claude`/`codex`/`helper` `stop` | `idleAtLeast` 120 s | say "{agent}'s done. Want ideas for what's next?", choices: "Look at my screen" (`glance` "Suggest 3 next steps for what I'm building, from what you see"), "Not now" (`mood` `cheer`) | 15 min |
| Copying by hand | `copyLoop` (section 3.5) | | say "You’ve copied from {from} into {to} {rounds} times. Want me to do the rest?", choices: "Do the rest" (`task`, a fixed prompt: work out what's being copied and where it goes from the screen, do the rest, ask before submitting, sending, saving or deleting), "Not now" (`mood` `cheer`) | 30 min |
| Focus streak | `state` `focused` for 50 | | mood `glow`; say "50 minutes straight. Stretch?" | 60 min |
| Stuck? | `state` `idle` for 3, `from` `focused` | | say "Stuck? Want a fresh pair of eyes?", choice "Look at my screen" (`glance` "What might I be stuck on? One or two suggestions.") | 60 min |
| Doomscroll | `feed` (D76: 5 minutes of steady scrolling on a feed, or 5 minutes `distracted`) | `agents` working false | say "Five minutes here. Want a 5-minute timer?", choices "5-min timer" (`timer` 5), "Back to {app}" (`open` the last work app) | 60 min |
| TL;DR (D76) | `reading` (the same article-looking tab read for 2+ minutes; once per page) | | say "Long read? Want a 3-line TL;DR?", choice "TL;DR" (`task`: read the page with `read_page`, answer in 3 bullets) | 30 min |
| Agent still going | `state` `distracted` for 5 | `agents` working true | say "Your agent's still working. Back in 5?" | 30 min |
| ~~Inbox~~ | Removed. It guessed from a browser tab title. `builtin-inbox` is in `RETIRED_IDS`, so a stored copy is not loaded back. | | | |
| Wind down | `state` `winding_down` for 30 | | mood `sleepy`; say "It's late. Save your work?" | 1 day |
| Meeting quiet (phase D) | `meeting` `start` | | `shortcut` (user picks one that turns on Do Not Disturb), mood `sleepy` | 5 min |
| Meeting soon (phase D) | `calendar` 3 | | say "Your next meeting starts in {nextEventIn}.", choice "Open link" (`open` `eventLink`) | 5 min |

The `agents` condition always reads false until phase C, apart from Klip's own helpers, so "Agent still going" only covers Klip helpers in phase A.

## 15. Spikes

| ID | Question | Method | Pass | If it fails |
|---|---|---|---|---|
| SP-1 | Does `CGEventSourceSecondsSinceLastEventType(HIDSystemState, kCGEventKeyDown)` work without Input Monitoring permission on macOS 15 to 27? | Fresh macOS user, run `--sense`, type in TextEdit, read `keyIdleS` | Values reset on key press; no permission prompt | Use `idleS` only; `focused` becomes "input in a work app" |
| SP-2 | Window title via AX for Chrome, Safari, Arc and Firefox | Read `AXTitle` of `AXFocusedWindow` | Title matches the tab title in all 4 | Fall back to `CGWindowListCopyWindowInfo` `kCGWindowName` (needs Screen Recording, already granted) |
| SP-3 | Which process macOS asks about for calendar, mic-state and camera-state checks from the ghost-hands child | As D19 did for Speech | Prompt names Klip, no SIGABRT | Small Swift helper inside the app bundle with the usage strings |
| SP-4 | Claude Code hook event names, the settings file format, and whether hooks fire inside Klip's own `claude -p` runs | Install on a test account, run one turn | Signals arrive; Klip's own pids identified | Filter by `--settings` isolation, or skip `claude -p` children by pid |
| SP-5 | Codex hook events and config path | Same | Equivalent events | Hide "Connect Codex" |
| SP-6 | CPU of `--sense` at 2 s | Activity Monitor over 10 minutes | Under 2% of one core, combined with the classifier (PNFR-5) | Sample every 5 s; titles only on app change |
| SP-7 | Lid state and event order on close: does `AppleClamshellState` flip before `suspend`? Does closed-lid mode with a display report it? Does the `suspend` handler get 200 ms? | MacBook with and without an external display; log event times; `pmset -g log` | The wipe runs and finishes before sleep in 10 of 10 closes, and on the clamshell reading in closed-lid mode | Also wipe on `lock-screen`, which macOS sends on lid close when "Require password" is on; read the clamshell state in main with `ioreg` instead of the helper |
| SP-8 | Can Codex and Kiro CLI run one turn without saving a session or transcript to disk? | Read `codex exec --help` and Kiro's ACP `session/new` options; run a turn; list new files under `~/.codex`, `~/.kiro` and the working folder | A flag or option that leaves no new files | Off-the-record choices that think or look stay hidden for that CLI (`available()` false). The pact names the CLIs that support them |

## 16. Tests

New properties, to be added to `.kiro/steering/testing.md` when built:

| Area | Tool | Properties |
|---|---|---|
| Classifier | fast-check | Locked is always `away`; stale is always `unknown`; hysteresis; never throws |
| Recipe schema | fast-check | Invalid rejected whole; JSON round trip; proposals never carry `auto` |
| Step policy | fast-check | No token step allowed untapped; blocked apps always denied; event links always need a tap |
| Nudge budget | fast-check | Per-day cap; no nudge in meeting, full screen or quiet hours; snooze after two dismissals; pure |
| Bridge | fast-check | Malformed `recipe.propose` is rejected whole |
| Signals | fast-check | Any file over 512 bytes, with unknown values or an out-of-range time, is rejected |
| Sensor output | Hypothesis | Titles bounded and clean; every line valid JSON |
| Wipe | fast-check | For any sequence of samples, signals, nudges, taps and off-the-record messages followed by `wipe(r)` for any reason, `view()` equals the view of a fresh service with the same settings, recipes and counters: state `unknown`, no nudge, empty ledger, no off-the-record messages, no agents working |
| Wipe events | fast-check | `isWipeEvent` is true for every lid-closed, sleep, lock, shutdown and quit event, and a wipe never lowers today's count |

Unit tests:
- `hooks.ts` against recorded `~/.claude/settings.json` files: empty, with the user's own hooks, invalid JSON. Install then uninstall returns the original bytes.
- Store v3 to v4 migration.
- `StepRunner` with a fake `shell` and `execFile`: no shell strings are built, and symlinks out of `$HOME` are refused.
- `ProactiveService` with fake sensors, signals and a fake clock: the "Agent finished" scenario end to end, and turning off hides the bubble in the same tick.
- **Sentinel test** (PNFR-2): fake sensors report the window title `KIROGO-SENTINEL-7f3a` for an hour of fake time while recipes fire, a tap runs an off-the-record task against a fake backend, and the fake backend echoes the sentinel. Then `wipe('lid_closed')`. Afterwards, the bytes of the SQLite file (with its `-wal` and `-shm` files), the structured log, `proactive-tmp/` and `signals/` contain no `KIROGO-SENTINEL`, and `view()` contains none either.
- Wipe robustness: a fake `offRecord.wipe` that throws still lets steps 3 to 5 run, and proactive mode ends up off with the "couldn't finish wiping" note.
- Start-up cleanup: leftover `proactive-tmp/<id>/` folders and spool files are deleted before the controller starts.
- `ephemeralArgs('claude')` is `['--no-session-persistence']`, and the flag appears in the recorded `claude-help.txt` fixture. `ephemeralArgs` is null for CLIs that SP-8 hasn't verified.
- `controller.onRecipe` refuses proposals from off-the-record tasks with `OFF_RECORD`.

No test moves the mouse, reads real windows, or runs `shortcuts` (testing steering).

## 17. Build order

1. `shared/activity.ts`, `shared/nudge.ts`, `shared/recipes.ts` (types, parse, match, `needsTap`) with their properties.
2. `Sensors` interface, `FakeSensors`, `sense.py`, `QuartzSensors` for app, title, full screen and key idle. Spikes SP-1, SP-2, SP-6.
3. `SensorHost`, `ProactiveService` with built-in recipes (`say` and `mood` only), store v4, the bubble, the Settings section and the pact, the tray items, **the wipe with all its events, start-up cleanup and the sentinel test**, and spike SP-7. **Phase A done.**
4. Spike SP-8, `OffRecordChats`, `ephemeralArgs`, `evaluateStep`, `StepRunner`, choices with `task`/`glance` in off-the-record chats, `RecipeCards`, `recipe.propose` end to end, `propose_recipe`, Routines screen and form. **Phase B done.**
5. Spike SP-4/SP-5, `kirogo-signal`, `hooks.ts`, `SignalWatcher`, and external agents in the `agents` condition. **Phase C done.**
6. Ask for the phase D dependencies. If approved: spike SP-3, then mic, camera and calendar sensors, `meeting` state and calendar triggers. **Phase D done.**
7. On each phase's merge: record decisions in `02-high-level-design.md` (P4 as D31, P5 as D32, and so on), update `08-backlog.md` item 2.7, and add the new properties to `testing.md`.
