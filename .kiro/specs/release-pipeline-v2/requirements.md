# Requirements: release-pipeline-v2

Source: `docs/27-reliability-audit.md` sections 2.1, 2.2, 2.4.

## Problem

The `Release app` workflow has failed on every push to `main` since Nov 16. The macOS runner runs the full Vitest suite, which spawns a worker per file (plus child processes), exhausts the runner's process limit, and dies with `spawn ... EAGAIN` before the DMG is built. The website Download button therefore serves a 17-day-old build. Separately, every build overwrites the single `v0.1.0` release, so builds are indistinguishable and the stale Homebrew cask's checksum never matches.

## User-facing requirements

1. WHEN a push to `main` changes `app/` or `ghost-hands/`, THE release workflow SHALL produce a green run and a new `Klip-arm64.dmg` asset on the Releases page within ~15 minutes.
2. THE tests SHALL run exactly once per release, on Ubuntu, and the macOS build SHALL NOT start unless they pass.
3. THE macOS build job SHALL NOT run Vitest (only typecheck + build), so it never hits the runner process limit.
4. EACH build SHALL get a distinct version `0.<minor>.<run_number>` and its own GitHub Release, and the newest SHALL be marked `--latest` so `releases/latest/download/Klip-arm64.dmg` always resolves to it.
5. THE workflow SHALL upload a `Klip-arm64.dmg.sha256` beside the DMG.
6. THE workflow SHALL fail loudly if no `.dmg` was produced; it SHALL never publish a run where tests were skipped.
7. THE repo SHALL NOT carry a stale Homebrew cask that points at a non-existent tap. Until the tap exists (needs a PAT secret the owner provides), the cask and its updater are removed.
8. (Optional, 2.4) The app MAY check `releases/latest` once a day and show a quiet "new version" row, with a Settings toggle and no identifying data sent. Deferred to a follow-up unless the owner asks.

## Non-goals

- Signing/notarization (that is `stable-signing-and-permission-recovery`).
- Creating the Homebrew tap repo (needs an owner-provided PAT).
