# Requirements Document

## Introduction

Klip should learn how the user works, offer to save repeated work as a Routine, offer to run a Routine at the moment it is usually run, and keep what it learned in a Markdown file the user can read and edit. Full design: `docs/20-habit-memory.md`. This changes documented privacy properties (proactive tenet 3 "forget on close", PNFR-2 "nothing derived from sensors on disk", preference memory "no clock times or days of the week"), so it needs decision D68 in `docs/02-high-level-design.md`, and it is opt-in behind its own pact.

It also renames two UI words: Actions become **Routines**, and Routines become **Scheduled**. Code names do not change.

## Glossary

- **Routine**: a saved task run with Run now (an action file, D64).
- **Scheduled**: a routine file with a schedule (D55).
- **Log**: `<userData>/habits/log.jsonl`, facts only.
- **habits.md**: the readable, editable file generated from the log.
- **Tombstone**: the id of a pattern the user deleted; stored in the store, never offered again.
- **Habitual Routine**: a Routine with at least 3 runs from the same place, 2 in the same part of day.
- **Site label**: a name from the user-visible watch list, such as "Gmail". Never a URL or a title.

## Requirements

### Requirement 1: Naming

**User Story:** As a user, I want plain names: Routines are tasks I run, Scheduled are the ones that run on their own.

#### Acceptance Criteria

1. THE UI SHALL call saved tasks (action files) "Routines" and scheduled routine files "Scheduled", in the sidebar, quick bar, Settings, run screens, errors, Hey Klip answers and docs facts.
2. THE code, file formats, folders, IPC channel names and decision numbers SHALL NOT change.
3. THE vocabulary test SHALL fail on the old pairing and pass on the new one.
4. A Routine row SHALL offer **Schedule it**, which copies the file into the scheduled folder with a `schedule` line and leaves the Routine in place.

### Requirement 2: Opt-in and control

**User Story:** As a user, I want to decide whether Klip remembers my habits, and to wipe it any time.

#### Acceptance Criteria

1. THE habit memory SHALL be off by default; while off, THE System SHALL log nothing, make no habit offers and create no file under `habits/`.
2. WHEN the user turns it on, THE System SHALL show the pact (version 2) listing the logged fields and what is never recorded, and SHALL turn it on only after acceptance.
3. THE menu bar pause SHALL stop logging as well as offers.
4. WHEN the user presses **Forget everything**, THE System SHALL delete the log, `habits.md` and the tombstones within one second.
5. WHEN the user turns habit memory off, THE System SHALL do the same after a confirmation.

### Requirement 3: The log

**User Story:** As a user, I want Klip to remember when, why and where a Routine ran, without recording what I did.

#### Acceptance Criteria

1. THE System SHALL log each Routine run, Scheduled run, offer and offer answer with only these fields: time to the minute, kind, routine id, why, where (a bundle id or a site label), answer, outcome and seconds.
2. THE System SHALL NOT write window titles, URLs, page text, keystrokes, clipboard contents, screenshots, prompts, Inputs answers or file names to the log, `habits.md`, the store or temp folders.
3. THE System SHALL record a site label only when it is in the watch list, and the app alone otherwise.
4. THE log SHALL be created with mode 0600 and SHALL keep at most 90 days and 5,000 lines, dropping the oldest first.
5. THE System SHALL ignore password fields, terminals and blocked apps.

### Requirement 4: habits.md

**User Story:** As a user, I want to read and edit what Klip believes about me.

#### Acceptance Criteria

1. THE System SHALL write `habits.md` from the log with the sections Rules, What Klip noticed and Routines you run.
2. THE System SHALL parse it with the routine-file rules: unknown headings or keys, a file over 20 KB, control characters or a secret-shaped line SHALL reject the whole file and name the line.
3. THE System SHALL never rewrite the Rules section, and SHALL replace the other two on each save.
4. WHEN the user deletes a line of What Klip noticed, THE System SHALL store its id as a tombstone and SHALL NOT offer that pattern again until the user clears tombstones.
5. Rules SHALL only narrow behavior: never suggest on named apps or sites, quiet times, a maximum number of offers per day.
6. THE file SHALL NOT be put in any agent prompt and SHALL NOT be read by the policy engine.

### Requirement 5: Offer to make a Routine

**User Story:** As a user, I want Klip to notice I keep doing the same thing and offer to save it.

#### Acceptance Criteria

1. THE System SHALL offer when a copy loop completes, when a similar message was sent on 3 different days within 14 days (word overlap at least 0.6, computed in memory on stored chats), or when the same ordered pair of apps recurs in the same part of day on 4 weekdays in 3 weeks.
2. THE offer SHALL be made at most once per pattern until it is answered, and SHALL respect the nudge budget, quiet hours, ladder and interruption rules.
3. WHEN the user taps **Make a Routine**, THE System SHALL open the Routine editor prefilled without a model call; WHEN the user taps **Write it for me**, THE System SHALL start one agent task that drafts the file.
4. THE System SHALL save nothing until the user presses Save.

### Requirement 6: Offer to run a Routine

**User Story:** As a user, I want Klip to remind me to run a Routine when I'm where I usually run it.

#### Acceptance Criteria

1. WHEN the front app or site label matches a habitual Routine's usual place, the part of day (and weekday when a weekday habit exists) matches, the Routine has not run today and is not running, no rule blocks it and confidence is at least 0.6, THE System SHALL offer **Run now**, **Not now** and **Never here**.
2. Confidence SHALL be accepted and manual runs in context divided by those plus dismissed and ignored, weighted by recency with a half-life of 21 days.
3. A habit SHALL need evidence from at least 3 different days.
4. **Never here** SHALL add a line to Rules.
5. Every offer SHALL have "Why am I seeing this?" showing the log summary behind it.

### Requirement 7: Learning

**User Story:** As a user, I want Klip to get better, quietly.

#### Acceptance Criteria

1. EACH offer answer SHALL update the existing back-off ladder (`prefs-memory.ts`) and the habit's confidence.
2. THREE soft nos in a row SHALL stop that offer, as for tips today.
3. THE System SHALL make no model call to detect, decide or word an offer, and no model call without a tap or a user message.

### Requirement 8: Demo seed

**User Story:** As the author, I want the demo to show weeks of learning honestly.

#### Acceptance Criteria

1. A dev-only fixture (`KLIP_HABITS_SEED`) SHALL load a six-week history through the same code path as real logs and SHALL be ignored in packaged builds.
2. THE writeup SHALL say the demo uses a seeded history.
