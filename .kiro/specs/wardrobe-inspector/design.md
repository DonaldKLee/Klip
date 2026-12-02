# Design Document

## Overview

A single `Properties.tsx` panel view composes controls that already exist on Profile and Wardrobe, wired to the existing preload IPC. No shared logic, no new IPC, no capability. Optional: build only on owner request.

## Architecture

```
Properties.tsx (new view)
  ├─ name input        → preload.renameGhost(id, name)
  ├─ colour swatches   → preload.setGhostLook(id, look)      (LOOKS: Mist/Frost/Ember/Moss/Dusk/Rose)
  ├─ Runs on select    → preload.setGhostBackend(id, backend)(Kiro CLI / Claude Code / Codex)
  ├─ Costume select    → preload.equipCostume(id, item)      (from ITEMS; locked → towards() hint)
  ├─ Hair select       → preload.equipHair(id, item)         (from ITEMS; locked → towards() hint)
  └─ "See all"         → existing wardrobe grid view
```

## Renderer: `app/src/renderer/panel/Properties.tsx` (new)

- Lay out as the website's inspector (`site/components/Wardrobe.tsx`): a labelled list beside the selected Klip's preview.
- Name: text input → `renameGhost`.
- Color: six swatches from `LOOKS`, selected state on the current look → `setGhostLook`.
- Runs on: a select of the three backends → `setGhostBackend`.
- Costume / Hair: selects built from `ITEMS`; for a locked item, render the label plus the unlock hint from `towards()` and keep it non-selectable (same rule the grid uses). → `equipCostume` / `equipHair`.
- A "See all" control opens the existing grid (keep the grid component; Properties is an alternate entry, not a replacement).
- Styles from `05-profile-and-settings.css` and tokens only; follow the Settings drill-in pattern (main right panel, Back button).

## Decisions

- No HLD decision needed: no capability, policy or data change. Note in the spec that it is a layout-only parity change.

## Testing strategy

- `ui-words.test.ts`: the six colour names, the three "Runs on" labels, a locked-item hint string.
- Panel render test: Properties shows the current Klip's name/look/backend and a locked item renders its hint; selecting a swatch calls `setGhostLook` with the right look.
- No policy or shared-logic tests (nothing pure changes).
