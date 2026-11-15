# Klip

Up to five ghosts live at the edge of your Mac's screen. Give one a task and it does the work in your apps while you watch: it looks at the screen, glides to each button, and clicks and types for you. Anything risky waits for your approval. Press **Esc**, or **Stop** in the top right corner, and it lets go.

Klip has no AI of its own. It drives the agent CLI you already use (Kiro CLI, Claude Code or Codex CLI) and gives it desktop tools through **ghost-hands**, our MCP server.

Built for Kiroween 2026, Resurrection category: the 1990s desktop assistant, finally doing the work.

## Try it in 3 steps

**1. Have an agent CLI signed in.** Skip this if you already do. Kiro CLI is the first choice:

```sh
kiro-cli login
```

**2. Install Klip** (Apple silicon, macOS 14 or later). Pick one:

```sh
# Homebrew
brew install --cask DonaldKLee/klip/klip

# or one line, no Homebrew needed
curl -fsSL https://raw.githubusercontent.com/DonaldKLee/Klip/main/scripts/install.sh | bash
```

**3. Open Klip and click "Try a practice task".** A ghost fills in a practice expense form from a practice receipt, using made-up files, and asks before the last step. When macOS asks, allow the two permissions below.

After that, click a ghost (or press ⌥⌘G), type a task, and press Return.

## Requirements

- macOS 14 or later. The app download is for Apple silicon; on an Intel Mac use "Run it from source".
- One agent CLI, installed and signed in:
  - [Kiro CLI](https://kiro.dev/cli): `kiro-cli login`, or set `KIRO_API_KEY`
  - or Claude Code: `claude` (sign in on first run)
  - or Codex CLI: `codex login`

Klip asks for two macOS permissions, only when an agent first needs your screen:

- **Accessibility**, so the ghost can read button names and move the mouse.
- **Screen Recording**, so it can see the screen. Screenshots stay in memory and are never saved.

The build is not notarized yet. Both installers above clear the download flag for you. If you opened the DMG by hand and macOS blocks it, go to System Settings → Privacy & Security and click **Open Anyway**.

## Run it from source

You need Node.js 22.13 or later and [uv](https://docs.astral.sh/uv/) (`brew install uv`). uv installs Python 3.12 for ghost-hands on first run.

```sh
git clone https://github.com/DonaldKLee/Klip.git
cd Klip/app
npm install
npm run dev
```

In development, macOS lists the permissions under **Electron**. The setup checklist updates on its own once you flip the switches. `npm run dist` builds the app and writes a DMG to `~/Klip-dist`.

## Safe by design

- **The model proposes, the policy decides.** Before every click or keystroke, ghost-hands asks the app for a decision. The policy engine (`app/src/shared/policy.ts`) is a pure function the model cannot change. With no bridge, there is no input.
- **You stay in control.** Esc, the Stop button or ⌥⌘. stops every helper in under a second, and Klip never takes your real mouse.
- **Risky steps ask first.** Send, Submit, Pay, Delete and similar buttons wait for your OK for 60 seconds, then count as declined.
- **Some things are always off limits:** terminals, password managers, System Settings, password fields, and Klip itself.
- **Local by default.** Screenshots stay in memory. An agent gets the text and controls of the front app, and an image only after you say yes. Habits and offers can run on a local model through [Ollama](https://ollama.com).

## More

- [Everything Klip does](docs/features.md): helpers, Remote control, Routines, Scheduled, the Assistant, local models, shortcuts and limits.
- [Project overview (PR/FAQ)](docs/01-project-overview.md) and [high-level design](docs/02-high-level-design.md).
- Tests: `cd app && npm test` and `cd ghost-hands && uv run pytest`. More in [docs/features.md](docs/features.md#tests).

## License

[MIT](LICENSE)
