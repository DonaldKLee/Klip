# Requirements Document

## Introduction

Proactive mode lets a Klip agent notice what the user is doing and offer one specific, useful thing at the right moment. The first version exists: sensors, a local activity classifier, routines, a daily budget, the pact, off-the-record tasks and wipes (`docs/09-proactive-mode-hld.md`, `docs/10-proactive-mode-lld.md`).

This spec makes that version worth keeping on. It has three goals:

1. **Not annoying.** Most signals never become a bubble. The ones that do arrive at a pause and back off when ignored.
2. **Useful to a heavy AI user.** Watching the user's agents comes first, because those signals are verified facts, not guesses.
3. **Fewer screenshots.** After a tap, Klip reads the structure and text of the window through the AX tree, and takes a screenshot only when that isn't enough.

This spec carries out `docs/11-clippy-reborn.md` and keeps its numbers (back-off ladder, pause gate, grace period, success measures). Where they differ, this spec wins and the doc is updated with the change (Requirement 16).

The tenets in `.kiro/steering/product.md`, the rules in `.kiro/steering/security.md` and the proactive tenets in `docs/09-proactive-mode-hld.md` section 3 all still apply. Nothing here weakens them.

## Glossary

- **Nudge**: a bubble from the proactive helper, with at most three choices. It never takes focus.
- **Ambient cue**: a signal that needs no bubble: a badge, a mood, a dot or the menu bar mark.
- **Routine**: a stored recipe with a trigger, conditions, steps and a cooldown.
- **Signal class**: how sure Klip is. **Fact**: verified by a tool or a timestamp. **Inference**: a guess from patterns. **Wellbeing**: a comment on the user's habits.
- **Tap**: the user clicking a choice on a nudge.
- **Reaction**: how the user responded to a nudge: tapped, dismissed or ignored (left to time out).
- **Preference memory**: stored reactions per routine. It never holds titles, content or clock times.
- **Proactive context**: everything learned since the last wipe. It lives in memory only.
- **Structured read**: text and structure of the focused window, taken from the AX tree on request.
- **Pause**: at least 4 seconds since a key press and at least 2 seconds since any input.
- **Not now**: a soft no, from ×. It counts like a nudge left to time out, and starts the 30-minute grace.
- **Less often**: a dismissal. It moves the routine one step down the ladder.

## Requirements

### Requirement 1: Attention ladder

**User Story:** As a user, I want Klip to use the quietest signal that does the job, so that it rarely interrupts me.

#### Acceptance Criteria

1. THE System SHALL give every routine one attention level: silent, ambient, or bubble.
2. WHEN a routine at the ambient level fires, THE System SHALL show an ambient cue without showing a bubble or spending the daily budget.
3. WHEN a fact can be shown as an ambient cue, THE System SHALL show it that way first, and SHALL use a bubble only under the rules in Requirement 7.
4. THE System SHALL show at most one bubble at a time.
5. THE System SHALL NOT use sound, a looping animation, or a change of keyboard focus to draw attention to a nudge.

### Requirement 2: Signal classes and defaults

**User Story:** As a user turning proactive mode on, I want the first things I see to be correct and useful, so that I keep it on.

#### Acceptance Criteria

1. THE System SHALL record a signal class for every built-in routine.
2. WHEN proactive mode is first turned on, THE System SHALL enable only routines of the Fact class, plus the copy loop routine.
3. THE System SHALL ship Wellbeing routines switched off.
4. WHERE the user has already changed a routine's switch, THE System SHALL keep their choice across updates.
5. THE System SHALL NOT turn a routine on as part of an update.
6. WHEN the user turns proactive mode on and has picked no helper, THE System SHALL use the first agent as the proactive helper.

### Requirement 3: Natural pause gate

**User Story:** As someone typing, I want nudges to wait for a pause, so that they never break my train of thought.

#### Acceptance Criteria

1. WHILE no Pause has started, THE System SHALL NOT show a nudge.
2. WHEN there has been no input of any kind for over 300 seconds, THE System SHALL NOT show an Inference or Wellbeing nudge, unless the user is watching a distracting site.
3. WHEN a nudge passes its other checks but no pause has started, THE System SHALL hold it for up to 120 seconds and then drop it.
4. THE System SHALL hold at most one nudge, in memory only, and SHALL clear it on a wipe.
5. IF a held nudge's trigger is no longer true when the pause comes, THEN THE System SHALL drop it.

### Requirement 4: Never at a bad time

**User Story:** As a user in a meeting, test or demo, I want Klip to stay out of the way, so that I can trust it around other people.

#### Acceptance Criteria

1. WHILE the microphone or camera is in use, a meeting is active, or the front window is full screen, THE System SHALL NOT show a nudge. The one exception is a routine about distracting sites, which the user must turn on: watching one full screen is the moment it's for.
2. WHILE any agent holds the desktop, THE System SHALL NOT show a nudge.
3. WHILE quiet hours are active, THE System SHALL NOT show an Inference or Wellbeing nudge.
4. WHEN the Mac wakes or unlocks, THE System SHALL NOT show an Inference or Wellbeing nudge for 5 minutes.
5. WHILE study mode is on, THE System SHALL NOT show any nudge, and SHALL NOT take any proactive look at the screen.
6. WHEN the user turns study mode on, THE System SHALL keep it on until they turn it off or the end time they picked arrives.
7. WHEN a watched window title contains a term from the study terms list, THE System SHALL treat study mode as on while that window is in front.

### Requirement 5: Budget and back-off

**User Story:** As a user who says no, I want Klip to listen, so that I never have to say no twice for the same reason.

#### Acceptance Criteria

1. WHEN a user dismisses a nudge, THE System SHALL move that routine one step down the ladder: normal, 1 day, 3 days, 1 week, 1 month, retired.
2. WHEN a user taps a nudge, THE System SHALL move that routine one step back up the ladder.
3. WHEN a routine gets three soft nos in a row (ignored or Not now), THE System SHALL count that as one dismissal.
4. WHEN a user chooses Not now or Less often, THE System SHALL show no Inference or Wellbeing nudge for 30 minutes.
5. WHEN three Inference or Wellbeing nudges in a row get no tap, excluding any Klip took away itself, THE System SHALL show none of those classes for the rest of the local day.
6. WHEN a user dismisses more than half of the nudges shown in a week, THE System SHALL lower the daily cap by one, to a minimum of 1, and SHALL say so in Settings.
7. WHEN a routine has been shown at least 3 times in a part of day, and dismissed or ignored at least twice as often as tapped there, THE System SHALL NOT show it in that part of day.
8. THE System SHALL NOT silently reset any back-off, retirement or lowered cap.
9. THE System SHALL NOT spend the daily budget on a Fact shown as an ambient cue.

### Requirement 6: Explain and exit

**User Story:** As a user, I want to know why a nudge appeared and stop it in one step, so that I stay in charge.

#### Acceptance Criteria

1. THE System SHALL offer "Not now", "Less often" and "Never show this" on every nudge, one click from the bubble.
2. WHEN a user chooses "Never show this", THE System SHALL retire that routine at once.
3. WHEN a user asks why a nudge appeared, THE System SHALL show the routine's trigger in plain words, using only stored routine text and never window titles.
4. THE System SHALL provide "Quiet for an hour" in the menu bar and the quick bar.
5. THE System SHALL provide a global shortcut that pauses and resumes proactive mode.
6. THE System SHALL list every stored reaction in Settings under "What I've learned", with Forget per routine and Forget everything.
7. THE System SHALL add a line to the panel for each nudge, so that screen readers get it. These lines are memory only and are wiped with the rest of the context.

### Requirement 7: Watching the user's agents

**User Story:** As someone who runs several agents at once, I want to know when one needs me, so that none of them sits waiting.

#### Acceptance Criteria

1. WHEN a connected agent reports `waiting`, THE System SHALL show an ambient cue within 3 seconds, every time it reports it.
2. WHEN that agent is still waiting after 2 minutes, and the user is in another app, THE System SHALL show a bubble that names the agent.
3. WHEN a connected agent reports `stop`, THE System SHALL show a bubble that names the agent at the next pause, every time, holding it for up to 10 minutes while Klip is busy or the user is away. The daily budget, cooldowns and learned wrong-time rules SHALL NOT apply to it (changed by `agent-signal-reliability`).
4. WHEN several agents wait at once, THE System SHALL combine them into one nudge.
5. WHEN a usage window is projected to run out within 20 minutes at the current rate, THE System SHALL show an ambient cue, and a bubble if an agent is working.
6. IF an agent CLI has no `waiting` signal, THEN THE System SHALL say so where the agent is connected, and SHALL NOT imply the watch covers it.
7. THE System SHALL NOT read an agent's prompts, replies or tool input to do any of this.

### Requirement 8: Stuck

**User Story:** As a student, I want a hint when I've really stopped making progress, so that help arrives only when it helps.

#### Acceptance Criteria

1. WHEN the user has moved the mouse or scrolled in one window for at least 5 minutes without typing, THE System MAY offer help.
2. WHEN all input has stopped, THE System SHALL treat the user as away, not stuck.
3. WHEN the user taps "Give me a hint" in a window matching the study terms list, THE System SHALL ask the agent for a hint and not a finished answer.
4. THE System SHALL keep this routine off by default until the user turns it on.

### Requirement 9: Form help

**User Story:** As someone filling out a long form, I want Klip to offer help, so that I don't retype what's already in a document.

#### Acceptance Criteria

1. WHEN focus has moved through at least four different editable fields in one window within 3 minutes, and a pause has started, THE System SHALL offer help once for that window.
2. WHEN that pattern comes with a copy loop, THE System SHALL treat the signal as stronger and SHALL NOT wait for a second round of fields.
3. THE System SHALL read only the role of the focused element to detect this, and never its value.
4. IF the window holds a secure text field, or is in a blocked app, THEN THE System SHALL NOT offer form help.
5. IF a field's label or the window title matches the sensitive terms list, THEN THE System SHALL NOT offer form help in that window.
6. WHEN a form task runs, THE System SHALL stop for approval before any Submit, whatever the approval mode.
7. WHEN form help runs, THE System SHALL say which values it will enter and where each came from before it enters them.
8. IF field roles can't be read in a browser, THEN THE System SHALL fall back to the window title match in `docs/11-clippy-reborn.md` section 4.

### Requirement 10: Developer signals

**User Story:** As a developer, I want to hear about failures I would otherwise miss, so that I don't lose time waiting on something already broken.

#### Acceptance Criteria

1. THE System SHALL offer an opt-in shell hook, installed with the same diff, backup and confirm flow as agent hooks.
2. WHEN the same command fails three times in 10 minutes, THE System SHALL offer help.
3. WHEN a command that ran for at least 2 minutes finishes while the user is in another app, THE System SHALL show an ambient cue.
4. THE System SHALL record only a local hash of the command, its exit code and its duration, and SHALL NOT read the command text or its output.
5. THE System SHALL NOT send the hash anywhere, and SHALL wipe it with the rest of the proactive context.

### Requirement 11: Structured read before screenshots

**User Story:** As a privacy-minded user, I want agents to read the window instead of photographing my screen, so that less leaves my Mac and tasks use fewer tokens.

#### Acceptance Criteria

1. WHEN an agent looks at the screen, THE System SHALL offer a structured read of the focused window through the AX tree.
2. THE System SHALL instruct Glance and proactive tasks to start with a structured read, and to take a screenshot only if that isn't enough.
3. THE System SHALL report how complete a structured read is, and SHALL mark it `partial` when images, canvases or too little text suggest that something is missing.
4. WHEN a structured read is `partial`, THE agent MAY take a screenshot under the existing rules.
5. THE System SHALL include visible text, headings, links, field labels and non-secure field values, up to a fixed size limit.
6. THE System SHALL NOT read the value of a secure text field.
7. THE System SHALL NOT read raw page HTML, cookies, storage or hidden form inputs.
8. THE System SHALL run structured reads through the policy engine as `observe` actions, so that blocked apps stay blocked in every mode.
9. THE System SHALL record in the action log whether each observation included a screenshot, text, or both.
10. THE System SHALL NOT take a structured read for proactive detection. Reads happen only after a user message or a tap.

### Requirement 12: Untrusted screen text

**User Story:** As a user letting an agent read web pages, I want hidden text on a page to be unable to steer it, so that a bad page can't act through Klip.

#### Acceptance Criteria

1. THE System SHALL mark structured read text as untrusted data when returning it to the agent.
2. WHEN a task was started from a nudge, THE System SHALL judge its actions under at least "Ask before important steps", even when Full access is on.
3. THE System SHALL keep the policy engine as the enforcement point. A prompt alone SHALL NOT count as a control.
4. THE System SHALL NOT create a routine from text found in a structured read.
5. IF a structured read contains text that is outside the visible window area, THEN THE System SHALL leave that text out.

### Requirement 13: Nudge wording

**User Story:** As a user, I want nudges to say something specific, so that I can decide in a second.

#### Acceptance Criteria

1. THE System SHALL limit nudge text to 12 words, stating the fact or the offer.
2. THE System SHALL make every Inference nudge offer one action that Klip can do now.
3. THE System SHALL NOT use guilt, jokes about the user's habits, tutorials or "Did you know" text.
4. THE System SHALL NOT put window titles, page text or other screen content in nudge text.
5. THE System SHALL lead each choice with a verb.

### Requirement 14: Privacy and the pact

**User Story:** As a user, I want to know exactly what is watched, so that I can agree to it knowingly.

#### Acceptance Criteria

1. WHEN proactive mode starts noticing or keeping anything new, THE System SHALL raise the pact version and ask the user to accept again before using it.
2. THE System SHALL keep Proactive context in memory only, and SHALL keep the existing wipe events.
3. THE System SHALL store only reactions in preference memory: counts, ladder level, "never", and part-of-day counts.
4. THE System SHALL make 0 model calls without a tap or a user message.
5. THE System SHALL send no sensor data off the Mac.

### Requirement 15: Measuring it locally

**User Story:** As the builder, I want to see whether proactive mode is useful, so that I can cut what isn't.

#### Acceptance Criteria

1. THE System SHALL show tap rate per routine in Settings, computed from preference memory.
2. THE System SHALL NOT send these numbers anywhere.
3. THE System SHALL target a tap rate of at least 30%, a Never rate under 10% per routine after a week, and at most one bubble per active hour.
4. IF a built-in routine's tap rate stays under 10% after 20 showings in testing, THEN the team SHALL remove it or move it to off by default.

### Requirement 16: Docs stay true

**User Story:** As a maintainer, I want one accurate source of truth, so that the plan and the code agree.

#### Acceptance Criteria

1. WHEN a decision here changes a doc, THE change SHALL update `docs/09-proactive-mode-hld.md`, `docs/10-proactive-mode-lld.md` and `docs/11-clippy-reborn.md` as needed.
2. THE change SHALL record a new decision in `docs/09-proactive-mode-hld.md` for reading window text after a tap, and for nudge tasks never running under Full access.
