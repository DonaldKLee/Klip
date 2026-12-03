# Requirements: setup-speed-and-first-run

Source: `docs/27-reliability-audit.md` sections 6 and 7.4.

## Requirements

1. (7.4) Klip SHALL find agent CLIs installed through nvm, volta, asdf, mise, fnm or pnpm. At startup it reads the login shell's PATH once (`$SHELL -ilc`, 3 s timeout, failure-tolerant, cached) and merges it into the search path, and the static list covers `~/.volta/bin`, `~/Library/pnpm`, `~/.asdf/shims`, `~/.local/share/mise/shims`, and the newest `~/.nvm/versions/node/*/bin`.
2. (6.2) `uv` SHALL NOT rewrite its lock or install the dev group at runtime: `uv sync --frozen --no-dev` for setup, and the MCP server spec launches with `uv run --frozen`.
3. (6.1, follow-up) The setup poll SHALL NOT re-run the three CLI login checks or `uv sync` every 3 s: permissions every 3 s; CLI detection on focus / Check again / at most every 30 s with a cheap `which` first; `uv sync` once per launch.
4. (6.3, follow-up) The README and setup step SHALL say the first launch downloads tools over the internet, with a clear offline message; optionally bundle the synced env in the DMG.
5. (6.4, follow-up) Build config SHALL set `electronLanguages: ["en"]` and exclude `ghost-hands/scripts/**`.
6. (6.5, follow-up) Turn-latency ideas: prefetch (screen-context-rule), `--no-sync` once synced, a kept Claude process, earlier streamed text.

## Status

- 7.4 (PATH) and 6.2 (uv flags) implemented and tested.
- 6.1, 6.3, 6.4, 6.5 follow-up.
