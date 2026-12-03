# Tasks: release-pipeline-v2

- [x] 1. Split `release.yml` into a Ubuntu `test` job and a macOS `dmg` job with `needs: test`.
  - [x] 1.1 `test` runs `npm ci`, typecheck, `npm test`, and `uv run pytest -q`.
  - [x] 1.2 `dmg` drops `npm test`, keeps `npm run typecheck`, builds, publishes.
- [x] 2. Stamp a unique version `0.<minor>.<run_number>` before building.
- [x] 3. Publish a new release per build with `--latest`; keep asset name `Klip-arm64.dmg`.
- [x] 4. Upload `Klip-arm64.dmg.sha256` beside the DMG.
- [x] 5. Fail the job if no `.dmg` was produced.
- [x] 6. Prune to the newest 10 releases.
- [x] 7. Remove the stale Homebrew cask (`homebrew/klip.rb`) and `scripts/update-cask.sh`.
- [x] 8. Add `actionlint` to `ci.yml` so workflow errors fail on the PR.
- [ ] 9. (Optional) In-app update check (`update-check.ts`), deferred unless requested.

## Done when

A push to `main` touching `app/` produces a green `Release app` run and a fresh `Klip-arm64.dmg` on the Releases page, the version visibly increments across two pushes, and `releases/latest/download/Klip-arm64.dmg` resolves to the newest build.
