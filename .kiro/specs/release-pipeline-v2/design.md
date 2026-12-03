# Design: release-pipeline-v2

## Workflow shape (`.github/workflows/release.yml`)

Two jobs:

- `test` (ubuntu-latest): `npm ci`, `npm run typecheck`, `npm test`, then `uv run pytest -q` for ghost-hands. Identical to `ci.yml`'s matrix so there is one definition of "green".
- `dmg` (macos-15, `needs: test`): `npm ci`, `npm run typecheck` (cheap, catches build-only type errors), stamp version, `fetch-uv.mjs` + `electron-vite build` + `electron-builder --mac --arm64 --publish never`, then publish.

The macOS job never invokes Vitest, which is the whole fix for the `EAGAIN` failure: the tests already passed on Ubuntu and gate the build through `needs`.

### Why not just lower `--maxWorkers`

PR #20 set `--maxWorkers=6` and the macOS run still failed: with 152 files the pool plus per-test module loading still crosses the runner's process ceiling. Removing Vitest from the Mac runner is deterministic; a worker cap is a guess. `--maxWorkers=6` stays in the `test` npm script as a courtesy for developers running the suite on their own Macs.

### Versioning

```
BASE=<package.json version, first two segments>   # 0.1
VERSION="$BASE.${{ github.run_number }}"           # 0.1.<run>
npm version "$VERSION" --no-git-tag-version --allow-same-version
```

`npm version` rewrites `package.json` on the runner only (not committed), so `app.getVersion()` and `CFBundleShortVersionString` carry the real build number.

### Publishing

`gh release create "v$VERSION" dist/Klip-arm64.dmg dist/Klip-arm64.dmg.sha256 --target "$GITHUB_SHA" --latest --title ... --notes ...`. A new tag per build; `--latest` keeps the website link stable. A trailing cleanup step deletes all but the newest 10 releases (and their tags).

### Safety

- `test -n "$FILE"` after the build fails the job if electron-builder produced no `.dmg`.
- `concurrency.group: release`, `cancel-in-progress: false`: two quick pushes serialize instead of racing the same tag.

## Homebrew

`homebrew/klip.rb` and `scripts/update-cask.sh` are removed. They referenced `DonaldKLee/homebrew-klip` (does not exist) and a fixed `v#{version}` URL incompatible with the per-build tags, and the pinned sha256 was already stale. Re-adding a tap is a separate task that needs an owner-provided fine-grained PAT secret and a push step.

## Validation

`actionlint` is added to `ci.yml` so a malformed workflow fails on the PR, not after merge.
