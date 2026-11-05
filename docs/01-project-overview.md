# Klip: Project Overview (PR/FAQ)

| Field | Value |
|---|---|
| Status | Draft v0.1, open for review |
| Owner | Donald Lee |
| Last updated | October 30, 2026 |
| Event | Kiroween 2026. Submissions close **December 4, 2026, 2:00 PM PT** |
| Submission category | Resurrection (one category per submission) |
| Related docs | [High-Level Design](02-high-level-design.md), [Low-Level Design](03-low-level-design.md) |

This document is written working backwards from launch, following the Amazon PR/FAQ format. The press release describes the product we intend to ship. The FAQs answer the questions a customer and a reviewer would ask. If a feature cannot be explained clearly in the press release, it is not in scope.

---

## 1. Tenets

Tenets guide decisions when two good options conflict. Unless you know better ones, these are ours.

1. **Visible over magical.** The user can always see what the ghost is doing and where it is about to act. The ghost's movement on screen reflects real actions, never decorative choreography.
2. **The user takes control back in under one second.** Pressing Esc or moving the mouse stops the ghost immediately, every time.
3. **The model proposes, the policy decides.** The AI can ask to click or type. A local policy engine, outside the model's control, decides whether that is allowed, needs approval, or is blocked.
4. **Local by default, honest about the cloud.** Klip stores everything on the Mac. Screenshots and prompts go only to the model provider behind the agent CLI the user chose, and the app says so plainly.
5. **One great flow before many flows.** A single cross-app task that works every time beats ten that work sometimes.

---

## 2. Press release

### Klip brings the desktop assistant back from the dead, and this time it does the work

*A friendly ghost lives on your Mac, reads your screen, and clicks, types and files things for you while you watch.*

**ONLINE, December 4, 2026.** Today we are launching Klip, a desktop companion for macOS that turns the AI coding agents developers already use into hands that can operate any app on their Mac.

In the late 1990s, desktop assistants like Clippy and Microsoft Agent offered to help but could only point at menus. They were retired because they interrupted people without being useful. Today, AI agents are capable, but they mostly live inside terminals and chat windows. They can write code, yet they cannot fill in a web form, rename a stack of downloads, or copy numbers from a PDF into a spreadsheet unless someone has built an API for that exact app.

Klip closes that gap. A small ghost floats at the edge of the screen. Click it and a chat panel opens. Ask it to "copy the totals from invoice.pdf into the expense form and file the PDF in Receipts," and the ghost gets to work. It looks at the screen, reads the names of buttons and fields through macOS accessibility, then glides to each target and takes over the cursor to click and type. You see every step as it happens. Anything risky, such as pressing Send, typing into a password field, or acting inside System Settings, is either paused for your approval or blocked outright. Press Esc or move your mouse, and the ghost lets go instantly.

Klip does not ship its own AI. It wraps the agent CLI you already have, starting with Kiro CLI, and gives it a new set of tools through the Model Context Protocol (MCP). During ghost tasks Klip connects only its own desktop tools, because tools from other MCP servers would bypass its safety checks. Letting vetted servers through is planned after launch.

You can keep up to five ghosts at once, each with its own name, color and conversation, so one can research while another fills in a form. Each shows at a glance whether it is thinking, working or waiting for you. Only one ghost uses the desktop at a time; the others keep chatting until it is free. Only the first ghost rests on the desktop by default, in a bottom corner, so it stays clear of text; the panel's eye icon brings out the others.

The more the ghost helps, the more of its personality comes out. Completing milestones unlocks costumes: a witch hat for its first cross-app task, a vampire cape the first time you deny one of its requests, Frankenstein bolts for a task that spans three apps.

"I wanted the assistant we were promised in 1997," said Donald Lee, creator of Klip. "Something friendly that lives on your desktop and actually does the boring part, while you stay in charge."

> "I process a dozen receipts a week. I used to retype every total into our expense tool by hand. Now I drop the PDFs in a folder and watch the ghost do it, and it stops and asks before it hits Submit."
> *Illustrative customer quote*

Klip is open source under the MIT license and available today for macOS 14 and later. To get started, install Kiro CLI, download Klip from GitHub, and grant the Accessibility and Screen Recording permissions it asks for on first launch.

---

## 3. Customer journey

```mermaid
flowchart LR
    A["Install Klip<br/>and Kiro CLI"] --> B["First launch:<br/>grant Accessibility and<br/>Screen Recording"]
    B --> C["Ghost appears<br/>at screen edge"]
    C --> D["Click ghost,<br/>describe a task"]
    D --> E["Ghost observes screen<br/>and plans"]
    E --> F{"Risky action?"}
    F -- "No" --> G["Ghost glides to target<br/>and clicks or types"]
    F -- "Needs approval" --> H["User approves<br/>or denies"]
    F -- "Blocked" --> I["Ghost explains<br/>why it stopped"]
    H --> G
    G --> J{"Task done?"}
    J -- "No" --> E
    J -- "Yes" --> K["Ghost celebrates,<br/>costume may unlock"]
    G -. "Esc or mouse move" .-> L["Ghost lets go<br/>immediately"]
```

---

## 4. External FAQ (customers)

**What can Klip do?**
It operates other Mac apps the way a person would: it looks at the screen, clicks, types, scrolls, presses shortcuts and opens apps. It works best on repetitive tasks that cross apps with no API between them, for example moving data from a PDF into a web form, renaming and filing downloads, or collecting information from several windows into a note.

**What do I need?**
A Mac running macOS 14 or later, Kiro CLI installed and signed in, and, once an agent needs the screen, two macOS permissions: Accessibility (to control the mouse and keyboard and read button names) and Screen Recording (to see the screen).

**Which AI does it use?**
Whichever model your agent CLI uses. Klip starts the CLI for you and adds its desktop tools. Codex CLI also works today. Claude Code support is planned after launch.

**Does my data leave my Mac?**
Klip stores conversations, action history and settings only on your Mac. To decide what to click, the agent sends screenshots and your instructions to the model provider behind your CLI. Klip shows this disclosure on first launch and in Settings. It never reads or types into password fields.

**How do I stop it?**
Press Esc or move your mouse. The ghost stops within one second and cancels the current task. You can also click Stop in the chat panel or quit from the menu bar.

**Will it send emails or buy things on its own?**
No. Actions that look like sending, submitting, paying, deleting or quitting apps require your approval. Some apps, such as Terminal, Keychain Access and System Settings, are blocked by default. You can change these lists in Settings.

**How do costumes work?**
Costumes unlock when the ghost reaches milestones, like finishing its first task across two apps. They are cosmetic, stored locally, and cost nothing.

**Does it work on Windows or Linux?**
Not at launch. The design keeps platform code in one place so ports are possible later.

**How much does it cost?**
Klip is free and open source. Your agent CLI's normal usage costs apply.

---

## 5. Internal FAQ (team and reviewers)

**Why Resurrection and not Frankenstein or Costume Contest?**
The story is strongest as a resurrection: the 1990s desktop assistant, finally able to do the work. Frankenstein rewards combining technologies that seem incompatible, and Electron with Python and MCP is a normal stack. The polished ghost UI still helps our Design score in any category.

**Claude computer use, ChatGPT agent and similar products already exist. What is new?**
Three things. First, the action is visible and ambient: a character physically moves to each target on your real desktop instead of working in a hidden virtual machine or a browser tab. Second, it reuses the agent CLI and MCP servers a developer already has instead of a new account. Third, a local policy engine and instant kill switch sit outside the model, which makes desktop control safer to try.

**Why wrap a CLI instead of calling a model API directly?**
The CLIs already handle authentication, model choice, tool calling, context management and MCP. Wrapping them means we build only the desktop layer, which is the original part. It also makes deep Kiro usage a natural part of the product. The cost is less control over prompts and a dependency on each CLI's headless interface (see the HLD, Alternatives Considered).

**Who is the target customer?**
Developers and technical knowledge workers on macOS who already use an agent CLI and lose time to repetitive work across apps that have no API. The hero task for the demo is the receipt-to-expense-form flow.

**What are the biggest risks?**

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| The model clicks in the wrong place | High | High | Prefer accessibility-tree targets over pixel guesses; correct Retina scaling; measure accuracy in week 1 on a fixed test page |
| Kiro CLI's headless mode or MCP config differs from our assumptions | Medium | High | Week 1 spike; adapter interface lets us switch to Claude Code if blocked |
| macOS permissions are attributed to the wrong process when Electron starts the CLI, which starts Python | Medium | Medium | Week 1 spike; fallback is to let Electron launch the Python server directly |
| Each step takes several seconds, so the demo feels slow | High | Medium | Choose a short hero task; show sped-up footage clearly labeled |
| Prompt injection from on-screen text | Medium | High | Policy engine outside the model, approval for risky actions, blocked apps |

**What are we explicitly not building for the hackathon?**
A mobile companion, Windows or Linux support, more than five ghosts or more than one controlling the desktop, a costume shop or currency, background operation while the Mac is locked, multi-monitor support beyond the primary display, and an agent marketplace.

**How will judges see that we used Kiro well?**
The repository's `.kiro` folder will contain steering docs, one spec per component, hooks that run tests on save, and property-based tests for the coordinate mapping, policy engine and state machines. The product itself is an MCP server that Kiro CLI uses, and we will use it from Kiro during development to test UI flows.

**Is the name a problem?**
Possibly. "Klip" could read as an official Kiro product. This is an open question to check against the Official Rules before the repository goes public. Renaming is a two-way door until the demo video is recorded.

**What if the live demo fails?**
The submission video is recorded, not live. We will record several runs of the hero task and keep a known-good build tagged in Git.

---

## 6. Success metrics

| Metric | Target at submission | How measured |
|---|---|---|
| Hero task completion from a clean start | 4 of 5 runs | Manual runs on the demo Mac |
| Click accuracy on the test page | 90% or more of clicks land on the intended element | Automated run against the Ghost Gym fixture |
| Kill switch latency | Under 1 second from Esc to input stopping | Logged timestamps |
| Risky actions executed without approval | 0 | Policy property tests plus audit log review |
| Overlay frame rate during agent activity | Smooth on the demo Mac, no visible stutter | Chrome DevTools performance trace |
| First-run setup time for a judge | Under 10 minutes with the README | Fresh macOS user account dry run |

---

## 7. Key dates

| Date (2026) | Milestone |
|---|---|
| October 30 | Submission period opens; spikes start |
| November 6 | Spikes done; go or no-go on Kiro CLI and click accuracy |
| November 11 | Devpost build session, 10:00 AM PT |
| November 20 | End-to-end hero task works with policy and kill switch |
| November 27 | Art, costumes and onboarding complete; feature freeze |
| December 1 | Deadline to request free Kiro credits (request in week 1 instead) |
| December 3 | Video, Kiro write-up, blog post and social post published |
| December 4, 2:00 PM PT | Submission deadline |
