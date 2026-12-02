# Requirements Document

## Introduction

The website's Crew section shows a Figma-like "Properties" inspector beside a big Klip: **Name**, **Color** (six swatches: Mist, Frost, Ember, Moss, Dusk, Rose), **Runs on** (Kiro CLI, Claude Code, Codex), **Costume** and **Hair** (selects; locked items show their hint, e.g. "Witch hat (let an agent use your Mac once)"), with "In the app, you earn these: …" underneath.

In the app these controls live on two pages — Profile (name, colour, agent) and Wardrobe (grid). Matching the website is a **layout change only**: no new capability and no new IPC. This spec is **optional**: build it only if the owner wants the panel to look like the site.

Source of truth for the website: `site/components/Wardrobe.tsx`, `site/components/Closet.tsx`. App: `renderer/panel/` (Profile, Wardrobe), `shared/achievements.ts` (`ITEMS`, `towards()`), `shared/ghosts.ts`/looks, `preload/index.ts`.

Steering: `.kiro/steering/tech.md`, `security.md`, `testing.md`, `product.md`. Tokens only for styles. No new runtime dependencies, no new IPC.

## Requirements

### Requirement 1: One "Properties" page

**User Story:** As a user, I want Name, Color, Runs on, Costume and Hair in one inspector, so that editing a Klip matches the website.

#### Acceptance Criteria

1. THE panel SHALL have a `Properties` view composing the existing controls for the selected Klip: name input, colour swatches (from `LOOKS`), agent select, costume select and hair select.
2. THE costume and hair selects SHALL be built from `ITEMS`; a locked item SHALL show its unlock hint via `towards()` (e.g. "Witch hat (let an agent use your Mac once)").
3. THE page SHALL reuse the existing IPC only: `renameGhost`, `setGhostLook`, `setGhostBackend`, `equipCostume`, `equipHair` (all in `preload/index.ts`). No new IPC SHALL be added.
4. THE colour swatches SHALL be the six looks with the website's names (Mist, Frost, Ember, Moss, Dusk, Rose).
5. THE "Runs on" options SHALL be Kiro CLI, Claude Code, Codex.

### Requirement 2: Grid stays as "See all"

**User Story:** As a user, I want the full unlockable grid still reachable, so that I can browse everything I can earn.

#### Acceptance Criteria

1. THE existing wardrobe grid SHALL remain available as a "See all" view from the Properties page.
2. No costume, hair or achievement data SHALL change; this is layout only.

### Requirement 3: No capability change

#### Acceptance Criteria

1. THE spec SHALL add no agent capability, no tool, and no policy change.
2. Unlock rules and hints SHALL be exactly those already in `achievements.ts`.
