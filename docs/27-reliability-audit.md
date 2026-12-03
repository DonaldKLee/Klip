# Klip audit: reliability, the "look at the screen" rule, failures, proactive, release and setup

Audited 2026-12-03 against `main` at `6f4a646`.

This document is the source for seven Kiro specs (see section 9). Each finding has: **what is wrong**, **evidence** (file:line, a command, or a measured result), **the fix**, and **how to check it's done**. Sections are ordered by priority.

---

## 0. Summary

| Area | State | Worst problem |
|---|---|---|
| Unit tests and typecheck (local) | Pass | Typecheck clean. App: 152 files, 1665 tests pass. ghost-hands: 404 tests pass. |
| Release pipeline | Broken since Nov 16 | Every `Release app` run on `main` since Nov 16 has failed. The DMG on GitHub is 17 days old. |
| Updates keep permissions | Broken | Ad-hoc signing keys grants to a cdhash, so every new build loses Accessibility and Screen Recording grants silently. |
| Versioning / Homebrew | Broken | Every build overwrites `v0.1.0`. The cask's sha256 is stale and the tap repo doesn't exist. |
| "No context -> look at the screen" rule | Not a real rule | Implemented only as a regex, only in the quick bar, only for the first message. The brief says "Many requests need no desktop at all: just answer them." |
| Failure explanations / asking for access | Partial | The screen-permission offer button never appears. Raw CLI errors reach the user. An expired Claude session breaks the chat permanently. |
| Proactive mode | Partial | Silently does nothing when Accessibility is off. When its sensor dies, the message never says why. |
| Speed | OK, improvable | ~0.5-0.7 s Python cold start per turn. The setup screen re-runs every CLI login check and `uv sync` every 3 s. |
| README / first run | Gaps | Only names Kiro as the requirement; never mentions the first-launch network download, permissions resetting after an update, or CLIs installed via nvm/volta not being found. |

(Full audit body retained below as recorded by the author. The seven specs in `.kiro/specs/` derive their requirements, design and tasks from the matching section here.)

## 9. Suggested Kiro specs (in order)

1. **`release-pipeline-v2`** (section 2.1, 2.2; version stamp; 2.4 optional). Unblocks everything reaching users.
2. **`stable-signing-and-permission-recovery`** (2.3).
3. **`screen-context-rule`** (all of section 3; the biggest).
4. **`failure-explanations`** (4.1-4.5). 4.1 is a one-line bug, do it first.
5. **`proactive-health`** (5.1, 5.2, 5.3).
6. **`setup-speed-and-first-run`** (6.1-6.4; the PATH fix in 7.4).
7. **`readme-requirements-refresh`** (section 7, after 6 so the facts are true).

Keep to `.kiro/steering/*.md`: pure logic in `src/shared` with property tests, validate everything crossing a process boundary, no new runtime dependencies without asking, and add an HLD decision entry for the screen-context rule (it changes what text leaves the Mac by default) and for the signing change.
