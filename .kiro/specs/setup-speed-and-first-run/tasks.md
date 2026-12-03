# Tasks: setup-speed-and-first-run

- [x] 1. (7.4) Merge the login-shell PATH (cached, 3 s, test-skipped) and add version-manager dirs in `env.ts`.
  - [x] 1.1 `env.test.ts` covers the dirs, de-dup, and the no-hang guarantee.
- [x] 2. (6.2) `uv sync --frozen --no-dev` for setup; `uv run --frozen` for the MCP server.
- [ ] 3. (6.1) Split `setupPoll`: permissions every 3 s; CLI detection throttled to 30 s with a cheap `which` first; `uv sync` once per launch.
- [ ] 4. (6.3) First-run download message + offline copy; optionally bundle the env in the DMG.
- [ ] 5. (6.4) `electronLanguages: ["en"]`; exclude `ghost-hands/scripts/**` from `extraResources`.
- [ ] 6. (6.5) Turn-latency work (prefetch overlaps screen-context-rule; `--no-sync` after 6.1).

## Done when (tasks 1-2)

A `claude` installed under nvm is found by Klip launched from Finder, and `uv` never rewrites its lock or installs the dev group at runtime.
