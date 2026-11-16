# first-run-path: requirements

## Introduction

A new user opens Klip and sees "Wake up Klip" with three numbered steps (`SetupSteps.tsx`). It works, and it has four weak spots:

1. **Step 1 is a wall.** With no agent CLI, it lists three CLIs, each with an install link and a sign-in command, with equal weight. The README says Kiro CLI is the first choice; the screen doesn't.
2. **Step 2 is silent.** "Desktop tools" shows a check or an error. While the Python environment builds on first launch there is no progress, and a failure shows whatever string came back.
3. **Step 3 overstates.** It says the agent CLI "sends screenshots". Since text-first (D70) a picture is sent only after a yes.
4. **The end is a jump.** When the last step completes, the screen is replaced by the empty chat, where a practice card sits among other things. The path from "set up" to "first task" is not one screen.

The practice task, its kit and the permission hop are already built (`first-run-and-release` tasks 1 to 3.1). This spec changes the setup screen around them. Target, from the PR/FAQ: a first finished task in under ten minutes with a bring-your-own CLI.

No new dependency. Klip still never runs a shell command for the user; sign-in commands are copied, not run.

## Glossary

- **AI app**: what the UI calls an agent CLI (Kiro CLI, Claude Code, Codex CLI).
- **Desktop tools**: what the UI calls ghost-hands.
- **Practice task**: the made-up receipt and expense form (`startPractice`).

## Requirements

### Requirement 1: One step at a time

**User Story:** As a new user, I want to see the one thing to do next, so that I am not reading three steps at once.

#### Acceptance Criteria

1. THE setup screen SHALL show every step's title and state, and SHALL expand only the first step that is not done.
2. WHEN a step becomes done, THE screen SHALL collapse it to one line with a check and expand the next one, with no click.
3. A done step SHALL show what was found in its one line, for example "Kiro CLI is ready" or "Desktop tools are ready".
4. THE user SHALL be able to open a done step again to change it (step 1 only: choose a different AI app).
5. THE screen SHALL show progress as "Step 2 of 3" in text.

### Requirement 2: Connect an AI app, with a recommended choice

**User Story:** As a new user without an agent CLI, I want one recommended choice and plain steps, so that I can get going without comparing three tools.

#### Acceptance Criteria

1. WHEN no AI app is installed, THE step SHALL show Kiro CLI first, marked "Recommended", with its two actions: open the install page, and copy the sign-in command.
2. Claude Code and Codex CLI SHALL be listed under a "Use another" disclosure, closed by default.
3. WHEN one or more AI apps are installed and signed in, THE step SHALL be done with no click, choosing by the existing rule (`setup.selected`).
4. WHEN more than one AI app is ready, THE done line SHALL offer "Change", which lists the ready ones as radio options. Picking one SHALL take effect at once.
5. WHEN an AI app is installed but has a problem (not signed in, too old), THE step SHALL show that app's problem text and its sign-in command, and SHALL NOT show the install link for it.
6. THE step SHALL re-check by itself every 3 seconds while it is the open step and the panel is visible, and SHALL also offer "Check again".
7. THE copy button SHALL say what happens next: "Paste it in Terminal, sign in, then come back. Klip checks by itself."

### Requirement 3: Desktop tools show progress and plain failures

**User Story:** As a new user, I want to see that Klip is setting itself up, so that a slow first launch does not look frozen.

#### Acceptance Criteria

1. WHILE the desktop tools are being prepared, THE step SHALL show a progress line with a phase in plain words: "Getting Python…", "Installing desktop tools…", "Starting…".
2. WHEN the phase reports a count (packages done of total), THE step SHALL show a determinate bar. Otherwise it SHALL show an indeterminate one.
3. WHEN preparing takes longer than 20 seconds, THE step SHALL add "This happens once. It needs the internet the first time."
4. IF preparing fails, THEN THE step SHALL show one of four plain messages by cause, and a "Try again" button:
   - network: "Klip couldn't download its desktop tools. Check your internet connection."
   - disk: "There isn't enough free space to set up the desktop tools."
   - blocked: "Something on this Mac blocked the desktop tools from starting."
   - other: "The desktop tools didn't start."
5. A failure SHALL also offer "Show details", which reveals the last lines of the log and a "Copy details" button. The log SHALL NOT contain tokens or the bridge token; redact with `redactSecrets` from `shared/text-budget.ts` before showing.
6. THE user SHALL be able to read step 3 and accept it while step 2 is still preparing.

### Requirement 4: The disclosure says what is true

**User Story:** As a new user, I want an accurate statement of what leaves my Mac, so that I can decide with the facts.

#### Acceptance Criteria

1. THE disclosure SHALL say, in this order: what is sent (your messages, and the text and controls of the app in front), what is sent only after a yes (a picture of your screen), what stays on this Mac (chats, history), and what is never read (password fields).
2. THE disclosure SHALL name the chosen AI app ("…to Kiro CLI, and from there to its company").
3. THE text SHALL match Settings → Privacy. Both SHALL come from one constant in `app/src/shared/privacy.ts`.
4. THE button SHALL read "I understand".
5. THE disclosure SHALL have a "Learn more" link that opens Settings → Privacy after setup, or a short inline expansion during setup.

### Requirement 5: Setup ends at the practice task

**User Story:** As a new user, I want setup to end with a clear first thing to try, so that I see Klip work within a minute of finishing.

#### Acceptance Criteria

1. WHEN the last step completes AND `setup.practice` is `offered`, THE same screen SHALL show a final panel: "You're set. Watch an agent work?" with "Try a practice task" (primary) and "Skip to chat" (secondary).
2. THE final panel SHALL say what will happen: it opens a practice form and a practice receipt, fills in the form, and asks before the last step; macOS will ask for two permissions; nothing of the user's is touched.
3. WHEN "Try a practice task" is chosen, THE existing `startPractice` SHALL run, and the screen SHALL become the chat.
4. WHEN "Skip to chat" is chosen, THE existing `skipPractice` SHALL run. The practice SHALL remain available in Settings, as today.
5. WHEN the agent is out of its limit, THE final panel SHALL NOT offer the practice task. It SHALL say why and go to chat. (Same rule as spec 02, Requirement 3.)
6. THE practice card in the empty chat SHALL stay for users who reached the chat another way (an existing install updated to this version).

### Requirement 6: Accessibility and motion

#### Acceptance Criteria

1. Step state SHALL be in text for screen readers ("done", "in progress", "to do"), as it is today.
2. WHEN a step completes, THE change SHALL be announced once ("Kiro CLI is ready. Step 2 of 3: Desktop tools").
3. Focus SHALL move to the newly opened step's heading only if focus was inside the step that just closed. It SHALL never be pulled from a control the user is using in another step.
4. The progress bar SHALL have `role="progressbar"` with `aria-valuenow` when determinate and `aria-busy` on the step when not.
5. Expand and collapse animations SHALL be off under `prefers-reduced-motion`.
