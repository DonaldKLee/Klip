# Design Document

## Overview

Two paths, picked by the owner. Option 1 (graduate) flips a default, respects saved choices, ungates the + menu entry, and surfaces roles. Option 2 (stay in Labs) edits one website component. The desktop lease (one mouse at a time) is untouched in both.

## Option 1 — graduate crew

### Default with saved-choice respect

Crew's gate is `labs.crew` in the settings store, read at `controller.ts:364` via `snap.labs.crew`. Today its default is `false`.

- Change the default to `true`, but only for installs with **no saved** `labs.crew` value. Mirror the proactive-mode pattern: store the user's explicit choice distinctly from "unset", so an update does not flip a user who turned it off.
  - If the store already distinguishes unset from `false`, set the default-when-unset to `true`.
  - If it does not, add a one-time migration key (e.g. `crewDefaultApplied`) so the new default is applied once and a later explicit `false` sticks.
- Keep the Labs toggle present so a user can still turn crew off; it is no longer the only way to reach it.

### + menu

`visibleTools(snap.labs.crew)` currently hides Team up unless the Labs flag is on. Change to:

- Show Team up when `ghostCount >= 2`, independent of `labs.crew`.
- When `ghostCount < 2`, render a disabled "Add a second Klip to team up." entry (string owned by the shared tools list so chat and quick bar agree).

### Roles in the agent switcher

`Panel.tsx` agent switcher renders each Klip's name. Add its role line underneath, from the Klip's stored role (the same field `leadPrompt` / `pickHelper` already read). The website labels are "Leads", "Digs up answers", "Writes them up", "Files them away"; the app shows whatever role the user set, with "Leads" for the lead.

### Empty-chat explainer

One muted line in the empty chat (per the user's quiet-copy preference): "Team up: this Klip leads and hands parts to your other Klips." One line, muted, no highlighted box.

### Decision

- **D-CREW-1**: crew graduates out of Labs; on by default for new installs, saved-off choices preserved, Team up in the + menu at ≥2 Klips, lease unchanged. Record in `docs/02-high-level-design.md`.

## Option 2 — keep in Labs, fix the website

Edit `site/components/UseCases.tsx` "A busy day" so the copy names it a Labs feature (e.g. a small "In Labs" tag or a sentence "Turn on Team up in Labs"). No app change. Update any website/app parity assertion in the docs-single-source test to match.

## Testing strategy

Option 1:
- Settings/store test: unset `labs.crew` reads as on; an explicitly saved `false` stays off across the migration.
- `visibleTools` test: Team up shown at ≥2 Klips regardless of `labs.crew`; the "Add a second Klip" entry at 1 Klip.
- Panel test: role line renders under each name.
- Existing lease test confirms one-mouse-at-a-time is unchanged.
- `ui-words.test.ts`: the explainer line and the one-Klip entry string.

Option 2:
- docs-single-source / website copy test: "A busy day" names Labs.
