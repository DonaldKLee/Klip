# 👻 Klip: the desktop helper, back from the dead, and this time it does the work

> **Category:** Resurrection · **Also entering:** Best Demo, Bonus Blog, Social Blitz
> **The dead tech:** the 1997 paperclip assistant. It noticed what you were doing, interrupted, never took no for an answer, and could only point you at a help page. It was switched off by default in 2001.
> **Klip in one line:** a friendly ghost that lives on your Mac, notices when you could use a hand, offers once, and then clicks and types in your real apps while you watch. Anything risky waits for your OK. Esc takes control back in under a second.
> **Try it:** [download for Mac](https://github.com/DonaldKLee/Klip/releases/latest) · [setup in 5 minutes](https://github.com/DonaldKLee/Klip#set-it-up-about-5-minutes) · [website](https://donaldlee.xyz/Klip/) · [repo](https://github.com/DonaldKLee/Klip)

---

## Summary for judges

- **What it is:** a finished macOS app. Up to five ghosts sit at the edge of your screen. Give one a task and it does it in any Mac app, moving to each button before it clicks, so you see every step coming.
- **Who it's for:** anyone who wastes time moving information between apps that don't talk to each other: students, job seekers, anyone filing expenses.
- **Why it's safe:** the AI only suggests actions. A policy engine in Klip's own code decides each one, over a locked channel the AI can't reach. Submit, Send, Pay and Delete always ask first.
- **How Kiro built it:** 34 Kiro specs (528 tasks done), 4 steering docs, 3 hooks, 3 custom read-only agents, and property-based tests on every safety rule. It was built across Kiro IDE, Kiro Crew and Kiro CLI.
- **Kiro runs inside it too:** Klip's first and default brain is Kiro CLI. Kiro is how Klip was built *and* the engine that does the work.

---

## 💡 Inspiration

In 1997, a little paperclip could tell you were writing a letter. All it could do about it was open a wizard. Almost thirty years later we have the opposite problem: AI can plan, write and reason, but it's trapped in a chat window. It can't copy the totals from a PDF receipt into a web form, because no app in that chain has an API for the others.

We wanted the helper we were promised in the 90s: a character on the desktop that notices the boring part, does it, and leaves you in charge. So we dug it up and fixed what killed it.

| What killed the paperclip | What Klip does instead |
|---|---|
| It pointed at help text. You did the work. | It does the task in your real apps while you watch. |
| It popped up mid-sentence and stole your typing. | Its bubble never takes focus, waits for a pause, and stays quiet in meetings. |
| It never learned that you said no. | Each "Not now" rests a tip longer: a day, 3 days, a week, then a month. |
| It was on by default, everywhere. | Tips stay off until you read a short promise of exactly what it notices. |
| You had to trust a cartoon. | Every click passes rules in code that the AI can't change. |

---

## 🎃 What it does

**It shows you how, without doing your homework.** Stop typing on a math problem and the ghost offers once: *"You seem stuck on this one. Want me to show you how?"* Say yes and it floats to each step and leaves a short note beside it. It never writes the answer.

**It takes the boring forms off your plate.** "Fill in this job application." It types what it knows about you, leaves blank anything it isn't sure of, and stops before **Submit** with a card that waits for you. No answer in 60 seconds counts as no.

**It works with the AI you already have, even a private one.** Klip has no AI of its own. It drives Kiro CLI (or Claude Code or Codex). No paid plan? Point a ghost at a model running on your own Mac, and nothing leaves your computer.

**It's a whole crew.** Up to five ghosts, each with its own name, color and chat. One can lead and hand out jobs to the others. Only one uses the mouse at a time.

**You can always take over.** Press Esc and it lets go in under a second. ⌥⌘. stops every ghost at once. Some things are always off limits: passwords, password managers, Keychain, Terminal and System Settings.

**And more:** it draws circles and numbered steps on your screen to show you where to click; reads whole pages and PDFs; you can talk to it ("Hey Klip"); it saves repeated work as Routines you can schedule; and every task ends with a receipt of exactly what it did. Ghosts earn costumes as they help, with thirty to unlock.

---

## 🧱 How we built it

```mermaid
flowchart LR
    you(["You"]) --> panel["Klip app<br/>ghosts · chat · approval cards"]
    panel --> main["Klip main process<br/>🛡️ policy engine"]
    main -- "starts the task" --> cli["Agent CLI<br/>Kiro CLI (default)"]
    cli -- "MCP" --> gh["ghost-hands<br/>our MCP server: eyes and hands"]
    gh -- "🔒 asks before every action" --> main
    gh -- "reads the screen, clicks, types" --> apps["Your Mac apps"]
```

**The key idea is a second, locked channel.** The AI talks to **ghost-hands**, our open-source MCP server that can read the screen (through the macOS accessibility tree) and move the mouse. But before *every* click or keystroke, ghost-hands has to ask Klip over a private, token-protected socket. Klip's policy engine answers allow, ask or deny. No allow for that exact request means nothing happens. The AI never sees this channel, so it can't talk its way past it.

The same events drive the ghost's movement, so it never looks busy when it isn't.

- **App:** Electron, React and TypeScript. A see-through overlay that never steals focus, a chat panel and a quick bar (⌥Space).
- **ghost-hands:** Python 3.12 and the official MCP Python SDK, bundled inside the app, with tools like `observe_screen`, `read_document`, `click_element`, `type_text` and `point_at`.
- **Policy engine:** a pure function (`app/src/shared/policy.ts`) that reads only structured fields, never the AI's words.
- **Local models:** optional, through Ollama, unloaded the moment a task ends.

---

## 🛠️ How we used Kiro

We used three Kiro products, each for what it does best: **Kiro IDE** to start a feature (write the spec, argue with the design, build it task by task), **Kiro Crew** for long and wide work (day-long sessions with memory, parallel agents, checks in the running app), and **Kiro CLI** as the engine inside Klip and the runner for our custom agents.

| Kiro feature | How we used it | Why it mattered |
|---|---|---|
| **Vibe coding** | We asked Kiro to pressure-test ideas against the category, then asked it what could kill the project. Those answers became our first experiments: would Kiro CLI load our MCP server headless, would macOS grant permissions through Electron → CLI → Python, would clicks land on Retina screens. | We found the hard problems on day one, not day twenty. |
| **Specs** | **34 specs** in `.kiro/specs/`, each with requirements, design and tasks. Every task names the requirement it closes, and every phase ends with a typecheck-and-test checkpoint. **528 tasks done.** The open ones say why (they need a person at the Mac, or an Apple Developer account). | A spec survives a new session; a vibe doesn't. Every feature had a checklist the next session could pick up. |
| **Steering** | 4 docs always in context: `product.md` (our tenets and words), `tech.md` (no `any`, validate every message between processes), `security.md` (8 rules; weakening one needs a written decision) and `testing.md` (the property tests each module must keep). | Because of `security.md`, no agent ever added a "debug bypass" to the safety channel, even when it would have made debugging easier. |
| **Hooks** | A security reminder whenever an agent is about to edit one of the five safety files, plus test-on-save for the app (Vitest + typecheck) and for ghost-hands (pytest). | Broken safety code got caught the second it was saved, not at review time. |
| **Custom agents** | 3 agents in `.kiro/agents/`, run headless on Kiro CLI. **policy-auditor** and **spec-auditor** can read but can't write. **test-smith** can write tests but can't touch the safety files. | "Give the reviewer no pen." The read-only auditor found two real holes (below), and we trusted its report because it couldn't have changed anything. |
| **MCP** | ghost-hands *is* an MCP server, and it's the product: it gives any agent app eyes and hands on a Mac, gated by Klip. | Without it, no agent app could use a Mac safely. MCP is what lets Klip work with Kiro CLI, Claude Code and Codex alike. |
| **Property-based testing** | fast-check and Hypothesis on every rule that must never fail. **All 2,069 tests pass** (1,665 app, 404 ghost-hands). | Properties caught bugs that examples missed (below). |
| **Kiro Crew** | Parallel agents, each owning named files, so they never overwrote each other. A read-only review agent on every policy change. The running app checked at every window size, in light and dark. | Big features shipped in parallel waves, and a reviewer found a real bug before it merged. |

We didn't use Kiro Powers or Kiro Web.

### One spec line that shaped a feature

From `.kiro/specs/show-me-how/requirements.md`:

> *"…stop before the final answer; put a 'Your turn' note where the answer goes; never write the answer, the final number or a finished sentence, even if asked in the same message."*

That line turned "AI homework help" into a tutor that points at the method and hands the last step back to the student. It's also why the ghost only *looks* in that mode: look-only is enforced by the policy engine, not by asking the AI nicely.

### Bugs Kiro's agents caught that we would have shipped

- **The hidden Return key.** policy-auditor found that `type_text` only treated `"\n"` as pressing Return, while `\r` and other line breaks also press Return in many apps. A ghost could have sent a message without asking. Fixed test-first.
- **The password check that ran too early.** It also found `press_keys` checked for a password field *before* bringing the app to the front instead of after.
- **"Don't ask again" that went too far.** A Crew review agent found that ticking "don't ask again" on Return in Slack would have let later messages send without asking. The fix and a property test went in before merging.
- **A one-in-a-hundred bug.** A property test found a file-name rule that failed on inputs like `SW0ez$..ar`.

---

## 🩸 Challenges

- **The approval that approved itself away.** Clicking Approve made Klip the front app, so the approved Return landed in Klip instead of the form. We found it in the audit log. Now ghost-hands brings the target app forward before every input.
- **Ghosts photobombing the AI.** Screenshots showed the ghosts and confused the model. Klip now hides its own windows from every screenshot.
- **Helpful tips that went silent.** In a week of real use, 11 of 16 tips timed out unseen, and each miss counted as a "no", so Klip went quiet. A missed bubble no longer counts as a no.
- **Battery.** A full-screen see-through window animating all day is expensive. The ghosts go still after 20 quiet seconds and only blink.

## 🏆 What we're proud of

- **Safety in code, not prompts.** Every action needs an allow for its exact request, over a channel the AI can't reach.
- **The ghost never pretends.** It moves only when real work happens.
- **A finished app, not a demo:** a setup checklist, a practice task, approval cards, receipts, History, light and dark themes, and a website.

## 📚 What we learned

- **Write it down first.** A press release, a design doc with 90 numbered decisions, then specs. It felt slow on day one and paid off by day three, because every new session knew *why* a rule existed.
- **Parallel agents need borders, not trust.** Naming the files each agent owns, and re-running the tests ourselves, is what made parallel work safe.
- **Give the reviewer no pen.** The auditor that couldn't edit the code is the one whose report we believed.

## 🔮 What's next

- Apple signing and notarization, so the first launch needs no *Open Anyway*.
- Publish a score for the receipt task on a clean Mac (the test harness is built).
- A Kiro Crew app that tells a ghost when a Crew task finishes or needs you.

---

## 🚀 Try it

You need a Mac with an Apple chip on macOS 14 or newer, and a free Kiro account. The [README](https://github.com/DonaldKLee/Klip#set-it-up-about-5-minutes) walks through it step by step. In short:

1. Install Kiro CLI and sign in: `curl -fsSL https://cli.kiro.dev/install | bash`, then `kiro-cli login`.
2. Install Klip: `curl -fsSL https://raw.githubusercontent.com/DonaldKLee/Klip/main/scripts/install.sh | bash`. Or [download the app](https://github.com/DonaldKLee/Klip/releases/latest); this early build isn't notarized, so the first time, open System Settings → Privacy & Security → **Open Anyway**.
3. Follow Klip's checklist, allow the two permissions, and click **Try a practice task**.

Run the tests with `cd app && npm test` and `cd ghost-hands && uv run pytest`. No test moves your mouse.

*Klip is free and open source under the MIT License. Built for Kiroween 2026, starting October 30, 2026.*
