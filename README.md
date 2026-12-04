# 👻 Klip

**A friendly ghost that does the boring work on your Mac while you watch.**

You tell Klip what you want ("fill in this form", "file this receipt"). A little ghost floats over to each button, then clicks and types for you in your real apps. Before anything important, like Submit, Send, Pay or Delete, it stops and asks you first. Press **Esc** at any time and it lets go.

Remember the 1997 paperclip that offered to help and then couldn't do anything? Klip is that idea brought back, and this time it actually does the work. Built for Kiroween 2026 (Resurrection category).

**Website:** [donaldlee.xyz/Klip](https://donaldlee.xyz/Klip/) · **Download:** [latest release](https://github.com/DonaldKLee/Klip/releases/latest) · **License:** MIT

---

## Set it up (about 5 minutes)

### What you need

- A Mac with an Apple chip (M1 or newer). Check:  → About This Mac → **Chip** says "Apple M…".
- macOS 14 (Sonoma) or newer.
- An internet connection the first time you open Klip. It downloads its tools once (a managed Python and a few packages, about 150 MB), then works offline for the parts that don't need the AI.
- **One** AI app, installed and signed in. Klip uses it to think. Pick any one:

| AI app | Install (paste into Terminal) | Sign in |
|---|---|---|
| **Kiro CLI** (free account) | `curl -fsSL https://cli.kiro.dev/install \| bash` | `kiro-cli login` |
| **Claude Code** | `curl -fsSL https://claude.ai/install.sh \| bash` | run `claude` once and follow the steps |
| **Codex** | `brew install codex` or `npm i -g @openai/codex` | `codex login` |

You can install more than one and pick which one each ghost uses later. Optional: [Ollama](https://ollama.com) to run a model on your own Mac, so nothing leaves your computer.

Klip brings the rest of its tools itself.

There are two ways to install it. **Way A is the easiest.** Pick one.

---

### Way A: copy and paste into Terminal (easiest)

**1. Open Terminal.** Press **⌘ Space**, type `Terminal`, and press **Return**.

**2. Copy this line, paste it into Terminal, and press Return.** It installs Kiro (the AI Klip uses).

```sh
curl -fsSL https://cli.kiro.dev/install | bash
```

**3. Sign in to Kiro.** Paste this and press Return. Your web browser opens. Sign in, then come back to Terminal.

```sh
kiro-cli login
```

> If Terminal says `command not found: kiro-cli`, close the Terminal window, open a new one, and try step 3 again.

**4. Install Klip.** Paste this and press Return. It downloads Klip, puts it in your Applications folder, and opens it.

```sh
curl -fsSL https://raw.githubusercontent.com/DonaldKLee/Klip/main/scripts/install.sh | bash
```

This way skips the "Apple can't check this app" warning, because the installer tells your Mac you trust it.

Now go to **[First time you open Klip](#first-time-you-open-klip)**.

---

### Way B: download the app from the website

Use this if you clicked **Download for Mac** on the website or on GitHub.

**1. Install Kiro and sign in.** Do steps 1 to 3 of **Way A** above. Klip needs Kiro to work.

**2. Download Klip.** Go to the [latest release](https://github.com/DonaldKLee/Klip/releases/latest) and click **Klip-arm64.dmg** under **Assets**. Wait for it to finish (about 140 MB).

**3. Install it.** Open your **Downloads** folder and double-click **Klip-arm64.dmg**. A window opens. Drag the **Klip** icon onto the **Applications** folder in that window.

**4. Let macOS open it (it blocks unregistered apps the first time, that's expected).**

Klip is free and open source, but this early version isn't registered with Apple yet, so macOS won't open it on the first try. This is the "allow an untrusted app" step, and you only do it once. After this, Klip opens like any other app.

**First, try to open Klip so macOS remembers it:**

1. Open your **Applications** folder and double-click **Klip**.
2. A box appears. The wording depends on your macOS version:
   - macOS 15 (Sequoia): *"Klip" Not Opened — Apple could not verify "Klip" is free of malware…*
   - macOS 14 (Sonoma): *"Klip" can't be opened because Apple cannot check it for malicious software.*
3. Click **Done** (Sequoia) or **Cancel** (Sonoma). **Do not** click *Move to Trash*. Nothing is wrong; you're just telling macOS you tried.

**Then allow it in Settings:**

4. Open **System Settings** ( menu → **System Settings**).
5. Click **Privacy & Security** in the left sidebar.
6. Scroll down to the **Security** section (near the bottom). You'll see a line: *"Klip" was blocked to protect your Mac.* next to an **Open Anyway** button. Click **Open Anyway**.
7. Confirm with Touch ID or your Mac password if it asks.
8. One last box appears asking if you're sure. Click **Open Anyway** (on Sonoma it may just say **Open**).

Klip opens. You won't have to do this again.

> Apple documents this same flow here: [Safely open apps on your Mac](https://support.apple.com/en-us/102445) (see the "If you want to open an app that hasn't been notarized" section).

> **Don't see the "Klip was blocked" line or an "Open Anyway" button?** It only appears for about an hour after you try to open Klip, and it sits under the **Security** heading, below Location Services and the other privacy items, so scroll all the way down. If it's gone, double-click **Klip** in Applications again, then go straight back to **Privacy & Security**.
>
> **Still blocked after all that?** This one command clears the "downloaded from the internet" flag so macOS stops warning you. Paste it into Terminal, press Return (type your password if asked, you won't see it as you type), then open Klip again:
>
> ```sh
> xattr -dr com.apple.quarantine /Applications/Klip.app
> ```
>
> It only touches Klip, and changes nothing else on your Mac. If Terminal says *No such file or directory*, Klip isn't in your Applications folder yet; finish step 3 of Way B first.

---

### First time you open Klip

A setup checklist opens. Just follow it from top to bottom.

1. **Klip finds Kiro.** If you signed in earlier, this turns green by itself.
2. **Klip sets up its tools.** This takes a minute or two the first time. Leave it running.
3. **Two permissions.** Klip needs to see your screen and move the mouse. When your Mac asks:
   - Click **Open System Settings**.
   - Turn on the switch next to **Klip** under **Accessibility**.
   - Do the same under **Screen & System Audio Recording** (called **Screen Recording** on older macOS).
   - If your Mac says Klip needs to restart, click **Quit & Reopen**.

   The checklist updates on its own when the switches are on.
4. **Click "Try a practice task".** A ghost fills in a practice expense form from a practice receipt, using made-up files. Watch it move from field to field. Right before the last step, it shows a card asking you to approve. Click **Approve**.

That's it. You're set up. 🎉

---

## Things to try

Press **⌥Space** (Option + Space) from any app to open the quick bar, type what you want, and press **Return**. You can also click a ghost resting at the edge of your screen, or press **⌥⌘G** to summon one.

| Try this | What you'll see |
|---|---|
| "Summarize this page for me" on any article or PDF | It reads the whole thing and gives you the short version. It doesn't click anything. |
| "Circle the unsubscribe link" on a page | It draws a circle right on your screen so you can see where it is. It shows; you click. |
| "Open iMessage and reply to my unread messages" | It opens Messages, drafts a reply to each one, and asks you before it sends anything. |
| "Teach me how to do this" when you're stuck | It walks you through it step by step on your own screen, instead of doing it for you. |
| Press **Esc** while it's working | It lets go right away and tells you it stopped. |
| Ask it to type in Terminal or a password box | It refuses. Some things are always off limits. |

**To stop it:** Esc stops the ghost that's working. ⌥⌘. stops every helper at once (that's Option, Command, period). Quitting Klip stops everything.

---

## If something goes wrong

| Problem | Fix |
|---|---|
| "Kiro isn't signed in" in the checklist | Open Terminal, run `kiro-cli login`, sign in, then click **Check again** in Klip. |
| The ghost doesn't move or click | Make sure **Klip** is switched on under both **Accessibility** and **Screen Recording** in System Settings → Privacy & Security. Then quit Klip and open it again. |
| The permission switches are on, but Klip still asks | In Klip, open **Settings → This Mac** and click **Reset and try again**. |
| Permissions were on, now Klip asks again (after updating) | An update can reset macOS permissions. Click **Fix it** when Klip offers it, or open **Settings → This Mac → Reset and try again**. |
| "Claude Code is not installed" but `claude` works in Terminal | You installed it with nvm, volta or mise. Update Klip (it now reads your shell's PATH), or run `ln -s "$(which claude)" ~/.local/bin/claude`. |
| Setup is stuck on "Setting up tools" | Klip needs the internet once to download its tools. Connect and click **Check again**. **Copy details** shows what failed. |
| "Apple could not verify Klip" / "Klip Not Opened" / app won't open after downloading the .dmg | Normal for an unregistered app. Go to **System Settings → Privacy & Security**, scroll to **Security**, and click **Open Anyway** next to the "Klip was blocked" line. Full steps: step 4 of **[Way B](#way-b-download-the-app-from-the-website)**. |
| "The download is for Apple silicon" | You have an Intel Mac. See **[For developers](#for-developers)** to run it from source. |

---

## Updating Klip

Run the install line from **[Way A](#way-a-copy-and-paste-into-terminal-easiest)** again, or download the newest `Klip-arm64.dmg` from **[Way B](#way-b-download-the-app-from-the-website)** and drag it over the old one. If Klip says macOS turned off its permissions after an update, click **Fix it** (or **Settings → This Mac → Reset and try again**).

---

## Uninstalling

Quit Klip, then drag **Klip** from your Applications folder to the Trash. To also clear its settings, delete `~/Library/Application Support/Klip`. To remove its permissions, open System Settings → Privacy & Security → Accessibility (and Screen Recording), select Klip, and click **−**.

---

## Is it safe?

- **It asks before anything important.** Submit, Send, Pay, Delete and pressing Return show a card first. If you don't answer within 60 seconds, the answer is no.
- **You can always stop it.** Esc works at any time, in under a second.
- **Some things are always off limits:** passwords, password managers, Keychain, Terminal and System Settings.
- **The AI can't change the rules.** The AI only suggests what to do. Klip's own code decides whether it's allowed, before every single click.
- **Nothing is saved without you knowing.** Screenshots stay in memory and are never saved. Klip has no account, no tracking and no analytics.

---

## What Klip can do

- **Do tasks in your apps**, like filling forms, copying numbers from a PDF into a website, or filing documents into folders.
- **Help without doing it for you.** Stuck on homework? It points at the steps and never gives the answer.
- **Notice when you might want help** (off until you turn it on). It offers once and backs off if you say no.
- **Talk to it.** Press ⌥⇧Space to talk, or say "Hey Klip".
- **Save routines** for jobs you repeat, and run them with one click or on a schedule.
- **Keep it private.** It can use an AI model that runs on your own Mac (with [Ollama](https://ollama.com)), so nothing leaves your computer.
- **Up to five ghosts**, each with its own name, color and outfit. Only one uses your mouse at a time.
- **Bring your own AI.** Klip works with Kiro CLI, and also with Claude Code or Codex if you have them.

The full list is in [docs/features.md](docs/features.md).

---

## For developers

### Requirements

- macOS 14 or later. The download is for Apple silicon; on an Intel Mac, run it from source.
- One AI agent app, installed and signed in. Klip works with any of these:
  - [Kiro CLI](https://kiro.dev/cli): `kiro-cli login`
  - Claude Code: `claude` (sign in on first run)
  - Codex: `codex login`

### Run it from source

You need [Node.js](https://nodejs.org) 22.13 or newer and [uv](https://docs.astral.sh/uv/) (`brew install uv`).

```sh
git clone https://github.com/DonaldKLee/Klip.git
cd Klip/app
npm install
npm run dev
```

When you run from source, macOS lists the permissions under **Electron** instead of Klip. `npm run dist` builds the app.

### Run the tests

```sh
cd app && npm test
cd ../ghost-hands && uv run pytest
```

No test moves your mouse or takes a screenshot.

### What's in this repo

| Folder | What it is |
|---|---|
| [`app/`](app) | The Mac app (Electron, React, TypeScript) |
| [`ghost-hands/`](ghost-hands) | The tool that gives the AI eyes and hands on your Mac (Python, MCP server) |
| [`.kiro/`](.kiro) | How Klip was built with Kiro: specs, steering docs, hooks and custom agents |
| [`docs/`](docs) | Design documents, in the order they were written |
| [`site/`](site) | The website |
| [`scripts/`](scripts) | The installer |
| [`devpost.md`](devpost.md) | The Kiroween write-up, including how we used Kiro |

## License

[MIT](LICENSE). Free to use, change and share.
