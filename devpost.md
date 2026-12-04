# 👻 Klip: the desktop helper, back from the dead, and this time it does the work

> **Category:** Resurrection
> **The dead tech:** the 1997 paperclip assistant. It noticed what you were doing, interrupted, never took no for an answer, and could only point you at a help page. It was switched off by default in 2001.
> **Klip in one line:** a friendly ghost that lives on your Mac, notices when you could use a hand, offers once, and then clicks and types in your real apps while you watch. Anything risky waits for your OK. Esc takes control back in under a second.
> **Try it:** [download for Mac](https://github.com/DonaldKLee/Klip/releases/latest) · [setup in 5 minutes](https://github.com/DonaldKLee/Klip#set-it-up-about-5-minutes) · [website](https://donaldlee.xyz/Klip/) · [repo](https://github.com/DonaldKLee/Klip)

---

## Summary for judges

- **What it is:** a finished macOS app. Up to five ghosts sit at the edge of your screen. Give one a task and it does it in any Mac app, moving to each button before it clicks, so you see every step coming.
- **Who it's for:** anyone who wastes time moving information between apps that don't talk to each other: students, job seekers, anyone filing expenses.
- **Why it's safe:** the AI only suggests actions. A policy engine in Klip's own code decides each one, over a locked channel the AI can't reach. Submit, Send, Pay and Delete always ask first, unless you turn on Full access yourself.
- **How Kiro built it:** 41 Kiro specs (over 570 tasks done), 4 steering docs, 3 hooks, 3 custom read-only agents, and property-based tests on every safety rule. I built it across Kiro IDE, Kiro Crew and Kiro CLI, by myself.
- **Kiro runs inside it too:** Klip's first and default brain is Kiro CLI. Kiro is how I built Klip *and* the engine that does the work.

---

## 💡 Inspiration

In 1997, a little paperclip could tell you were writing a letter. All it could do about it was open a wizard. Almost thirty years later we have the opposite problem: AI can plan, write and reason, but it's trapped in a chat window. It can't copy the totals from a PDF receipt into a web form, because no app in that chain has an API for the others.

I wanted the helper we were promised in the 90s: a character on the desktop that notices the boring part, does it, and leaves you in charge. So I dug it up and fixed what killed it. That is the whole project in one idea: **resurrect the desktop assistant, and give it the hands it never had.**

| What killed the paperclip | What Klip does instead |
|---|---|
| It pointed at help text. You did the work. | It does the task in your real apps while you watch. |
| It popped up mid-sentence and stole your typing. | Its bubble never takes focus, waits for a pause, and stays quiet in meetings. |
| It never learned that you said no. | Each "Not now" rests a tip longer: a day, 3 days, a week, then a month. |
| It was on by default, everywhere. | Tips stay off until you read a short promise of exactly what it notices. |
| You had to trust a cartoon. | Every click passes rules in code that the AI can't change. |

### Why this is a resurrection, not a remake

Bringing back the paperclip as a chatbot would be a remake. I brought back the **job** the old assistant was meant to do, and kept what made it that assistant: a character that lives on your desktop, a gallery of them to choose from, "it looks like you're..." help, and the idea of offering a hand before you ask. What changed is the technology underneath. An agent can now read the screen through the macOS accessibility tree and act in any app, an MCP server gives it those hands, and a policy engine turns the polite behaviour into a rule instead of a hope. Those are why the idea finally works in 2026 when it couldn't in 1997.

---

## 🎃 What it does

Press **⌥Space** from any app, type what you want, and press Return. Here's the kind of thing people ask:

**"Summarize this page for me."** It reads the whole article or PDF and hands back the short version. It only reads; it never clicks.

**"Circle the unsubscribe link."** It draws right on your screen, circles, arrows, numbered steps and sticky notes, to show you exactly where to look and in what order. It shows you where; it never clicks for you. (This is one of my favourite features: Klip can guide you through anything without touching it.)

**"Open iMessage and reply to my unread messages."** It opens Messages, drafts a reply to each one, and stops before it sends with a card that waits for you. No answer in 60 seconds counts as no.

**"Teach me how to do this."** Stuck on something, like a math problem or a setting you can't find? It walks you through it step by step on your own screen. In homework mode it shows the method and leaves the last step to you; it never writes the answer.

**It works with the AI you already have, even a private one.** Klip has no AI of its own. It runs on Kiro CLI by default, and also works with Claude Code and Codex, so you can use whichever one you already have. No paid plan? Point a ghost at a model running on your own Mac, and nothing leaves your computer.

**It's a whole crew.** Up to five ghosts, each with its own name, color and chat. One can lead and hand out jobs to the others. Only one uses the mouse at a time.

**You can always take over.** Press Esc and it lets go in under a second. ⌥⌘. stops every ghost at once. Some things are always off limits: passwords, password managers, Keychain, Terminal and System Settings.

**And more:** it fills in forms and leaves what it isn't sure of blank; you can talk to it ("Hey Klip"); it saves repeated work as Routines you can schedule; and every task ends with a receipt of exactly what it did. Ghosts earn costumes as they help, with thirty to unlock.

---

## 🧱 How I built it

```
You -> Klip app (ghosts, chat, approval cards)
     -> Klip main process 🛡️ policy engine
     -> starts the task in Kiro CLI
     -> Kiro CLI talks to ghost-hands over MCP (our eyes and hands)
     -> ghost-hands asks Klip 🔒 before every single action
     -> then reads the screen, clicks and types in your Mac apps
```

**The key idea is a second, locked channel.** The AI talks to **ghost-hands**, my open-source MCP server that can read the screen (through the macOS accessibility tree) and move the mouse. But before *every* click or keystroke, ghost-hands has to ask Klip over a private, token-protected socket. Klip's policy engine answers allow, ask or deny. No allow for that exact request means nothing happens. The AI never sees this channel, so it can't talk its way past it.

The same events drive the ghost's movement, so it never looks busy when it isn't.

- **App:** Electron, React and TypeScript. A see-through overlay that never steals focus, a chat panel and a quick bar (⌥Space).
- **ghost-hands:** Python 3.12 and the official MCP Python SDK, bundled inside the app, with tools like `observe_screen`, `read_document`, `click_element`, `type_text` and `point_at`.
- **Policy engine:** a pure function (`app/src/shared/policy.ts`) that reads only structured fields, never the AI's words.
- **Local models:** optional, through Ollama, unloaded 30 seconds after it finishes.

---

## 🛠️ How I used Kiro

I built Klip alone, and Kiro is how one person shipped a finished app this size. I used three Kiro products, each for what it does best: **Kiro IDE** to start a feature (write the spec, argue with the design, build it task by task), **Kiro Crew** for long and wide work (day-long sessions with memory, parallel agents, checks in the running app), and **Kiro CLI** as the engine inside Klip and the runner for my custom agents.

| Kiro feature | How I used it | Why it mattered |
|---|---|---|
| **Vibe coding (Kiro IDE)** | I asked Kiro to pressure-test ideas against the category, then asked it what could kill the project. Those answers became my first experiments: would Kiro CLI load my MCP server headless, would macOS grant permissions through Electron -> CLI -> Python, would clicks land on Retina screens. | I found the hard problems on day one, not day twenty. |
| **Specs** | **41 specs** in `.kiro/specs/`, each with requirements, design and tasks. Every task names the requirement it closes, and every phase ends with a typecheck-and-test checkpoint. **Over 570 tasks done.** The open ones say why (they need a person at the Mac, or an Apple Developer account). | A spec survives a new session; a vibe doesn't. Every feature had a checklist the next session could pick up, which is how one person kept 41 features straight. |
| **Steering** | 4 docs always in context: `product.md` (my tenets and words), `tech.md` (no `any`, validate every message between processes), `security.md` (8 rules; weakening one needs a written decision) and `testing.md` (the property tests each module must keep). | Because of `security.md`, no agent ever added a "debug bypass" to the safety channel, even when it would have made debugging easier. |
| **Hooks** | A security reminder whenever an agent is about to edit one of the five safety files, plus test-on-save for the app (Vitest + typecheck) and for ghost-hands (pytest). | Broken safety code got caught the second it was saved, not at review time. |
| **Custom agents** | 3 agents in `.kiro/agents/`, run headless on Kiro CLI. **policy-auditor** and **spec-auditor** can read but can't write. **test-smith** can write tests but can't touch the safety files. | "Give the reviewer no pen." Working solo, I had no second person to review the safety code, so I made the reviewer an agent that couldn't change anything. It found two real holes (below), and I trusted its report because it couldn't have edited the code to hide them. |
| **MCP** | ghost-hands *is* an MCP server, and it's the product: it gives any agent app eyes and hands on a Mac, gated by Klip. | Without it, no agent app could use a Mac safely. MCP is what lets Klip work with Kiro CLI, Claude Code and Codex alike. |
| **Property-based testing** | fast-check and Hypothesis on every rule that must never fail. **All 2,170 tests pass** (1,765 app, 405 ghost-hands). | Properties caught bugs that examples missed (below). |
| **Kiro Crew** | Parallel agents, each owning named files, so they never overwrote each other. A read-only review agent on every policy change. The running app checked at every window size, in light and dark. | A solo builder can't run three tasks at once; Kiro Crew could, so big features shipped in parallel waves and an agent reviewer caught a real bug before it merged. |

I didn't use Kiro Powers or Kiro Web.

### One spec line that shaped a feature

From `.kiro/specs/show-me-how/requirements.md`:

> *"...stop before the final answer; put a 'Your turn' note where the answer goes; never write the answer, the final number or a finished sentence, even if asked in the same message."*

That line turned "AI homework help" into a tutor that points at the method and hands the last step back to the student. It's also why the ghost only *looks* in that mode: look-only is enforced by the policy engine, not by asking the AI nicely.

### Bugs Kiro's agents caught that I would have shipped

- **The hidden Return key.** policy-auditor found that `type_text` only treated `"\n"` as pressing Return, while `\r` and other line breaks also press Return in many apps. A ghost could have sent a message without asking. Fixed test-first.
- **The password check that ran too early.** It also found `press_keys` checked for a password field *before* bringing the app to the front instead of after.
- **"Don't ask again" that went too far.** A Crew review agent found that ticking "don't ask again" on Return in Slack would have let later messages send without asking. The fix and a property test went in before merging.
- **A one-in-a-hundred bug.** A property test found a file-name rule that failed on inputs like `SW0ez$..ar`.

---

## 🩸 Challenges

- **The approval that approved itself away.** Clicking Approve made Klip the front app, so the approved Return landed in Klip instead of the form. I found it in the audit log. Now ghost-hands brings the target app forward before every input.
- **Ghosts photobombing the AI.** Screenshots showed the ghosts and confused the model. Klip now hides its own windows from every screenshot.
- **Helpful tips that went silent.** In a week of real use, 11 of 16 tips timed out unseen, and each miss counted as a "no", so Klip went quiet. A missed bubble no longer counts as a no.
- **Battery.** A full-screen see-through window animating all day is expensive. The ghosts go still after 20 quiet seconds and only blink.

## 🏆 What I'm proud of

- **Safety in code, not prompts.** Every action needs an allow for its exact request, over a channel the AI can't reach.
- **The ghost never pretends.** It moves only when real work happens.
- **A finished app, not a demo:** a setup checklist, a practice task, approval cards, receipts, History, light and dark themes, and a website. One person, built with Kiro, in the submission window.

## 📚 What I learned

- **Write it down first.** A press release, a design doc with 90 numbered decisions, then specs. It felt slow on day one and paid off by day three, because every new session knew *why* a rule existed.
- **Parallel agents need borders, not trust.** Naming the files each agent owns, and re-running the tests myself, is what made parallel work safe.
- **Give the reviewer no pen.** With no teammate to review the safety code, an agent that couldn't edit the code is the one whose report I believed.

## 🔮 What's next

- Apple signing and notarization, so the first launch needs no *Open Anyway*.
- Publish a score for the receipt task on a clean Mac (the test harness is built).
- A Kiro Crew app that tells a ghost when a Crew task finishes or needs you.

---

## 🚀 Try it

You need a Mac with an Apple chip on macOS 14 or newer, and a free Kiro account. The [README](https://github.com/DonaldKLee/Klip#set-it-up-about-5-minutes) walks through it step by step. In short:

1. Install Kiro CLI and sign in: `curl -fsSL https://cli.kiro.dev/install | bash`, then `kiro-cli login`.
2. Install Klip: `curl -fsSL https://raw.githubusercontent.com/DonaldKLee/Klip/main/scripts/install.sh | bash`. Or [download the app](https://github.com/DonaldKLee/Klip/releases/latest); this early build isn't notarized, so the first time, open System Settings -> Privacy & Security -> **Open Anyway**.
3. Follow Klip's checklist, allow the two permissions, and click **Try a practice task**.

Run the tests with `cd app && npm test` and `cd ghost-hands && uv run pytest`. No test moves your mouse.

*Klip is free and open source under the MIT License. Built for Kiroween 2026, starting October 30, 2026.*
