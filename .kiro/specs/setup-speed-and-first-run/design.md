# Design: setup-speed-and-first-run

## 7.4 (done): find CLIs installed under a version manager

A Finder-launched app inherits a minimal PATH, so `claude`/`codex`/`kiro-cli` installed with `npm i -g` under nvm/volta are invisible even though they work in Terminal.

- `env.ts` `searchPath()` now merges, in order: the process PATH, the login shell's PATH, the static install dirs, and the newest Node bin from nvm/n.
- `loginShellPath()` runs `$SHELL -ilc 'printf %s "$PATH"'` once, memoized, 3 s timeout, failure-tolerant (empty on error). It is skipped under test (`NODE_ENV==='test'` or `VITEST`) so the suite never spawns a shell or hangs on a slow rc.
- Static additions: `~/.volta/bin`, `~/Library/pnpm`, `~/.asdf/shims`, `~/.local/share/mise/shims`. `versionedNodeBins()` globs `~/.nvm/versions/node/*` and `/usr/local/n/versions/node/*`, newest first.

Tests: `env.test.ts` — the version-manager dirs are present, no duplicates, and `searchPath()` returns immediately under test (login-shell read skipped).

## 6.2 (done): uv flags

- Setup: `uv sync --frozen --no-dev` (`ghost-hands.ts`). `--frozen` treats `uv.lock` as the truth and never rewrites it (read-only in a signed bundle); `--no-dev` drops pytest/hypothesis from user installs.
- Runtime MCP server: `uv run --frozen ...` (`mcp-spec.ts`). The launch-args test doesn't pin the exact arg list, so it stays green.
- `--no-sync` at runtime is deferred: it only works once the env is synced, so it needs the setup-ordering guarantee from 6.1 first.

## Follow-up (6.1, 6.3, 6.4, 6.5)

Split `setupPoll`; add the first-run download message + offline copy; `electronLanguages: ["en"]` and exclude `ghost-hands/scripts/**`; turn-latency work (overlaps screen-context-rule's prefetch).
