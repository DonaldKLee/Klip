# Klip: product trailer script (target 2:50, hard cap 3:00)

Status: ready to record. Demos recorded in Hyperframes. Narration from HeyGen. Category: Resurrection.

Plain spoken English. No em-dashes, no jargon. Short lines a narrator can land.

## What changed in this version

Every top-three Kiroween 2025 video spent 30 to 70 seconds showing **how Kiro was used**. Judges score "Technological Implementation" and "Presentation" from the video, so this version adds that in two ways:

1. **Kiro tags on every demo.** A small text label in the bottom corner names the Kiro spec that built the feature on screen. The narration doesn't change; the text does the work.
2. **A 40-second "How Kiro built Klip" section** (section 6) with real screen captures of the `.kiro` folder, a hook firing, the read-only auditor finding a bug, and Kiro CLI running inside Klip.

To make room, the open is shorter and the team and costume beats are merged.

## Slogan options

Pick one. The first is my recommendation.

1. **Klip. Your proactive AI companion that actually does the work.**
2. Klip. The helper we were promised in the 90s, finally with hands.
3. Klip. It notices. It asks. It does.
4. Klip. Not another chatbot. A ghost that works your apps for you.

Title card tagline: *Back from the dead. This time it does the work.*

## How to read this

- **VO** is the exact narration for HeyGen. About 360 words, which lands near 2:55 at a calm pace with the pauses in the opening.
- **DEMO** beats are real screen captures recorded in Hyperframes with Claude driving Klip. Keep each one 8 to 14 seconds.
- **INTRO / B-ROLL** beats are the animated opening or the narrator on screen.
- **KIRO TAG** is a small text label in the bottom left corner for the whole beat. Plain words only: no file names, no code, no terms like "spec", "steering", "hook" or "MCP". A judge should get it in one glance. Same style every time: the Kiro ghost logo or a small spec icon, then one line. White text on a dark pill, about 3% of the screen height. It fades in one second after the beat starts and stays until the cut.
- **ON-SCREEN TEXT** is bigger text that fills part of the frame (section 6 only).
- The two strongest use cases, the math help and the job application, come early so they land before 1:30.
- Trademark: do not show the real Clippy art, the old Office look, or any company logos. Draw your own paperclip for the opening and use plain text names for the AI models. No copyrighted music.

---

## 1. Open: the helper that died (0:00 to 0:20)

**INTRO / B-ROLL:** A late 90s computer desktop. A hand drawn paperclip with googly eyes waves. Happy music. Little help bubbles pop up one by one, then faster, until they cover the whole screen. The music turns tense. Cut to silence. A checkbox clicks off. The paperclip fades out.

**VO:** "Back in 1997, a little paperclip showed up to help. It talked too much, never took no for an answer, and all it could do was point at a help page. So they shut it off."

---

## 2. The comeback (0:20 to 0:38)

**INTRO / B-ROLL:** Title card reads "2026". A foggy graveyard at night. A small headstone reads "1997 to 2001". A glow rises from the ground, and a friendly see-through ghost with a little clip floats up. The title drops in: KLIP. Cut to a clean Mac desktop with a ghost resting in the corner.

**VO:** "Today, AI can finally do real work, but it's trapped in a chat window. So we brought the helper back, and this time it has hands. Meet Klip. A friendly ghost that lives on your Mac and does the boring part while you watch."

**KIRO TAG:** `Built with Kiro: 34 feature plans, 528 steps finished`

---

## 3. It notices when you're stuck (0:38 to 1:02)

**DEMO (Hyperframes, Claude driving):** A math problem is open on screen. The person has stopped typing. The ghost peeks in from the side with one small bubble: "You seem stuck on this one. Want me to show you how?" They tap yes. The ghost floats to parts of the problem and leaves short notes next to each step. It points things out. It never fills in the answer.

**VO:** "Klip can tell when you're stuck, just from the fact that you stopped, never by reading your work. And it offers once. Say yes, and it won't do your homework for you. It shows you how, one step at a time."

**KIRO TAG:** `Kiro plan for this feature: "Never write the answer."`

---

## 4. It takes the boring stuff off your plate (1:02 to 1:26)

**DEMO:** A job application form in the browser. The ghost peeks in: "Filling out a job application? Want me to take over?" They tap yes. The ghost moves from field to field and fills them in, leaving blank anything it isn't sure about. A card slides up before the Submit button with a short countdown. They approve it.

**VO:** "Filling out a job application? Let Klip take over. It fills in what it knows, and leaves the rest blank instead of guessing. Right before it submits anything, it stops and asks you first. No answer means no."

**KIRO TAG:** `Kiro plan for this feature: always ask before Submit`

---

## 5. Any AI, even a private one, and you're in charge (1:26 to 1:46)

**DEMO:** The menu shows the AI set to Kiro CLI, then switched to a local model. A small line at the start of a task reads "Running on a model on this Mac." The ghost renames and files a few downloads. On a second clip, the person presses the Escape key and the ghost lets go right away.

**VO:** "Klip runs on Kiro CLI, or the AI you already have. No paid plan? Run it on a model on your own Mac, so nothing leaves your computer. The AI only suggests. Klip decides what's safe, and one tap of Escape stops it."

**KIRO TAG:** `Kiro kept 8 safety rules in front of every AI that wrote code`

---

## 6. How Kiro built Klip (1:46 to 2:26) **NEW**

This is the section judges look for. Every top-three Kiroween 2025 winner had one. Record it as real screen captures in Kiro, not slides. Keep the narration short and let the on-screen text carry the numbers.

**6a. Specs (1:46 to 1:56)**

**DEMO:** Kiro IDE. The file tree opens `.kiro/specs/` and scrolls past all 34 folders. Click `show-me-how`, flip through `requirements.md`, `design.md`, then `tasks.md` with its column of ticked boxes.

**ON-SCREEN TEXT:** `Every feature started as a written plan in Kiro. 34 plans. 528 steps checked off.`

**VO:** "We built Klip with Kiro. Every feature started as a written plan: what it must do, how it works, and a checklist of steps."

**6b. Steering and hooks (1:56 to 2:06)**

**DEMO:** Open `.kiro/steering/security.md` and highlight one rule. Then, in Kiro chat, ask the agent to make a small change to `app/src/shared/policy.ts`. Right before it writes, the security hook prints its reminder: "Safety-critical file: check this edit against .kiro/steering/security.md…". When the file saves, the test hook runs the tests and they go green.

**ON-SCREEN TEXT:** `Kiro reminded the AI of our safety rules, and re-tested the code every time we saved.`

**VO:** "Kiro kept our safety rules in front of the AI the whole time. It warned the AI before it touched the safety code, and re-tested everything each time we saved."

**6c. The reviewer with no pen (2:06 to 2:16)**

**DEMO:** Terminal. Run the read-only `policy-auditor` agent on Kiro CLI. Its report scrolls by and stops on the finding: a carriage return could press Return without asking. Quick cut to the failing test, then the fix, then green.

**ON-SCREEN TEXT:** `Our Kiro reviewer can read the code but not change it. It caught a real bug before launch.`

**VO:** "We made a reviewer in Kiro that can read our code but can't change it. It found a bug that could have sent a message without asking you."

**6d. Kiro inside Klip (2:16 to 2:26)**

**DEMO:** Split screen. Left: Kiro Crew with three agents working in parallel, each owning its own files. Right: Klip's settings with **Kiro CLI** selected, then a ghost starting a task. As it works, pop up one plain label per step: `Looks at the screen` → `Clicks the box` → `Types your name`.

**ON-SCREEN TEXT:** `Kiro built Klip. And Kiro is the AI that runs inside it.`

**VO:** "Kiro worked on several features at once. And Kiro is also the brain inside Klip. It decides what to do, and Klip checks every click before it happens."

---

## 7. A whole crew, with personality (2:26 to 2:40)

**DEMO:** A few ghosts sit along the edge of the screen in different colors. One leads and hands out jobs; two work at the same time. Quick cut: one unlocks a costume after a task, like a witch hat.

**VO:** "And you get a whole crew. One leads, the others dig in, and every job well done earns a new look."

**KIRO TAG:** `Built from Kiro plans, like every feature`

---

## 8. Close (2:40 to 2:52)

**INTRO / B-ROLL:** The ghost floats gently in the corner of a clean desktop. The slogan fades in.

**VO:** "The paperclip died because it never listened, and never did the work. Klip does both. Built with Kiro, back from the dead, and finally getting things done."

**END CARD:** "Klip · Built with Kiro · github.com/DonaldKLee/Klip" Hold for 2 seconds.

---

## Shot list for Hyperframes and Claude

Record each as its own clean take, then assemble.

1. Math help: the stuck moment, then "Want me to show you how?", then the ghost points things out with short notes. It never fills in the answer. This is your signature beat. Get it crisp.
2. Job application: "Want me to take over?", the fields fill in, the approval card before Submit, then Approve.
3. Local model: the menu on Kiro CLI, switched to the on device model, the "Running on a model on this Mac" line, and a short real task.
4. Escape: partway through a task, press Escape, the ghost lets go.
5. Team: three to five ghosts, one leading, two working at the same time, then a costume unlocking.

## Shot list for the Kiro section (record yourself, about 10 seconds each)

Use a clean Kiro window with a large font so the text reads on a phone. Hide anything personal.

1. **Specs:** Kiro IDE, expand `.kiro/specs/`, scroll the folder list, open `show-me-how` and flip requirements → design → tasks.
2. **Steering:** open `.kiro/steering/security.md`, highlight one rule.
3. **Hooks:** ask a Kiro agent to edit `app/src/shared/policy.ts`. The `security-review-on-policy-edit` hook runs *before the agent writes* (it is a PreToolUse hook, so it does not fire when you edit the file yourself). Saving then triggers `test-app-on-save`. Undo the edit afterward.
4. **Auditor:** run `policy-auditor` headless on Kiro CLI. If a live run won't reproduce the old bug, show the saved report from that run and say so in a caption ("report from Nov run").
5. **Crew:** a Kiro Crew screen with parallel agents. A past session is fine.
6. **Kiro inside Klip:** Klip Settings with Kiro CLI selected, then a task starting. Klip has no step log on screen, so add the plain step labels as an edit overlay.

## A couple of extras to consider

- A five second shot of the task summary after a job finishes, showing each step and what you approved. Good proof that Klip is safe. Cut it if you run long.
- A five second voice shot: say "Hey Klip", your words appear, and the reply is read out loud. The first thing to drop for time.
- If you have to cut for time, cut extras first, then section 7. **Never cut section 6.**

## Honesty notes (the rules require it)

- Only show what actually works on camera in your build. If the proactive offer or the math notes aren't reliable with a live agent, set up the exact moment and don't call it live learning.
- The math "notes" feature is Guide mode in the code (decision D45, the point_at tool): the ghost floats to a spot and shows a caption without touching the mouse or keyboard, and it can only look, never act. Confirm it runs with a live agent before you rely on it.
- Use the AI names your build really supports: Kiro CLI, Claude Code and Codex. In the video, show Kiro CLI on screen.
- A long, hard task on a small local model is less reliable. Demo a short task on the local model, not your hardest one.
- Keep the Kiro numbers in sync with the write-up: 34 specs, 528 tasks done, 4 steering docs, 3 hooks, 3 custom agents. Recount right before you export if you add specs.

## Rules check

- Under 3 minutes: this cut lands at 2:52. Check the final export is under 3:00.
- Public on YouTube, link on Devpost.
- No third-party logos, trademarks or copyrighted music. Draw your own paperclip; use licensed or royalty-free music.
- Shows the app working on the device it was built for (a Mac).
