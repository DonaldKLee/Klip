# Tasks: setup-speed-and-first-run

- [x] 1. (7.4) Merge the login-shell PATH (cached, 3 s, test-skipped) and add version-manager dirs in `env.ts`.
  - [x] 1.1 `env.test.ts` covers the dirs, de-dup, and the no-hang guarantee.
- [x] 2. (6.2) `uv sync --frozen --no-dev` for setup; `uv run --frozen` for the MCP server.
- [x] 3. (6.1) Throttle the expensive setup recheck (three CLI login checks + uv sync) in `setupPoll` to once every 30 s; permissions stay on the 3 s cadence; an explicit recheck (focus, Check again) runs now and resets the window.
- [ ] 4. (6.3) First-run download message + offline copy; optionally bundle the env in the DMG.
- [x] 5. (6.4) `electronLanguages: ["en"]`; exclude `ghost-hands/scripts/**` from `extraResources`.
- [ ] 6. (6.5) Turn-latency work (prefetch overlaps screen-context-rule; `--no-sync` after 6.1).

## Done when (tasks 1-2)

A `claude` installed under nvm is found by Klip launched from Finder, and `uv` never rewrites its lock or installs the dev group at runtime.
