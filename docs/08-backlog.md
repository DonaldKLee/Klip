# Klip Backlog

| Field | Value |
|---|---|
| Status | Open. Items move out of here when built, with a decision in the [HLD](02-high-level-design.md) |
| Owner | Donald Lee |
| Last updated | November 9, 2026 |
| Related | [Everyday user plan](07-everyday-user-plan.md), [Production readiness](06-production-readiness.md) |

What's left from the [everyday user plan](07-everyday-user-plan.md) after Phase 0 and the template gallery (built; see its section 0). Most items need a new dependency, a service, an account, or a decision that isn't made yet. Several are out of scope for the hackathon build in `.kiro/steering/product.md` (phone, paid plans).

## 1. Revenue and what blocks selling

Recorded as written by the owner:

> **Revenue:** Main source: a subscription for a built-in AI, so nobody needs to install their own. Other sources: the phone app as part of the paid plan, paid helper templates, and a team plan.
>
> **Pricing:** tiers are sketched, but the actual prices are left to be measured: cost per task, success rate, and whether people actually click to buy.
>
> **Costumes stay free:** selling cosmetics next to a tool that handles your email undercuts trust.
>
> **Before you can sell anything:**
>
> - **Name:** the "Klip" name has to change.
> - **Mascots:** done. Every helper is Klip, an original character (HLD D35).
> - **Cold email:** sending at volume runs into anti-spam laws.
> - **Job sites:** some ban automated applications, so Submit stays with the user by default.

What exists today that this builds on:

- Costumes are already free: they unlock by milestones (D29), with no currency.
- Submit and Send already wait for approval for every template (D27, D28). The Outreach template's role says one email per person, never in bulk. That is prompt text, so a per-task send limit in the policy engine is still needed before Outreach is sold (item 2.9).

## 2. Product items

| # | Item | Needs | Plan section | Notes |
|---|---|---|---|---|
| 2.1 | **Installer.** Signed, notarized `Klip.app` with ghost-hands and its Python bundled | Apple Developer ID, a packager (electron-builder or Forge: new dependency, ask first) | 3 (#1), doc 06 P0 | Phase 1. Fresh Mac to first task in under 10 minutes with a BYO CLI |
| 2.2 | **Built-in Brain and accounts.** Sign in with Apple, Google or email; a hosted model so no CLI is needed | A hosted service and a provider decision (07 open question 1) | 6.2, 9 | Phase 2. The first-run flow in 6.2 depends on it. BYO CLI stays under Advanced |
| 2.3 | **First run in 60 seconds.** Wave, one sign-in button, both permissions in one flow, template gallery, a starter task | 2.2 for the sign-in step | 6.2 | The permission and gallery steps can be built now on the BYO path |
| 2.4 | **Task card.** Pinned on top while a task runs: steps from the agent's plan plus bridge events, "asks you" steps, a one-line result, "Do this every week?" | A plan format from the agent (a ghost-hands tool or structured output) | 6.4 | Tenet 1: steps come from real events, never decoration |
| 2.5 | **Approval previews.** The email for Send, the filled fields for Submit, amount and merchant for Pay; Approve, Edit first, Decline; "Remind me" extends once by 5 minutes | ghost-hands reading the form or draft (AX tree), without secure fields (security rule 4) | 6.3 | "Remind me" changes the 60-second rule (security rule 5): needs an HLD decision first |
| 2.6 | **Memory.** Read-only folders and files per helper; facts the helper learned, each editable and deletable with "Learned from"; "Forget everything from this chat" | A per-helper fact store (the SQLite store can hold it) | 6.5 | Templates already say what they work best knowing; Memory replaces "say so in your first message" |
| 2.7 | **Repeat and triggers.** Schedules ("Mondays 9:00"), triggers (new email, file added, calendar event), run at wake if asleep, never while locked | A scheduler in main; trigger sources (Mail access or the browser: 07 open question 2) | 6.6 | Unattended tasks that hit an "asks you" step need 2.8 or they time out to Decline. Partly designed as proactive mode recipes in [09](09-proactive-mode-hld.md) and [10](10-proactive-mode-lld.md): token-costing steps only run on a tap, so no unattended agent turns |
| 2.8 | **Phone companion.** Status of each helper, approve or decline, start a task that runs on the Mac. Whichever device answers first wins | A pairing and relay service, an iOS app | 8 | Out of scope for the hackathon. Part of the paid plan (section 1) |
| 2.9 | **Per-task send limit.** A cap on Send-like approvals per task in the policy engine, for Outreach and Inbox | A policy change: HLD decision and property test | 7, 10.4 | Needed before Outreach is sold (anti-spam, section 1) |
| 2.10 | **Original mascots.** Built: Klip, one original character for every agent CLI, replaces the Claude-like crab and Codex-like plush (HLD D35) | An artist; 07 open question 4 | 5.5, 10.4 | The anchor sheet (`mascot-geometry.py`, `Costume.tsx`) is ready for new art: re-run the script and re-check the contact sheet |
| 2.11 | **New name.** Renamed from KiroGo to Klip in the app, docs and site. Left: a trademark search, and moving the old internal names if ever needed | A trademark search | 10.4 | The app id (`dev.kirogo.app`), data folder (`~/Library/Application Support/KiroGo`) and `kirogo` code names stay, so existing data and macOS permissions carry over |
| 2.12 | **Template costume suggestions.** A template suggests a look and an unlocked costume | Nothing new | 5.4 | Left out of the template gallery for now |
| 2.13 | **Paid helper templates and a team plan** | 2.2, payments | 10 | Prices measured first (section 1) |
| 2.14 | **Payments** | A payment provider, accounts (2.2) | 10.2 | After measuring cost per task and success rate |
| 2.15 | **Clippy, reborn.** (Mostly built: see [11](11-clippy-reborn.md) and [12](12-proactive-settings-and-motion.md). Open: the new "It looks like you're…" moments.) Preference memory that backs off on "no" and retires on "never", one-step exits in the bubble, a natural-pause gate, and new "It looks like you're…" moments (email draft, error on screen, long form, receipt and expense) | Nothing new; Preview joins the watched apps (pact update) | [11](11-clippy-reborn.md) | Planned in [11](11-clippy-reborn.md), section 11. Strengthens the Resurrection entry. Part-of-day counts decided yes (11, 12.1): needs a new HLD decision updating P12 when it ships |
| 2.16 | **Remote control in the background.** Let an agent work while the user keeps using the Mac, instead of taking the mouse and keyboard. Phases: (1) web tasks in a separate browser the agent drives through DevTools, which never touches the user's input; (2) native apps through Accessibility actions, then events sent to one app (`CGEventPostToPid`), bringing the app forward only as a last resort; (3) maybe a virtual display. Today ghost-hands sends system-wide events and raises the app (`macos/quartz.py`) | Phase 1: a decision on whether the agent may use the user's logged-in Chrome or only its own profile. Phase 2: trying it per app on a real Mac (Chromium drops some per-app clicks; the cursor-free click path may use a private macOS function). Needs a new HLD decision | 5.5 | Parked 2026-11-12. Changes to plan for: moving the mouse can't stop a background task (Esc, Stop and Pause stay), the ghost has nothing on screen to point at (show a "working in the background" status), and every action still needs the policy's `allow` (security rule 1). Phase 1 first: it covers the job-application case and uses no private APIs |

## 3. "Use my own setup" (saved TODO)

Recorded from the owner's spec, deferred. Before starting, post a short plan with the verified CLI flags, ask before adding any dependency, and don't commit.

- A toggle per helper, **off by default**: the helper runs with the user's own agent CLI setup (their MCP servers and tools) instead of only ghost-hands.
- Every tool call from the user's own setup still goes to Klip's approvals:
  - **Claude Code:** `--permission-prompt-tool`, routed through ghost-hands to the approval card.
  - **Kiro CLI:** ACP `onPermission` requests routed to the approval card when the toggle is on.
  - **Codex:** verify that its tool calls can be gated the same way; if not, the toggle stays disabled for Codex.
- Code: `SessionRecord.ownSetup`, a `setGhostOwnSetup` IPC call, `TurnContext.ownSetup`, and a pure flag builder with tests.
- Docs: update `docs/05-ghost-identity-and-roster.md` and the HLD (it changes D-level behavior: today other MCP servers are always off during helper tasks).
- Fail closed (tenet 4): if the permission route isn't available for a CLI, the toggle is off and can't be turned on.

## 4. Smaller follow-ups

- The panel's narrow layout still uses header icons; check it with a capture at 600 px.
- Policy reasons in old Tasks entries keep their old wording ("The ghost can't operate Klip itself."); new entries use the new wording.
- `.kiro/steering/product.md` lists internal terms (agent CLI, backend, possession). The UI now uses plain words (D26); decide whether the steering file should list both.
