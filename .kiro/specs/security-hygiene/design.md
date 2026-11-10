# Design Document

## Overview

Seven small changes that make the code match `security.md` and `tech.md`. No feature, no new runtime dependency (`tech.md` asks to ask first; none is needed).

| # | Change | Files |
|---|---|---|
| 1 | Remove the on-disk screenshot fallback; sweep old files | `ghost-hands/src/ghost_hands/macos/quartz.py`, `server.py`, `core/errors.py`, tests |
| 2 | Token from a file for all backends | `app/src/main/ghost-hands.ts`, `backends/codex.ts`, `backends/kiro.ts`, `backends/claude.ts`, `ghost-hands/src/ghost_hands/bridge.py` |
| 3 | IPC schema layer | new `app/src/shared/ipc-schema.ts`, `app/src/main/index.ts` |
| 4 | Exact sender check, permission handler, production CSP | `app/src/main/index.ts`, `windows.ts`, `electron.vite.config.ts`, the three `*.html` files |
| 5 | Single-instance early return | `app/src/main/index.ts` |
| 6 | Move the capture helper | new `app/src/main/dev-capture.ts` |
| 7 | Fix rule 7 wording | `.kiro/steering/security.md`, `docs/02-high-level-design.md` |

## Architecture

```mermaid
flowchart LR
    r["Renderer (sandboxed)"] -- "IPC channel + args" --> trust{"exact sender URL?"}
    trust -- no --> drop["ignore"]
    trust -- yes --> parse{"ipc-schema.parse(channel, args)"}
    parse -- invalid --> err["reject, log code"]
    parse -- ok --> h["controller method (typed args)"]
```

## Components and Interfaces

### 1. Screenshots in memory only

`QuartzDesktop.capture_jpeg` tries `_capture_without` (composite of all windows but Klip's), then `mss`, then `_capture_with_screencapture`. Remove the third. If the first two fail, raise `ToolError(ErrorCode.CAPTURE_FAILED, "Klip could not capture the screen. Check that Screen Recording is on for Klip.")`. Add `CAPTURE_FAILED` to `core/errors.py` and to the server's error table.

Add `sweep_temp()` to `server.py` start-up: `for p in Path(tempfile.gettempdir()).glob("kirogo-*.png"): p.unlink(missing_ok=True)`. It runs once per process and never raises.

Test (`ghost-hands/tests/test_no_disk.py`): walk the AST of every module under `ghost_hands/` and fail on a call to `tempfile.*`, `NamedTemporaryFile`, `mkstemp`, or a subprocess whose first argument is `screencapture`. A grep-style test is crude but cheap and catches the regression the rule is about. Second test: with a fake desktop whose two capture methods raise, `observe_screen(include_screenshot=True)` returns `CAPTURE_FAILED` and creates no file.

### 2. Token delivery

Today `ghost-hands.ts` builds `env: { …, KIROGO_BRIDGE_TOKEN: bridge.token }` and Codex serialises it into `-c mcp_servers.<name>.env=…`. Change `ghost-hands.ts` to write the token to `<data>/run/tokens/<sessionId>` (inside the 0700 `run` directory, file mode 0600) and pass only the path:

```ts
env: { KIROGO_BRIDGE_SOCKET: bridge.socket, KIROGO_BRIDGE_TOKEN_FILE: tokenFile, … }  // no KIROGO_BRIDGE_TOKEN
```

`bridge.py`:

```python
def _read_token() -> str:
    path = os.environ.get("KIROGO_BRIDGE_TOKEN_FILE")
    if path:
        try:
            return Path(path).read_text().strip()
        except OSError:
            raise ToolError(ErrorCode.BRIDGE_UNAVAILABLE, "Klip's bridge token could not be read.")
    return os.environ.get("KIROGO_BRIDGE_TOKEN", "")
```

`revoke(sessionId)` in `bridge-server.ts` also unlinks the token file; start-up `cleanup.ts` empties `run/tokens/`. The file path is not secret, so it may stay in Codex's command line.

Why a file and not `env_vars`: Codex may support forwarding named variables from its own environment, which would avoid the file for Codex only. That is unverified, so Phase 0 includes a spike. If it works, the file is still kept for Claude and Kiro, so there is one path to test.

Test (`backends/launch-args.test.ts`): build the launch arguments for each backend with a token `"sentinel-token-123"` and assert the string appears in none of them. This is a sentinel-style test like the one the proactive spec already uses for stored data.

### 3. IPC schema layer

`app/src/shared/ipc-schema.ts` exports `IPC_SCHEMAS: Record<keyof typeof CH, Parser | 'none'>` where `Parser = (args: unknown[]) => ParseResult<unknown[]>`. It reuses the small `str`, `int`, `oneOf`, `bool` helpers from `protocol.ts` (move them to `shared/parse.ts` and import from both). `index.ts`'s `handle(channel, fn)` becomes:

```ts
function handle<K extends keyof typeof CH>(key: K, fn: (e, ...args: any) => unknown): void {
  ipcMain.handle(CH[key], (e, ...args) => {
    if (!trusted(e) || !controller) return undefined
    const schema = IPC_SCHEMAS[key]
    const r = schema === 'none' ? { ok: true, value: [] } : schema(args)
    if (!r.ok) { console.warn(`ipc: ${key}_invalid`); return undefined }
    return fn(e, ...(r.value as never[]))
  })
}
```

`any` is allowed here only because `index.ts` is outside `src/shared`; `ipc-schema.ts` itself has none. Migrate channels in batches (Phase 2), starting with the ones that currently pass values straight through: `dockGhosts` (x, y finite numbers), `overlayInteractive` (boolean), `resizeQuickBar` (finite number in range), `sendPrompt` (id, text ≤ 4000, options object with known keys), `setProactive` (patch is parsed again inside, keep both).

Test (`ipc-schema.test.ts`): every key of `CH` has an entry; every `'none'` entry is listed in the test with a reason; a fast-check property that for each parser, random JSON is either `ok` with a typed value or `!ok`, and never throws.

### 4. Sender check, permissions, CSP

`trusted(e)` compares `e.senderFrame.url` with a set built once from `windows.ts`: the three `file://` URLs under `app.getAppPath()/out/renderer/` (production), or `${ELECTRON_RENDERER_URL}/{panel,overlay,quickbar}.html` (development). Query strings and hashes are stripped before comparing (the panel uses `#`).

In `app.whenReady`, for the default session: `session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false))` and `setPermissionCheckHandler(() => false)`.

CSP: the `<meta>` tag in each HTML file keeps `ws://localhost:*` only in development. Use a small plugin in `electron.vite.config.ts`:

```ts
{ name: 'strip-dev-csp', apply: 'build', transformIndexHtml: (html) => html.replace(' ws://localhost:*', '') }
```

`'unsafe-inline'` for styles stays for now (React inline `style` attributes drive the ghost's position). Removing it is a separate, larger change and is out of scope.

### 5. Single instance

```ts
if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0) }
```

and `app.on('second-instance', …)` (already present) opens the panel. `process.exit(0)` before `whenReady` is registered ensures no window, bridge, store or sensor exists in the loser.

### 6. Capture helper

Move the whole `if (captureDir && !app.isPackaged) { … }` block to `app/src/main/dev-capture.ts` as `export async function runCapture(c: Controller): Promise<void>`. In `index.ts`: `if (!app.isPackaged && process.env.KIROGO_CAPTURE_DIR) (await import('./dev-capture')).runCapture(c)`. electron-vite already splits dynamic imports into their own chunk. Check that the production bundle does not contain the string `KIROGO_CAPTURE_DIR` outside that chunk, and add that to the build checklist.

### 7. Wording

`security.md` rule 7 becomes: "The bridge listens on a Unix socket in a per-user directory with mode 0700 (socket mode 0600). Each ghost session gets its own random token, which is revoked when the session closes." The HLD threat table row and decision D9 get the same words.

## Data Models

- **Token file**: a per-session file in the per-user directory (mode 0600) holding the random bridge token. Its path, not the token, is passed to the backend.
- **IPC schema table**: `ipc-schema.ts` maps each channel name to a parser `(args: unknown[]) => Typed | null`. A channel without an entry is rejected.
- **Trusted sender set**: the exact page URLs of Klip's own windows (hash and query ignored), passed to the pure `trusted(url, allowed)` function.

## Error Handling

- Token file unreadable: `BRIDGE_UNAVAILABLE` on the first tool call; the agent sees a plain message and the chat shows "Klip's desktop tools could not reach the app".
- IPC schema failure: the call returns `undefined`, a code is logged, and the renderer's own typing means this should only happen with a bug or a hostile page.
- Permission handler: always `false`; no UI.

## Testing Strategy

- Python: no-disk AST test; capture-failure test; bridge token reading (file present, file missing, env only).
- Vitest: sentinel token launch-args test per backend; IPC schema coverage and property test; `trusted()` as a pure function taking the allowed set, with a test table (exact page ok, other `file://` page no, `https://example.com` no, hash and query ignored).
- Manual: `ps -ww` while a Codex task runs shows no token; a second launch opens the panel and creates no second tray icon.

## Out of Scope

- Removing `'unsafe-inline'` styles.
- Signing and notarization (see `first-run-and-release`).
- A new threat model; the HLD's STRIDE table is only corrected, not redone.
