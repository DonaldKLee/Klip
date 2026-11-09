# Requirements Document

## Introduction

The PR/FAQ promises that a new user reaches a first finished task in under ten minutes with an agent CLI they already have. Today (`docs/13-existing-features-review.md`, section 13) that is not true:

- Setup is a three-step checklist (agent CLI, desktop tools, data disclosure). It ends at an empty chat, not at a result.
- The macOS permissions are asked for later, and the code already hops from one to the other, but nothing leads the user to the hero task.
- The build is an unsigned, arm64-only DMG. First launch needs the user to open System Settings → Privacy & Security.
- Klip needs `uv` on `PATH` and a network connection on first run to build ghost-hands' Python environment. A packaged app often has a minimal `PATH`, and the only message is generic.
- `ghost-hands/tests` ships inside the app, the Info.plist has no screen-recording text, and the README has no DMG install steps.

This spec turns first run into a short guided path to a finished practice task that touches none of the user's real data, and makes the installed app start without Homebrew.

Parts of this spec need an Apple Developer account. They are marked, so the rest can ship without one.

## Glossary

- **Hero task**: copy totals from a PDF receipt into a web expense form, then file the PDF in a folder (`product.md`).
- **Practice kit**: a small folder Klip creates for a first task: a receipt PDF and an expense form page, with fake numbers.
- **Guided path**: the sequence from first launch to a finished practice task.
- **Notarization**: Apple's check of a signed app, which lets it open without the Open Anyway step.

## Requirements

### Requirement 1: A guided path to a first result

**User Story:** As a new user, I want Klip to walk me from install to a finished task, so that I see it work before I trust it with real work.

#### Acceptance Criteria

1. WHEN the setup checklist is complete for the first time, THE System SHALL offer a practice task with one button, **Try a practice task**, and a link to skip it.
2. WHEN the user starts the practice task, THE System SHALL create a practice kit, open it, and run the hero task on it with the Errands template.
3. THE practice kit SHALL contain only invented data: a receipt PDF with 3 line items and a total, and a local expense form page that shows "Thanks, nothing was sent" and sends no network request.
4. THE practice task SHALL stop before Submit and ask, like any task, so the user sees one real approval card.
5. WHEN the practice task ends or is cancelled, THE System SHALL delete the practice kit.
6. THE System SHALL NOT read, move or open any of the user's own files during the practice task.
7. WHEN the user has skipped or finished the practice task, THE System SHALL NOT offer it again unless they ask from Settings.
8. WHEN the practice task finishes, THE System SHALL show what happened in the chat and unlock the first costume through the normal rules (it counts as a finished desktop task).

### Requirement 2: Permissions in one trip

**User Story:** As a new user, I want to turn on both macOS permissions in one visit to System Settings, so that I'm not sent back twice.

#### Acceptance Criteria

1. WHEN the user chooses the practice task or the first remote-control task and a permission is missing, THE System SHALL open System Settings at the first missing permission, with a one-line explanation in Klip.
2. WHEN that permission is granted, THE System SHALL open the second one without a click, and SHALL say so.
3. WHEN both are granted, THE System SHALL continue the task without asking the user to restart Klip, unless macOS requires a restart, in which case THE System SHALL say so and keep the task text.
4. WHEN a permission is refused or left off for 5 minutes, THE System SHALL stop watching and show a button to try again.

### Requirement 3: The installed app starts without Homebrew

**User Story:** As a user who installed the DMG, I want Klip to work without installing anything else, so that setup is one step.

#### Acceptance Criteria

1. WHEN `uv` is not on `PATH`, THE System SHALL use the copy of `uv` that ships inside the app.
2. WHEN ghost-hands' Python environment has not been built, THE System SHALL build it on first run and SHALL show progress in the checklist ("Getting the desktop tools ready").
3. IF the build fails (no network, a full disk, a blocked download), THEN THE System SHALL say which of these it was, in plain words, with a **Try again** button and the log location.
4. WHEN the environment is built, THE System SHALL start ghost-hands without network access.
5. THE System SHALL pin the `uv` and Python versions it uses, and the app SHALL record both in the About text.

### Requirement 4: The build opens without a warning

**User Story:** As a user, I want to open Klip like any other app, so that I don't have to override a warning.

#### Acceptance Criteria

1. WHERE an Apple Developer ID is available, THE System SHALL sign the app with the hardened runtime and the entitlements it needs, and SHALL notarize and staple the DMG.
2. THE release workflow SHALL read signing and notarization secrets from the repository secrets and SHALL NOT write them to a log.
3. WHERE no Developer ID is available, THE System SHALL keep the unsigned build, and THE README and the website SHALL say plainly how to open it once.
4. THE System SHALL build for Apple silicon, and SHALL add a universal (Apple silicon and Intel) build only after the signed arm64 build works.

### Requirement 5: A smaller, clearer package

**User Story:** As a user, I want a package without leftovers and with the right permission texts.

#### Acceptance Criteria

1. THE packaged app SHALL NOT contain `ghost-hands/tests`, `.venv`, caches or the developer capture module.
2. THE Info.plist SHALL include a screen-recording usage description alongside the existing Accessibility, Microphone, Speech and Calendar texts.
3. THE README SHALL have an Install section above Run it, with the DMG steps, the first-launch override, the permissions Klip asks for and why, and what to do on an Intel Mac.

### Requirement 6: First run is measured

**User Story:** As the maintainer, I want to know how long first run really takes.

#### Acceptance Criteria

1. THE team SHALL time first launch to finished practice task on 5 clean Macs or fresh user accounts, with an agent CLI already signed in.
2. THE median SHALL be under 10 minutes, and the longest SHALL be recorded with its cause.
3. THE results SHALL be written in the design document of this spec.
