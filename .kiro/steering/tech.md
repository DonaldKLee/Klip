# Tech stack and conventions

## Layout
- `app/`: Electron + React + TypeScript, built with electron-vite.
  - `src/main/`: main process. Owns windows, the bridge server, policy, approvals, backends, store.
  - `src/preload/`: the only bridge between renderers and main. Exposes a small typed API.
  - `src/renderer/`: two React entry points, `overlay` (the ghost) and `panel` (chat, approvals, activity, settings, wardrobe).
  - `src/shared/`: pure TypeScript with no Node or DOM imports (protocol schemas, policy engine, ghost state machine, achievements). Everything here is unit and property tested.
- `ghost-hands/`: Python 3.12 MCP server managed with `uv`. macOS code lives only in `ghost_hands/macos/`.

## Commands
- App: `cd app && npm run dev`, `npm run typecheck`, `npm test` (Vitest, single run).
- ghost-hands: `cd ghost-hands && uv run pytest`.

## Conventions
- TypeScript strict mode. No `any` in `src/shared`.
- Validate every message that crosses a process boundary (bridge NDJSON, IPC, agent CLI stream) before use.
- Pure logic goes in `src/shared` or `ghost_hands/core`, side effects at the edges.
- Do not add a dependency for something the platform or a few lines of code already does. Ask first for any new runtime dependency.
- Electron renderers: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, strict CSP, bundled assets only.
