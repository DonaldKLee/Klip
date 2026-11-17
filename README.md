# 👻 Klip

Up to five ghosts live at the edge of your Mac's screen. Give one a task and it does the work in your apps while you watch: it looks at the screen, glides to each button, and clicks and types for you. Anything risky waits for your approval. Press **Esc**, or **Stop** in the top right corner, and it lets go.

Klip has no AI of its own. It drives the agent app you already use (Kiro CLI, Claude Code or Codex CLI) and gives it hands through **ghost-hands**, our open-source tool server.

Built for Kiroween 2026, Resurrection category: the 1990s desktop assistant, finally doing the work.

## Install it

You need a Mac with Apple silicon (M1 or later) on macOS 14 or later, and a Kiro account. If you use Kiro or Kiro Crew, you already have one.

### The easy way: ask Kiro to do it

Open a chat in **Kiro Crew** or **Kiro**, paste this, and press Return:

> Install Klip on my Mac. First install Kiro CLI with `curl -fsSL https://cli.kiro.dev/install | bash` if `kiro-cli` isn't there yet, and sign me in with `kiro-cli login`. Then install Klip with `curl -fsSL https://raw.githubusercontent.com/DonaldKLee/Klip/main/scripts/install.sh | bash`.

Kiro may ask before each command. Say yes. When `kiro-cli login` opens your browser, sign in with your Kiro account. Then go to **Step 3** below.

### Or do it yourself in three steps

**1. Open Terminal.** Press ⌘Space, type `Terminal`, and press Return.

**2. Paste these lines one at a time, pressing Return after each.**

```sh
curl -fsSL https://cli.kiro.dev/install | bash
kiro-cli login
curl -fsSL https://raw.githubusercontent.com/DonaldKLee/Klip/main/scripts/install.sh | bash
```

The first line installs Kiro CLI. The second opens your browser so you can sign in. The third downloads Klip, puts it in Applications and opens it. Skip the first two if you already have Kiro CLI.

**3. Open Klip and follow the checklist.** Klip checks that Kiro CLI is ready, then sets up its tools (a minute or two the first time). When macOS asks, allow the two permissions below. Then click **Try a practice task**: a ghost fills in a practice expense form from a practice receipt, using made-up files, and asks before the last step.

After that, click a ghost (or press ⌥⌘G), type a task, and press Return.

**If macOS says it can't open Klip:** this early build isn't notarized by Apple yet. Open System Settings → Privacy & Security, scroll down, and click **Open Anyway**. You only need to do this once. You can also [download the DMG](https://github.com/DonaldKLee/Klip/releases/latest) and drag Klip into Applications yourself.

## What Klip can do

- **Do tasks in your apps.** "Copy the totals from this receipt into the expense form, then file the PDF in Receipts." It works across Preview, your browser and Finder, none of which has an API for the others.
- **Ask before anything risky.** Send, Submit, Pay, Delete and pressing Return show a card first. No answer in 60 seconds counts as no.
- **Answer questions about your screen.** "What does this error mean?" It can look, read a page or document, and draw on the screen to point the way, without clicking anything.
- **Ask you when it isn't sure.** One short question with two or three answers to tap, or type your own, and it carries on.
- **Leave a receipt.** Every task that used your apps ends with what it did, step by step. History lists them all.
- **Notice when to help** (off until you turn it on): a copy-paste loop, a stuck dialog, a pile of unread messages, a long article, an assignment you seem stuck on, or 50 minutes without a break. It offers once and learns from a "no".
- **Save Routines.** Keep a task you repeat as a Routine, run it with one click, or schedule it.
- **Talk to it.** Press ⌥⇧Space to talk, or say "Hey Klip".
- **Up to five ghosts**, each with its own name, color, costume and chat. Only one uses your mouse and keyboard at a time.
- **Run on your Mac** (optional): private work can use a local model through [Ollama](https://ollama.com).

The full list is in [docs/features.md](docs/features.md).

## Requirements

- macOS 14 or later. The app download is for Apple silicon; on an Intel Mac use "Run it from source".
- One agent app, installed and signed in:
  - [Kiro CLI](https://kiro.dev/cli): `kiro-cli login`, or set `KIRO_API_KEY`
  - or Claude Code: `claude` (sign in on first run)
  - or Codex CLI: `codex login`

Klip asks for two macOS permissions, only when an agent first needs your screen:

- **Accessibility**, so the ghost can read button names and move the mouse.
- **Screen Recording**, so it can see the screen. Screenshots stay in memory and are never saved.

## Safe by design

- **The model proposes, the policy decides.** Before every click or keystroke, ghost-hands asks Klip for a decision. The policy engine (`app/src/shared/policy.ts`) is code the model cannot change. With no connection to Klip, there is no input.
- **You stay in control.** Esc, the Stop button or ⌥⌘. stops every helper in under a second, and Klip never takes your real mouse.
- **Risky steps ask first,** and wait for your OK for 60 seconds, then count as declined.
- **Some things are always off limits:** terminals, password managers, System Settings, password fields, and Klip itself.
- **Private by default.** Screenshots stay in memory. An agent gets the text and controls of the front app, and an image only after you say yes. Typed text is logged only as a character count.

## What's in this repo

| Folder or file | What it is |
|---|---|
| [`app/`](app) | The Mac app: Electron, React and TypeScript |
| [`app/src/main/`](app/src/main) | The main process: windows, the policy check for every action, approvals, the agent apps, storage |
| [`app/src/renderer/`](app/src/renderer) | What you see: the ghosts on the desktop (`overlay`), the chat panel (`panel`) and the quick bar (`quickbar`) |
| [`app/src/shared/`](app/src/shared) | Pure logic with tests: the policy engine, the message formats, the ghost's states, proactive tips |
| [`ghost-hands/`](ghost-hands) | The tool server that gives agents eyes and hands on macOS (Python, MCP) |
| [`.kiro/`](.kiro) | How Klip was built with Kiro: 21 specs, 4 steering files, 3 hooks and 3 custom agents |
| [`docs/`](docs) | The product and design documents, numbered in the order they were written |
| [`docs/01-project-overview.md`](docs/01-project-overview.md) | The project overview: press release, FAQ and goals |
| [`docs/02-high-level-design.md`](docs/02-high-level-design.md) | The design, the threat model and every decision (D1 to D84) |
| [`docs/features.md`](docs/features.md) | Everything Klip does, in detail |
| [`site/`](site) | The website |
| [`scripts/`](scripts) | The installer and test checks |
| [`devpost.md`](devpost.md) | The Kiroween submission write-up |
| [`PRODUCT.md`](PRODUCT.md) | The product in one page |

## Run it from source

For developers. You need Node.js 22.13 or later and [uv](https://docs.astral.sh/uv/) (`brew install uv`). uv installs Python 3.12 for ghost-hands on first run.

```sh
git clone https://github.com/DonaldKLee/Klip.git
cd Klip/app
npm install
npm run dev
```

In development, macOS lists the permissions under **Electron**. The setup checklist updates on its own once you flip the switches. `npm run dist` builds the app and writes a DMG to `~/Klip-dist`.

Tests: `cd app && npm test` and `cd ghost-hands && uv run pytest`. No test moves your mouse or captures your screen.

## License

[MIT](LICENSE)
