# first-run-path: design

## Overview

`SetupSteps.tsx` becomes a small state view driven by one pure function, `setupView(snap)`, which decides which step is open and what each line says. Main adds a progress field to `Setup`. The practice offer moves onto the setup screen as its last panel; the chat's card stays.

```mermaid
flowchart LR
    main["main: backend check, ghost-hands start"] --> setup["Setup (snapshot)"]
    setup --> view["shared/setup-view.ts setupView() (pure)"]
    view --> ui["SetupSteps.tsx"]
    ui -->|"acceptDisclosure / recheckSetup / setBackend"| main
    ui -->|"startPractice / skipPractice"| main
```

## Data models

`Setup` in `shared/ipc.ts` gains:

```ts
/** Preparing ghost-hands on first launch. null when not preparing. */
ghostHandsProgress: { phase: 'python' | 'install' | 'start'; done: number | null; total: number | null; startedAt: number } | null
/** Why preparing failed, when it did. The plain text still goes in ghostHandsProblem. */
ghostHandsCause: 'network' | 'disk' | 'blocked' | 'other' | null
```

New pure file `app/src/shared/setup-view.ts`:

```ts
export type StepId = 'ai' | 'tools' | 'data'
export type StepState = 'done' | 'active' | 'todo' | 'failed'
export interface StepView { id: StepId; state: StepState; title: string; summary: string | null }
export interface SetupView {
  steps: StepView[]
  /** The step to expand: the first that is not done. null when all are done. */
  open: StepId | null
  /** 1-based, for "Step 2 of 3". */
  position: number
  /** All done and the practice is still on offer. */
  finale: 'practice' | 'out_of_limit' | null
}
export function setupView(snap: AppSnapshot, now: number): SetupView

/** Sort a failure by cause from the output of the tool that failed. Pure; tested with recorded output. */
export function causeOf(output: string): 'network' | 'disk' | 'blocked' | 'other'

/** Which AI app to recommend first: Kiro, unless another is already installed. */
export function recommended(backends: readonly BackendInfo[]): BackendId
```

`causeOf` patterns (case-insensitive), first match wins: `ENOSPC|No space left` → disk; `ENOTFOUND|ECONNRESET|ETIMEDOUT|network|dns|Failed to fetch|Could not resolve` → network; `EACCES|EPERM|Operation not permitted|quarantine|Gatekeeper` → blocked; else other. Keep three or four recorded outputs as fixtures in `app/src/main/__fixtures__/`.

`shared/privacy.ts` gains the disclosure as data, used by both the setup step and Settings → Privacy:

```ts
export const DISCLOSURE = {
  sent: 'Your messages, and the text and controls of the app in front.',
  sentAfterYes: 'A picture of your screen, only after you say yes, once per task.',
  staysHere: 'Your chats and history stay on this Mac. Screenshots are never saved.',
  neverRead: 'Password fields are never read or typed into.',
} as const
export function disclosureTo(aiAppName: string): string
// "It goes to {Kiro CLI}, and from there to the company that runs its model."
```

Check each sentence against the code before shipping: `docs/features.md` "Text first" and Settings → Privacy are the references. `ui-words.test.ts` or `docs-facts.test.ts` should cover the new strings if they contain counted facts.

## Main process

Where ghost-hands is prepared and probed (find it from `ghostHandsProblem` in `controller.ts` and `ghost-hands.ts`):

1. Before the probe, run the environment build as its own step and parse its output line by line into `{ phase, done, total }`. `uv sync` prints package counts; when a line does not parse, keep the last phase and leave `done` and `total` null. Throttle updates to one every 250 ms (the snapshot sender already throttles at 60 ms; this avoids needless work).
2. On failure, set `ghostHandsCause = causeOf(output)` and `ghostHandsProblem` to the plain message for that cause. Keep the last 40 lines, redacted, for "Show details", fetched by a request/response IPC call `getSetupLog()` and not put in the snapshot.
3. "Try again" calls the existing `recheckSetup`.

This is tasks 6.1 and 6.2 of the old spec. Read that spec's `design.md` for the `UV_PROJECT_ENVIRONMENT` detail before starting, and follow it.

## UI

### Screen structure

The setup screen keeps its place: it is what `Chat` renders when `!isReady(snap)`. It is one centered column, `max-width: 520px`, `padding: var(--space-6) var(--space-4)`, scrolling inside `panel__body`.

Wide panel (680 px and up):

```
┌───────────────┬──────────────────────────────────────────────────────────────┐
│ Klip          │                                                              │
│               │                       (app icon 64)                          │
│ AGENTS        │                      Wake up Klip                            │
│ ● Klip        │              Three things to set up, once.                   │
│               │                      Step 2 of 3                             │
│               │                                                              │
│               │  ┌────────────────────────────────────────────────────────┐  │
│               │  │ ✓  Kiro CLI is ready                           Change  │  │
│               │  ├────────────────────────────────────────────────────────┤  │
│               │  │ ◐  Desktop tools                                       │  │
│               │  │    Installing desktop tools…  14 of 31                 │  │
│               │  │    ▓▓▓▓▓▓▓▓▓▓▓▓░░░░░░░░░░░░░░░░                        │  │
│               │  │    This happens once. It needs the internet the first  │  │
│               │  │    time.                                               │  │
│               │  ├────────────────────────────────────────────────────────┤  │
│               │  │ 3  Where your data goes                              ▸ │  │
│               │  └────────────────────────────────────────────────────────┘  │
│               │                                                              │
│               │                      [ Check again ]                         │
└───────────────┴──────────────────────────────────────────────────────────────┘
```

Narrow panel: the same column at full width with `padding: var(--space-4) var(--space-3)`. Nothing else changes.

Rules:

- The three steps sit in one card: `background: var(--surface-1)`, `border: 1px solid var(--line)`, `border-radius: var(--radius-m)`, rows divided by `border-top: 1px solid var(--line)`.
- Step header row: `padding: var(--space-3) var(--space-4)`, `gap: var(--space-3)`, `min-height: 48px`. A 24 px mark, then the title (`var(--text-body)`, `var(--weight-semibold)`), then a right-aligned action or chevron.
- Marks: done is a filled circle in `var(--done-text)` with a check in `var(--surface-1)`. Active is the existing `.spinner`. To do is the number in a 24 px circle with a `var(--line-strong)` border and `var(--text-3)` text. Failed is an exclamation in `var(--danger-text)`.
- A done step is one line. Its title becomes its summary ("Kiro CLI is ready"), in `var(--text-2)`.
- The open step's body: `padding: 0 var(--space-4) var(--space-4)`, indented so its left edge lines up with the title (mark width plus gap).
- "Step 2 of 3": `var(--text-caption)`, `var(--text-3)`, centered under the intro, `margin-bottom: var(--space-4)`.
- Open and close: animate `grid-template-rows` from `0fr` to `1fr` over `var(--dur)` with `var(--ease-out)`. Off under reduced motion.
- "Check again" stays under the card, `btn btn--secondary`, as today.

### Step 1 body, no AI app installed

```
│ 1  Connect an AI app                                             │
│    Klip uses an AI app you sign in to. It has no AI of its own.  │
│                                                                  │
│    ┌──────────────────────────────────────────────────────────┐  │
│    │ Kiro CLI                                    Recommended  │  │
│    │ 1. [ Open the install page ↗ ]                           │  │
│    │ 2. Sign in:  kiro-cli login                    [ Copy ]  │  │
│    │ Paste it in Terminal, sign in, then come back.           │  │
│    │ Klip checks by itself.                                   │  │
│    └──────────────────────────────────────────────────────────┘  │
│    ▸ Use another (Claude Code, Codex CLI)                        │
│                                                                  │
│    ◌ Looking for an AI app…                                      │
```

- The recommended box: `background: var(--surface-2)`, `border-radius: var(--radius-s)`, `padding: var(--space-3)`.
- "Recommended": a small pill, `background: var(--accent-soft)`, `color: var(--accent-text)`, `border-radius: var(--radius-full)`, `padding: 2px var(--space-2)`, `var(--text-caption)`.
- The two actions are numbered because order matters. "Open the install page" is `btn btn--secondary btn--small` and is a link (`<a target="_blank" rel="noreferrer">`), as today. The command row reuses `CopyCommand`.
- "Use another" is a `<details>`; inside, the other two apps use the same box without the pill.
- The last line shows while polling: a small spinner and "Looking for an AI app…", `var(--text-3)`. It becomes the done line when one is found.
- Texts and URLs come from `CLI_HELP` in `shared/cli-help.ts`, as today.

### Step 1 body, installed with a problem

```
│ !  Kiro CLI needs you to sign in                                 │
│    Sign in:  kiro-cli login                            [ Copy ]  │
│    Paste it in Terminal, sign in, then come back.                │
│    ▸ Use another AI app                                          │
```

The heading is the app's `problem` text when it reads as a sentence; otherwise "{App} isn't ready" with the problem under it.

### Step 1 done, with more than one ready

"Change" opens a radio group in place:

```
│ ✓  Kiro CLI is ready                                      Done   │
│    ( • ) Kiro CLI                                                │
│    (   ) Claude Code                                             │
│    Each agent can use a different one later, in its profile.     │
```

Picking one calls the existing call that sets the default AI app (find it in `Settings.tsx`; the old step had a "Choose a different CLI" button that opened Settings). "Done" closes the group.

### Step 2 body

Preparing: the progress line, the bar, and after 20 seconds the "happens once" line.

- Bar: 4 px tall, `border-radius: var(--radius-full)`, track `var(--surface-3)`, fill `var(--accent)`. Determinate: width from `done / total`. Indeterminate: a 30% wide fill sliding left to right over 1.4 s with `var(--ease-wave)`; under reduced motion, a static 100% fill at 40% opacity.
- The count ("14 of 31") uses tabular numbers.

Failed:

```
│ !  Desktop tools                                                 │
│    Klip couldn't download its desktop tools. Check your          │
│    internet connection.                                          │
│    [ Try again ]   ▸ Show details                                │
```

"Show details" reveals a `<pre>` (`max-height: 160px`, `overflow: auto`, `var(--text-caption)`, monospace, `background: var(--surface-0)`, `border-radius: var(--radius-s)`, `padding: var(--space-2)`, focusable) and a "Copy details" button.

### Step 3 body

```
│ 3  Where your data goes                                          │
│    Sent to Kiro CLI, and from there to the company that runs     │
│    its model:                                                    │
│      • Your messages, and the text and controls of the app in    │
│        front.                                                    │
│      • A picture of your screen, only after you say yes, once    │
│        per task.                                                 │
│    Stays on this Mac:                                            │
│      • Your chats and history. Screenshots are never saved.      │
│    Never:                                                        │
│      • Password fields are never read or typed into.             │
│                                                                  │
│                                              [ I understand ]    │
```

- Three short labeled groups, not one paragraph. Labels in `var(--text-2)`, `var(--weight-medium)`; items in `var(--text-1)`.
- The button is `btn btn--primary`, right-aligned.
- Requirement 3.6: when step 2 is still preparing, step 3 is also expanded (two bodies open). `setupView` returns `open: 'tools'` and the component also opens `data` when `tools` is `active` and `data` is `todo`.

### The finale

Replaces the step card when all three are done and the practice is on offer:

```
│                       (Klip mascot, 88, waving)                  │
│                          You're set.                             │
│                    Watch an agent work first?                    │
│                                                                  │
│    It opens a practice form and a practice receipt, fills in     │
│    the form, and asks before the last step. Nothing of yours     │
│    is touched.                                                   │
│                                                                  │
│    macOS will ask for two permissions when it starts:            │
│      • Accessibility, to read button names and move the mouse    │
│      • Screen Recording, to see the screen                       │
│                                                                  │
│              [ Skip to chat ]   [ Try a practice task ]          │
│                                                                  │
│    ✓ Kiro CLI   ✓ Desktop tools   ✓ Data                         │
```

- The mascot uses the existing `Ghost` component with `wave`, the selected agent's look.
- Heading: `var(--font-heading)`, `var(--text-display)`. Sub-heading: `var(--text-title)`, `var(--text-2)`.
- Buttons: secondary left, primary right, `gap: var(--space-3)`, centered. Focus lands on the primary button when the finale appears, if focus was on the setup screen.
- The three-check line at the bottom is the collapsed record of the steps, `var(--text-caption)`, `var(--text-3)`.
- Out of limit (Requirement 5.5): the body text is replaced by "{App} has used all of its limit, so the practice task can't run right now." with one button, "Go to chat".

How the finale is reached: `Chat` renders `SetupSteps` while `!isReady(snap)`. Extend that condition to also hold while `snap.setup.practice === 'offered'` **and** the user has not yet seen the finale in this run. Track "seen" in component state lifted to `Panel` (not stored), so a user who quits at the finale gets the empty chat's practice card next time, which is the existing behavior.

## Error handling

- The backend check throws: step 1 shows "Klip couldn't look for AI apps." with "Check again". No stack trace.
- Progress lines that don't parse: ignored; the bar stays indeterminate.
- `getSetupLog()` fails: "No details available."

## Security and privacy check

- No command is run for the user. Install pages open in the browser through the existing new-window rule (http and https only).
- The setup log is redacted before it reaches the renderer and is fetched on request, not broadcast.
- The disclosure text change makes the statement narrower and more exact. It must not promise more than the code does: confirm that an image is never sent without the per-task yes for every path (`screenshotsOk` in `controller.ts` lists the exceptions: looks the user started themselves, and local models). Mention those two in "Learn more".

## Testing

- `shared/setup-view.test.ts`: a table of snapshots to expected `open`, `position` and `finale`; properties: `open` is always the first step that is not done; `finale` is non-null only when every step is done; `position` is between 1 and 3.
- `causeOf`: recorded outputs for each cause; property: never throws on any string.
- `recommended`: Kiro when none installed; the installed one when exactly one is.
- Component tests (after spec 05): each state of each step; the finale; focus does not move when the user is in another step.
- Manual, on a clean macOS account (the old spec's task 11 asks for five timed runs; do at least one here): no CLI → install → sign in → tools build → disclosure → practice task finished. Write down the time.
