# klip-nametags: design

## Overview

A pure status mapping feeds a name tag (name + status, no agent) and a corner badge in the overlay, and replaces the hand-written status strings in the panel and quick bar. Display only; no bridge, policy or ghost-hands change. The agent is deliberately left off the tag, so no agent lookup or `runsLocal` plumbing is needed for this feature.

## Components

- `app/src/shared/status-tag.ts` (new, pure): `TagStatus`, `TAG_WORDS`, `tagStatus(input)`, `tagBadge(status)`, `tagVisible(input)`, `lingerUntil(prev, next, now)`, `TAG_LINGER_MS`. No `AGENT_SHORT`/`agentChip` — the tag shows no agent.
  - `tagStatus({ status, actionKind, streaming, mood })`: `asking → asking`; `acting → typing` when `actionKind` is `type`/`keys` else `acting`; `moving → moving`; `observing → looking`; `thinking → chatting` when streaming else `thinking`; `done → done`; `aborted → stopped`; `error → error`; `offline → setup`; `idle → napping` when mood is `sleeping` else `ready`. Total over `GhostStatus × actionKind × streaming × Mood`.
  - `tagBadge(status)`: `live` for acting/typing/moving; `ask` for asking; `look` for looking; `done` for done; `stop` for stopped; otherwise `null`.
- `app/src/renderer/overlay/Nametag.tsx` (new): `Nametag({ name, status, look })` and `StatusBadge({ kind })`, presentational, `aria-hidden`, `pointer-events: none`. `Nametag` renders a cursor glyph (while acting/typing), the name, then the status word. No agent chip.
- `app/src/renderer/overlay/Overlay.tsx` `GhostActor`: computes `tag = tagStatus(...)`, `badge = tagBadge(tag)`, and `tagVisible({ away, dragging })`. `away` is true when the Klip's destination follows an action target or a perch rather than home; docked means not away and not dragging. The badge sits inside `.overlay__float` so it moves with the Klip and lingers 8 s after done/stopped.
- `app/src/renderer/ghost/Ghost.tsx`: `STATUS_LABELS` is built from `TAG_WORDS`, so old callers keep working and say the same words.
- Panel (`Panel.tsx`) and quick bar (`QuickBar.tsx`): use `TAG_WORDS[tagStatus(...)]` where they showed `STATUS_LABELS[ghost.status]`.
- CSS in `app/src/renderer/overlay/overlay-tags.css` (new, imported by `overlay/main.tsx`), tokens only.

## Tag visibility

`tagVisible({ away, dragging })` (pure): `true` iff `away || dragging`. The overlay never shows the tag while docked, including on hover (requirement 2.2). This replaces the earlier "show on hover / linger" idea — docked is always silent.

## Linger

`useLingerStatus(tag)`: when the status turns `done` or `stopped`, keep the **badge** visible for `TAG_LINGER_MS = 8000`, unless the Klip starts working again. Pure helper `lingerUntil(prev, next, now)` in `status-tag.ts` for tests. (The tag itself follows `tagVisible`; the done/stop linger is for the badge, which only shows while out of the dock anyway.)

## Why no agent on the tag

The tag does not announce which AI a Klip runs. That keeps it uncluttered and drops the `AGENT_SHORT` map, an `agentChip` helper and any `SessionView.runsLocal` plumbing — less code, one fewer thing to keep correct. The agent is still visible where the user chose it: the panel's agent switcher and Profile.

## CSS (tokens only)

- `.nametag`: 24px pill, `background: var(--surface-1)`, `box-shadow: var(--shadow-1), inset 0 0 0 2px var(--ring)` where `--ring` is the Klip's look colour set inline, `color: var(--text-1)`, 12px/700 name.
- `.nametag__state`: `var(--text-2)` with a `·` separator; `asking → var(--ask-text)`; acting/typing/moving → `var(--possess-text)`; done → `var(--done-text)`.
- `.badge`: corner circle, 26% of the Klip (18–28px), white border (token or allow-listed), `badge--live` pulses 1.1s, reduced-motion disables the pulse. Colours: `--look-ember`, `--look-dusk`, `--look-frost`, `--done-text`, `--text-3`.
- Keep `overlay.css` under the 800-line cap; the new rules live in `overlay-tags.css`.

## Testing

- `status-tag.test.ts` (fast-check): `tagStatus` total over every ghost status × action × streaming × mood; Needs you wins; Napping only when idle+sleeping; Typing only when acting+type/keys; `tagBadge` `live` only for acting/typing/moving; `tagVisible` true iff away or dragging (false when docked); `lingerUntil` properties.
- `overlay-layout.test.ts`: the tag stays inside the display area at all four edges (`areaFor`).
- `glass-contrast.test.ts`: tag text passes contrast on glass, light and dark.
- `css-tokens.test.ts` keeps passing (no raw colours outside its allow list; files under 800 lines).
- Manual: a Klip gliding out shows "Wisp · Using your mouse" (no agent) with a pulsing ember badge; docked it shows nothing, even on hover; idle+sleeping, when it next moves, reads "Napping".
