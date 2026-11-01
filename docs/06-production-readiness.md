# KiroGo: Production Readiness Spec

| Field | Value |
|---|---|
| Status | v1. Section 3 is built; section 5 is the remaining work, in priority order |
| Owner | Donald Lee |
| Last updated | November 1, 2026 |
| Related | [PR/FAQ](01-project-overview.md), [HLD](02-high-level-design.md) (decisions D23 and D24), [Crew, voice and Glance](04-crew-voice-glance.md) |

## 1. Goal

Make KiroGo something a judge or a new user can install and use without help, and that keeps working the second and tenth time. That means three things:

1. **One dependable surface.** The panel always opens in the same place, ready to type into.
2. **A small core, with extras out of the way.** What a first-time user sees is the hero flow: pick a ghost, type a task, approve, watch. Experimental features stay available but don't crowd the screen.
3. **Shippable.** It installs as a signed `KiroGo.app` without a terminal, and a failure tells the user what to do.

## 2. Audit

Each feature was judged against the tenets, especially tenet 6, "One great flow before many flows", and against what a first-time user needs to see.

| Feature | Decision | Why |
|---|---|---|
| Ghosts, chat, approvals, approval modes, Stop/Esc | Keep, core | The hero flow and the safety model. |
| Up to five ghosts, desktop lease | Keep | Reason to have more than one: several conversations at once, one desktop. |
| New chat per ghost, with saved context | Keep | Long-running ghosts need a clean slate without losing the old thread (D22). |
| Quick bar (⌥Space), Glance, dictation | Keep | Fast entry from any app, and Glance is read-only by design. |
| Drag tool | Keep | Needed for real desktop tasks (files, sliders, iPhone Mirroring). |
| Personalities, wardrobe, idle play | Keep | Cosmetic, cheap, and the Costume/Resurrection story. They never change permissions. |
| **Crew** | **Moved to Labs, off by default** | The most complex behavior, with the most room to surprise: one ghost starting work in several others. Its controls showed on every composer and quick bar. It still works when switched on. |
| Token "currency" for the wardrobe | **Open decision (section 6)** | `.kiro/steering/product.md` lists "costume store or currency" as out of scope, but the build and `devpost.md` have one. |

Nothing was deleted. Moving Crew to Labs is reversible with one switch.

## 3. Built in this change

### 3.1 The panel opens in one place, ready to type

**Before:** the panel opened beside whichever ghost you clicked, and moved again when you switched ghosts. With ghosts spread across the screen it jumped around, and the message box wasn't focused.

**Now:**
- The panel opens **centered on the screen**, the same way the quick bar does. Clicking a ghost, ⌥⌘G and the Dock all use the same spot. Switching ghosts doesn't move it.
- It opens **larger** (860 × 720 points, smaller on small screens with a 48-point margin) and uses the room for a **sidebar**: the ghost list, then that ghost's chats with a New chat button. The conversation sits to the right at a readable width (68 characters).
- **The cursor is already in the message box** when it opens from a ghost, ⌥⌘G or the Dock.
- **Esc puts it away** from the chat view, like the quick bar. Open menus, dictation and approval cards take Esc first.
- Below 680 points wide (if the user resizes it), it falls back to the single column, with the chat dropdown.

Unchanged: the quick bar stays the compact, Spotlight-style entry point. It still hides when it loses focus, because it's for quick asks. The panel stays open when you click elsewhere, so you can copy and paste between apps.

### 3.2 Labs

Settings has a **Labs** section with a switch for Crew, off by default. While it's off:
- The Crew button doesn't appear in the panel composer or the quick bar, and ⌘E does nothing.
- **Enforced in code:** a crew request from any renderer runs as an ordinary task (the controller drops the flag), and ghost-hands' `crew_delegate` is refused, because the task isn't a crew task (`delegationRefusal`).

### 3.3 Verified

- Production bundle (`npm run build`, then `electron-vite preview`): launches, the panel opens centered (326-point margins left and right, 78 top and bottom on a 1512 × 876 work area), and `#task-input` has focus.
- `npm run typecheck`, `vitest --run` (70 tests) and ghost-hands `pytest` (76 tests) pass.

## 4. Non-goals for this pass

Windows/Linux, multiple monitors, a settings sync service, telemetry. Same as the HLD's non-goals.

## 5. Remaining work, in priority order

| # | Item | Why | How | Blocker |
|---|---|---|---|---|
| P0-1 | **Installable app** (`KiroGo.app` in a DMG) | Today a judge needs Node, npm and a terminal. That's the biggest risk to the "under 10 minutes" setup goal (NFR-7). | Add `electron-builder` (dev dependency) with a macOS target. Ship ghost-hands inside `Resources/ghost-hands` (the code already looks there when packaged). | **New dependency: needs your OK** (steering: ask first). |
| P0-2 | **Python without a terminal** | ghost-hands runs through `uv`, which most people don't have. | Either bundle `uv` in the app (it's a single static binary), or build ghost-hands into a standalone binary. Bundling `uv` is the smaller change. | Decide which; adds about 30 MB. |
| P0-3 | **Code signing and notarization** | Without them macOS blocks the app on first open, and the Accessibility and Screen Recording grants don't stick across rebuilds. | Developer ID certificate plus `notarytool` in the build. | Needs an Apple Developer account. |
| P1-1 | **Panel stays visible while a ghost works** | When a ghost brings another app forward, the panel goes behind it. | A pin button: always-on-top while pinned. While the ghost holds the mouse, the panel turns click-through and dims, so it never blocks the ghost's clicks (the policy denies clicks on KiroGo). | None. |
| P1-2 | **First-run in one screen** | Setup takes five steps today. | Keep the checklist, but grant both permissions with one button and finish with a "try this" example task. | None. |
| P1-3 | **Readable failure messages** | CLI errors are shown raw (for example a JSON blob from a provider). | Map known errors (signed out, rate limited, model unavailable, network) to one sentence plus a fix. | None. |
| P1-4 | **Log file with rotation** | The HLD promises a local JSON-lines log (10 MB rotation). It isn't there yet, so bug reports have nothing to attach. | Main-process logger. Never log typed text, tokens or screenshots (security rule 8). | None. |
| P2-1 | **Auto-update** | Fixes reach users. | `electron-updater` against GitHub Releases. | New dependency, and needs P0-3. |
| P2-2 | **Accessibility pass on the overlay** | The panel meets WCAG AA. The overlay's name tags over arbitrary wallpaper haven't been measured. | Solid backgrounds on name tags (already mostly), then measure. | None. |

## 6. Open decisions

1. **Token currency for the wardrobe.** Steering lists "costume store or currency" as out of scope, but the app and `devpost.md` both have one. Either update steering, or hide the shop and unlock costumes by milestones only (the original design). Not changed here.
2. **`devpost.md` lists Crew as a feature.** It still works, but it's now in Settings → Labs. Say so in the write-up, or turn it on by default for the demo machine.
3. **Name and mascot.** "KiroGo" uses Kiro's name, and the pixel mascots resemble Claude Code's. Both were raised earlier as trademark risks. Check the Official Rules before the repo goes public.
