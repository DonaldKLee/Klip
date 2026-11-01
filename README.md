# KiroGo

Up to five ghosts live at the edge of your Mac's screen, each with its own Halloween name, color and conversation. Give one a task, and it does the work in your apps while you watch: it looks at the screen, glides to each button, and clicks and types for you. Anything risky waits for your approval. Press Esc or move the mouse and it lets go.

KiroGo has no AI of its own. It drives the agent CLI you already use (Kiro CLI, or Codex CLI) and gives it desktop tools through **ghost-hands**, our MCP server.

Built for Kiroween 2026, Resurrection category: the 1990s desktop assistant, finally doing the work.

## Requirements

- macOS 14 or later, Apple silicon or Intel
- Node.js 22.13 or later
- [uv](https://docs.astral.sh/uv/) (`brew install uv`). It installs Python 3.12 for ghost-hands on first run.
- One agent CLI, installed and signed in:
  - [Kiro CLI](https://kiro.dev/cli): `kiro-cli login`, or set `KIRO_API_KEY`
  - or Codex CLI: `codex login`

## Run it

```sh
git clone <this repo>
cd kiroween/app
npm install
npm run dev
```

On first launch the panel opens with a setup checklist. It checks your agent CLI, starts ghost-hands, and asks for two macOS permissions:

1. **Accessibility**, so the ghost can read button names and move the mouse.
2. **Screen Recording**, so it can see the screen. macOS may ask you to reopen the app afterward.

In development, macOS lists the permissions under **Electron**. The checklist updates on its own once you flip the switches.

Then click the ghost (or press ⌥⌘G), type a task, and press Return.

## How it works

```
Panel (React) ──IPC──▶ Electron main ──spawns──▶ agent CLI ──MCP stdio──▶ ghost-hands (Python)
                         ▲   policy engine                                    │  screenshots, AX tree,
                         └──────── bridge: Unix socket + token ◀──────────────┘  mouse and keyboard
```

Before every action, ghost-hands asks the app over the **bridge** for a decision. The **policy engine** (`app/src/shared/policy.ts`) is a pure function. It returns allow, ask, or deny, and the model cannot change it. If the bridge is missing, every tool fails with `BRIDGE_UNAVAILABLE`. The ghost's color and position come from those same bridge events, so it never looks busy when it isn't.

Each ghost's color is who it is. What it is doing shows on its name tag and badge:

| Badge | Means |
|---|---|
| Blue dot | Thinking or looking at the screen |
| Orange ring | Moving the mouse or typing |
| Pulsing purple dot, "Needs you" | Waiting for your approval (60 seconds, then it counts as declined) |
| Green check | Done |

**Many ghosts, one desktop.** Click + in the panel to add a ghost (five at most). Any number can chat, but only one can use the screen, mouse and keyboard at a time; its name tag shows a cursor. The others are told the desktop is busy and keep chatting. Idle ghosts wander and visit each other.

**Not in your screenshots.** The ghosts are hidden from screenshots you take, and ghost-hands leaves KiroGo's windows out of the screenshots it sends the model. Some screen-recording and screen-sharing apps on macOS 15 and later can still show them.

**Approvals:** pick a mode from the menu under the task box, or in Settings.

| Mode | The ghost asks before |
|---|---|
| Ask every time | every click, keystroke and scroll |
| Ask when risky (default) | the actions listed under "Asks first" below |
| Run free | nothing |

Blocked apps, password fields and the per-task limits apply in every mode.

**Blocked:** Terminal and other terminals, Keychain Access, System Settings, password managers, password fields, and KiroGo itself.
**Asks first (Ask when risky):** buttons like Send, Submit, Pay, and Delete; Return; ⌘Q and ⌘W; anything in Mail, Messages, Slack, Teams, or Discord.
**Limits per task:** 120 actions, 10 minutes, or 5 failures in a row.

During ghost tasks, only ghost-hands is connected to the agent. Tools from your other MCP servers would skip these checks.

Design docs: [Project overview (PR/FAQ)](docs/01-project-overview.md) and [high-level design](docs/02-high-level-design.md).

**Labs.** Crew (one ghost leads and hands parts of a task to the others) is off by default. Turn it on in Settings → Labs.

## Tests

```sh
cd ghost-hands && uv run python -m pytest   # coordinate mapping, key combos, actuator safety, bridge
cd app && npm test                          # policy, protocol, ghost state machine, achievements
cd app && npm run typecheck
```

Property-based tests use Hypothesis and fast-check. No test moves the real mouse or captures the screen. macOS calls sit behind a `Desktop` interface with a fake for tests.

## Repository layout

| Path | What |
|---|---|
| `app/src/main` | Electron main process: windows, bridge server, approvals, backends, store |
| `app/src/shared` | Pure, tested logic: protocol schemas, policy engine, ghost state machine, achievements |
| `app/src/renderer` | Overlay (the ghost) and panel (chat, activity, wardrobe, settings) |
| `ghost-hands/src/ghost_hands` | MCP server; `core/` is pure logic, `macos/` is the only code that touches macOS |
| `.kiro/` | Steering docs and hooks used to build this with Kiro |
| `docs/assets/ghost-sticker-sheet.png` | Source art for every ghost and status icon |

## License

[MIT](LICENSE)
