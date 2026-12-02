# Requirements Document

## Introduction

The website's "A busy day" use case shows four Klips with jobs — Cinder *Leads* (crown), Wisp *Digs up answers*, Bramble *Writes them up*, Mallow *Files them away* — with the copy "A whole crew, at once. One Klip leads and hands out the work. Only one uses the mouse at a time."

In the app, crew works (`shared/crew.ts`, `leadPrompt`, `crew_assign` / `crew_wait`, `pickHelper`, the desktop lease), but only when **Settings → Labs → Team up** is on (`main/controller.ts:364`, default off). The Team up tool in the + menu is hidden otherwise (`visibleTools(snap.labs.crew)`). So the website presents a headline feature that a new user cannot reach without finding a Labs toggle.

**This spec needs an owner decision before its requirements are final.** The lease (one mouse at a time) is real and unchanged either way.

Source of truth for the website: `site/components/UseCases.tsx` ("A busy day"). App: `app/src/main/controller.ts`, `shared/crew.ts`, the + menu / `visibleTools`, `renderer/panel/Panel.tsx`.

Steering: `.kiro/steering/tech.md`, `security.md`, `testing.md`, `product.md`. No new runtime dependencies. One great flow before many flows (tenet 6): only graduate crew if its quality is good enough to be on by default.

## Decision needed

- **Option 1 — Graduate it** (recommended if the owner is happy with crew quality): `labs.crew` defaults on for new installs; existing installs keep their saved choice; Team up moves out of Labs into the + menu permanently; a one-line explainer appears in the empty chat; record a decision. Requirements 1–5 below apply.
- **Option 2 — Keep it in Labs and change the website**: edit `site/components/UseCases.tsx` so the "A busy day" copy reads "In Labs: a whole crew, at once." No app change. Only Requirement 6 applies.

Build this spec's tasks only after the owner picks an option.

## Requirements

### Requirement 1: On by default for new installs (Option 1)

**User Story:** As a new user, I want crew available without hunting through Labs, so that the "A busy day" use case works out of the box.

#### Acceptance Criteria

1. WHEN Klip starts with no saved Labs setting, THE crew feature SHALL be on.

### Requirement 2: Respect an existing choice (Option 1)

**User Story:** As an existing user who turned Team up off, I want it to stay off, so that an update doesn't re-enable something I declined.

#### Acceptance Criteria

1. WHERE the user has saved Team up off, THE system SHALL keep it off (same pattern as proactive-mode requirement 2.4: a saved explicit choice wins over the new default).

### Requirement 3: Team up in the + menu (Option 1)

**User Story:** As a user with more than one Klip, I want Team up in the + menu, so that I can hand out work directly.

#### Acceptance Criteria

1. THE + menu SHALL show Team up whenever the user has 2 or more Klips.
2. WITH one Klip, THE + menu SHALL show "Add a second Klip to team up." instead of a dead Team up entry.
3. Team up SHALL no longer be gated by `snap.labs.crew` in `visibleTools`.

### Requirement 4: Roles visible (Option 1)

**User Story:** As a user, I want each Klip's job shown under its name, so that the crew reads like the website.

#### Acceptance Criteria

1. Each Klip's role line (its "job") SHALL show under its name in the panel's agent switcher, as the website does ("Leads", "Digs up answers").

### Requirement 5: One mouse at a time (unchanged)

**User Story:** As a user, I want only one Klip controlling the desktop at a time, so that crew stays safe.

#### Acceptance Criteria

1. Only one Klip SHALL hold the desktop lease at a time (unchanged; confirmed by the existing lease test).

### Requirement 6: Website matches reality (Option 2, or alongside Option 1)

**User Story:** As a visitor, I want the website to describe crew exactly as the app ships it, so that nothing is oversold.

#### Acceptance Criteria

1. IF the owner keeps crew in Labs, THE website "A busy day" copy SHALL say it is a Labs feature.
2. IF the owner graduates crew, THE website SHALL NOT imply a Labs step.
3. The docs-single-source test SHALL keep website and app claims consistent.
