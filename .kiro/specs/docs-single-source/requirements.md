# Requirements Document

## Introduction

Klip's README, website, design docs and steering files repeat the same facts: the per-task limits, the blocked apps, the supported agent CLIs, the shortcuts, the back-off ladder. They have drifted from the code. `docs/13-existing-features-review.md` (section 20) lists nine statements that are now wrong. Examples found by reading the repository:

- The README requires "Kiro CLI or Codex" while Claude Code is fully supported.
- The README says only the first helper rests on the desktop, but every visible ghost has a dock slot (`dockHome` in `app/src/shared/ghosts.ts`).
- `docs/05-ghost-identity-and-roster.md` describes a token economy with prices and a paid roster; `app/src/shared/achievements.ts` unlocks style by milestones and costs nothing.
- `docs/11-clippy-reborn.md` and the website FAQ say two dismissals snooze a tip for a week; `app/src/shared/prefs-memory.ts` uses a ladder of 1, 3, 7 and 30 days.
- `.kiro/steering/security.md` rule 7 and the HLD threat table say "per-launch token"; the code issues one per ghost session.
- The limits (120 actions, 10 minutes, 5 failures in a row) are typed by hand in `README.md` and in `site/app/page.tsx`, and defined in `app/src/shared/policy.ts`.

This spec fixes the drifted statements and then makes the common ones come from code, so they cannot drift quietly again. It changes no product behavior.

## Glossary

- **Fact**: a value the product states in several places: a limit, a list, a default.
- **Fact module**: `app/src/shared/facts.ts`, the one place that exports facts, built from the code that enforces them.
- **Drift check**: a test that fails when a document states a fact differently from the fact module.
- **Public text**: `README.md`, `site/app/**`, and the in-app text in Settings → Safety.

## Requirements

### Requirement 1: The known wrong statements are fixed

**User Story:** As a reader, I want the documents to say what Klip does today.

#### Acceptance Criteria

1. THE README Requirements section SHALL list Kiro CLI, Claude Code and Codex as supported agent CLIs.
2. THE README SHALL describe docking as one slot per visible ghost along a bottom corner.
3. THE README SHALL describe Tips, the quick bar, dictation, attachments and math, each in a sentence or two, and SHALL show the test counts as of the day it is written.
4. `docs/05-ghost-identity-and-roster.md` sections 3 and 5 SHALL describe milestone unlocks, no currency, and a five-ghost cap, and SHALL say what was removed.
5. `docs/11-clippy-reborn.md` and the website FAQ SHALL describe the back-off ladder (1, 3, 7 and 30 days, then retired) and SHALL say the natural-pause gate is built.
6. `.kiro/steering/security.md` rule 7 and the HLD threat table SHALL say the token is random per ghost session.
7. THE HLD SHALL record that the screenshot fallback to the `screencapture` tool is removed, if the `security-hygiene` spec has shipped, or is an accepted exception, if it has not.

### Requirement 2: One module states the facts

**User Story:** As the maintainer, I want facts defined once, so that a change in code changes the documents' check.

#### Acceptance Criteria

1. THE System SHALL export from `app/src/shared/facts.ts`: the per-task limits, the names of the blocked apps, the supported agent CLIs, the maximum number of ghosts, the default global shortcuts, the approval window in seconds, and the back-off ladder in days.
2. THE module SHALL derive each value from the code that enforces it (`DEFAULT_POLICY`, `MAX_GHOSTS`, `LADDER_DAYS`, `APPROVAL_TTL_MS`, the backend ids), and SHALL NOT repeat the number.
3. THE module SHALL import no Node or DOM API.
4. THE blocked-app names SHALL come from a `name` stored beside each bundle id in `policy.ts`, so the list in public text is the list the engine enforces.

### Requirement 3: Public text is checked against the facts

**User Story:** As the maintainer, I want a failing test when the README or the website disagrees with the code.

#### Acceptance Criteria

1. THE System SHALL have a Vitest test that reads `README.md` and `site/app/page.tsx` and fails when they state a limit, a ghost cap, an approval window or a ladder that differs from the fact module.
2. THE test SHALL fail when the README's list of supported CLIs differs from the backend ids.
3. THE test SHALL fail when the README or the website names a blocked app that is not on the list, or leaves one off.
4. THE test SHALL run in CI with the other tests, and SHALL need no network and no build of the site.
5. WHEN a check cannot find the phrase it looks for, THE test SHALL fail and name the file and the phrase, so the check is repaired and not silently skipped.

### Requirement 4: The shortcuts list is generated

**User Story:** As a user, I want the shortcut list in the README to match the app.

#### Acceptance Criteria

1. THE System SHALL list the default global shortcuts once, in the fact module, with the name, the key and the fallback key.
2. THE controller's registration and the Shortcuts page SHALL read that list.
3. THE README SHALL show the same list, and the drift check SHALL compare them.

### Requirement 5: Docs are checked at release

**User Story:** As the maintainer, I want a short checklist so that no release goes out with a wrong sentence.

#### Acceptance Criteria

1. THE repository SHALL have `docs/release-checklist.md` listing: the drift test passes, the README test counts are current, the website text matches the build, and the review document's "not verified" list is read.
2. THE release workflow SHALL fail when the drift test fails.
