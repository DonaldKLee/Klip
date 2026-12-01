# Clippy, reborn: helpful, never annoying

| Field | Value |
|---|---|
| Status | Mostly built (preference memory, the ladder, the pause gate, the bubble exits). Items still marked **Planned** are not. Checked against the code on November 9, 2026 |
| Owner | Donald Lee |
| Last updated | November 2, 2026 |
| Category | Resurrection (see [01-project-overview](01-project-overview.md)) |
| Related | [Proactive mode HLD](09-proactive-mode-hld.md) and [LLD](10-proactive-mode-lld.md), [HLD](02-high-level-design.md) |

## 1. The pitch

In 1997 a paperclip popped up and asked, "It looks like you're writing a letter. Would you like help?" Everyone remembers it, and almost everyone remembers turning it off. The idea was right: a character on your desktop that notices what you're doing and offers to help. The execution failed.

Klip brings that idea back, done right. Its agents notice what you're doing, offer one specific thing at the right moment, and then actually do it: they move the mouse and type while you watch. They remember how you respond, step back when you say no, and turn off in one click.

One line for judges: **Klip is Clippy with hands, manners and a memory.**

## 2. What Clippy got wrong, and what Klip does instead

The five failures are from the research the user collected (sources in section 13). "Built" means it ships today; "Planned" means this document proposes it.

| Clippy's failure | What Klip does | Status |
|---|---|---|
| **Intrusive pop-ups.** It took focus from the window you were typing in and interrupted mid-task with animations and dialogs. | The bubble lives in an overlay that can never take focus, so your typing is never stolen. It shows at most a few times a day, never in full screen, a meeting, or while an agent uses your Mac, and it leaves by itself after 20 seconds. | Built |
| | It waits for a natural pause: at least 4 seconds since a key press and 2 since any input (`pauseGate` in `shared/nudge.ts`), and drops after 2 minutes. | Built |
| **Shallow triggers.** Keyword cues like typing "Dear…" decided when to help, with no real understanding. | Local facts decide *when* (which app is in front, how long, idle time, meetings), and the agent decides *what* only when you tap "Look": it reads your actual screen and answers about it. A tap can also hand the work to the agent. | Built (Look, Ask, routines) |
| | New "It looks like you're…" moments that offer real work, not a tutorial (section 4). | Planned |
| **No memory, no adaptation.** It treated every interaction the same, never learned from rejections, and never stepped back. | Each "Less often" moves a tip one step down a ladder of rest: 1 day, 3 days, 7 days, 30 days, then retired (`LADDER_DAYS` in `prefs-memory.ts`). Today's count survives restarts. | Built |
| | Preference memory: each kind of help backs off further every time you decline it, can be retired for good, and stops once you clearly don't need it. You can see and edit all of it (section 5). | Planned |
| **Mandatory and unstoppable.** Installed on by default everywhere and hard to switch off for good. | Off until you read a short pact and turn it on. Off again from Settings, the menu bar, or closing the agent that nudges. Each routine has its own switch. | Built |
| | "Never show this", "Quiet for an hour", and a global pause shortcut, right where the tip appears (section 6). | Planned |
| **Unsettling design.** Focus groups found the character's look leering and awkward. | Klip is a small, friendly blob spirit with a paperclip tail, and you pick its name, color and outfit. It's gender-neutral and simple, sit at the screen edge, and never stare at or follow your cursor. | Built |

## 3. Rules for being helpful, not annoying

These extend the proactive tenets ([09, section 3](09-proactive-mode-hld.md#3-tenets)). Each one is testable.

1. **Earn the interruption.** A tip must offer one specific thing Klip can do right now, in one tap. "Did you know…" tips and tutorials are not allowed.
2. **Never take focus.** The bubble can't take keyboard focus and never covers the spot the user is working in.
3. **Wait for a pause.** No tip while the user is typing or scrolling.
4. **Ask once, then listen.** A "no" makes the same tip rarer; "never" ends it. Nothing ever resets this silently.
5. **Remember reactions, not activity.** What the user was doing is forgotten on lid close (P10). Only how they responded to each kind of tip is kept, and they can see and delete it.
6. **Off means off.** Every exit works in one step and stays that way across restarts and updates.
7. **The character is a companion, not a mascot that demands attention.** No looping animations to grab the eye, no sounds, and Reduce Motion is honored.

## 4. "It looks like you're…" moments

Each moment is a built-in routine ([10, section 14](10-proactive-mode-lld.md#14-built-in-recipes-sharedbuiltin-recipests)). The trigger uses only local facts. The offer is one action. "Look" and "Ask" run as incognito tasks, so nothing is saved and only a tap spends tokens.

| Moment | Local signal | The tip says | A tap does | Status |
|---|---|---|---|---|
| An agent you started is done | Agent "stop" signal, shown at the next pause, every time | "Claude Code finished. Want ideas for what's next?" | Look: suggests three next steps from the screen | Built |
| Long focus streak | 50 minutes focused | "50 minutes straight. Stretch?" | Nothing to do: a nudge only | Built |
| Doomscrolling | 10 minutes on a distracting site, no agent working | "You've been on there a while." | Nothing to do: a nudge only | Built |
| Meeting soon | Calendar event in 3 minutes (if the calendar is on) | "Your next meeting starts in 3 minutes." | Join: opens the video link | Built |
| Stuck | Idle 3 minutes after focused work | "Stuck? Want a fresh pair of eyes?" | Look: what might be wrong | Built, off by default |
| **Writing an email** | Mail's "New Message" window in front for 2 minutes, then a pause | "It looks like you're writing an email. Want me to read it over before you send?" | Look: checks tone, typos and missing attachments in the draft on screen | Planned |
| **An error on screen** | A browser or app window title with "Error", "Exception", "404" or "can't be reached" | "Hit an error? Want me to look?" | Look: explains it and suggests a fix | Planned |
| **A long form** | A browser title with "Application", "Checkout", "Sign up" or "Form", in front for 3 minutes | "Long form? I can fill in what I know." | Ask: fills the form from the user's details, asking before Submit as always | Planned |
| **Receipt and expense form together** | A PDF in Preview and an expense site open in the same 10 minutes | "Want me to copy the totals from that receipt into the form?" | Ask: the hero task, end to end | Planned |

What the planned moments need:
- **Preview** joins the watched apps, so its window title (the PDF's name) can be read. The pact must name it. Like all titles, it's matched in memory and never stored.
- A new condition, `appSeenWithin` (an app was in front in the last N minutes), for the receipt moment. It needs the in-memory history, which already exists and is wiped with the rest.
- Gmail's compose box doesn't change the tab title, so "Writing an email" covers Mail only. This limit should be stated, not papered over.

## 5. Memory that makes it better, not creepier

### 5.1 Two kinds of memory

| | Context: what you were doing | Preferences: how you respond to help |
|---|---|---|
| Examples | Which app, window titles, how long, meetings | "Declined the email check 3 times", "usually says no to it in the morning", "never show doomscroll" |
| Where | Memory only | The local store |
| When it goes | Lid close, sleep, lock, quit, off, Wipe now (P10) | When the user clears it, or with Reset in Settings |
| Why | Nobody who gets the laptop later learns about your day | So Klip doesn't nag again after every lid close |

This extends decision P12 (snoozes and today's count already survive a wipe) to a fuller record of reactions, including part-of-day counts (12.1). It never includes titles, content, what was on screen, or clock times.

### 5.2 What preference memory records (Planned)

For each kind of tip (one routine id), and nothing else:
- How many times it was shown, tapped, dismissed and ignored (left to time out).
- Its current back-off level, and when it may show again.
- Whether the user chose "Never".
- Part of day: a tap count and a dismiss count for each of morning (05:00 to 12:00), afternoon (12:00 to 17:00) and evening (17:00 to 05:00). Only those six numbers per tip: no clock times, dates or days of the week. Decided in 12.1.

### 5.3 How it adapts (Planned)

- **Back off on "no".** Each dismissal moves the tip one step down this ladder: normal → 1 day → 3 days → 1 week → 1 month → retired. A tap moves it one step back up. This replaced the first version's single rule (two dismissals = 7 days), and is built in `shared/prefs-memory.ts`.
- **Ignore counts as a soft no.** Three time-outs in a row count as one dismissal.
- **Learn the time of day.** Once a tip has been shown at least 3 times in a part of day, and dismissed or ignored at least twice as often as tapped there, it isn't shown in that part of day. For example, a tip dismissed every morning but tapped in the afternoon then shows only in the afternoon. A tap in a blocked part of day can't happen, so the block lifts after 2 weeks to try again, and shows in "What I've learned".
- **Step back as you learn.** A tip that teaches something retires once the user has clearly done it themselves. For example, after 5 uses of the quick bar shortcut, Klip stops pointing it out.
- **Budget follows behaviour.** If the user dismisses more than half of all tips in a week, the daily cap drops by one, down to 1. Settings shows this: "Fewer nudges this week because you dismissed most of them."

### 5.4 Seeing and editing it (Planned)

Settings → Proactive → **What I've learned** lists each tip with a plain line ("You usually say no to this in the morning", "Retired: you said never"), a **Forget** button per tip, and **Forget everything**. Nothing about memory is hidden.

## 6. One-step exits (Planned additions)

Built today: the pact (opt-in), the Settings switch, the menu bar item, closing the agent that nudges, per-routine switches, Wipe now.

Planned:
- **In the bubble:** the × gets a small menu: "Not now", "Less often", "Never show this". "Never" retires that tip at once, and Settings shows it so it can be undone.
- **Quiet for an hour:** in the menu bar and quick bar. It shows a small moon on the agent so the state is visible.
- **Global pause shortcut:** ⌃⌥P toggles proactive mode, with a one-line toast: "Proactive paused. ⌃⌥P to resume."
- **Updates never re-enable anything.** A settings migration test guarantees that an off switch stays off.

## 7. Interruption rules (no focus stealing)

Built: non-activating overlay (D6); one bubble at a time; 20-second life; daily cap; quiet hours; never in full screen, meetings, while an agent works, or while the nudging agent is hidden.

Planned:
- **Natural-pause gate:** show only when the key-idle time is 4 to 300 seconds, so never mid-typing and never to an empty room. Scrolling resets the gate.
- **Out of the way:** the bubble goes on the side of the agent away from the cursor and the focused window's text field when known.
- **One quiet entrance:** a single soft rise. No bounce, shake, sound, or looping motion to pull the eye.
- **Grace after a no:** after any dismissal, no tip of any kind for 30 minutes.

## 8. The character

Already right: an original, friendly character with user-chosen names, colors and outfits; gender-neutral designs; idle moods that show limits honestly; Reduce Motion honored.

Planned:
- A "resting" pose while a tip waits, so the bubble, not the character, carries the message.
- Eye-tracking of the cursor: this section proposed never doing it, but the shipped character does (`app/src/renderer/ghost/gaze.ts`, and `PRODUCT.md` lists it as part of the brand). Unresolved: either keep it and drop this rule, or turn it off while a tip waits.
- Optional "classic" bubble: a cream speech balloon with a soft border, as a playful nod to the 90s. Off by default.

**Trademark:** Clippy and the paperclip character belong to Microsoft. The product UI never uses the name, the paperclip, or its look. The Devpost write-up and demo may mention Clippy as history ("the assistant we were promised in the 90s"), which is ordinary descriptive use. No paperclip costume ships.

## 9. Why the model doesn't watch your screen all day

A smarter-looking design would send screenshots to a model every few minutes and let it decide when to help. Klip doesn't, for the reasons in decision P1: it costs tokens nobody asked for, it would send your day to a provider, and a model that's sometimes wrong about *when* to interrupt is exactly Clippy's failure. Local facts decide when; the model gets involved only after a tap, when the user has said "yes, look". That trade is the core of "helpful, not annoying" and should be said plainly in the pitch.

Considered for later: a small on-device classifier for "writing a long message" or "stuck on an error". This only goes ahead if it can run without new permissions and without saving anything.

## 10. How we'll know it works

| Measure | Target | How |
|---|---|---|
| Tap rate (tips tapped ÷ shown) | 30% or more | Preference memory counts; shown in Settings, never sent anywhere |
| Never rate per tip | Under 10% after a week | Same |
| Tips per active hour | 1 or fewer on average | Ledger, in memory |
| People who turn proactive off in week one | Under 25% in testing | Manual testing with 5 to 10 people |
| A tip during typing | Never | Unit test on the pause gate, and the sentinel-style scenario test |

## 11. Build plan

| Phase | Ships | Files (new or changed) | Done when |
|---|---|---|---|
| 1. Preference memory | Back-off ladder, ignore-as-soft-no, global grace period, budget that follows behaviour, part-of-day learning, the pact line from 12.1 | `shared/prefs-memory.ts` (pure, property-tested), `shared/nudge.ts`, `main/proactive/service.ts`, store key `proactivePrefs`, `panel/Proactive.tsx` (pact) | Property tests: a "no" never makes a tip more frequent; a "never" is never shown again; nothing resets on lid close; the stored record holds only counts and part-of-day buckets, never a clock time (sentinel-style check of the store bytes) |
| 2. Bubble exits | "Not now / Less often / Never show this", Quiet for an hour, ⌃⌥P | `overlay/Bubble.tsx`, `main/tray.ts`, `main/controller.ts`, `quickbar/QuickBar.tsx` | Each exit works in one step and survives a restart |
| 3. Pause gate and placement | Natural-pause gate, bubble away from the cursor, single entrance | `shared/nudge.ts` (`allowNudge` gets `keyIdleS`), `overlay/Overlay.tsx`, `overlay/overlay.css` | Test: no tip while key-idle is under 4 s |
| 4. New moments | Writing an email, error on screen, long form, receipt and expense | `shared/builtin-recipes.ts`, `shared/recipes.ts` (`appSeenWithin`), `shared/activity.ts` (Preview in watched apps), pact copy in `panel/Proactive.tsx` | Each moment has a scenario test with fake sensors |
| 5. What I've learned | Settings page with Forget | `panel/Proactive.tsx` or a new `panel/Learned.tsx` | The user can find, read and clear every stored reaction |
| 6. Demo and pitch | Demo script (section 11.1), Devpost and README copy | `devpost.md`, `README.md` | A 3-minute run shows each row of section 2 |

### 11.1 Demo script (3 minutes)

1. **"Remember this?"** Show the 1997 assistant line, then Klip's agent sitting quietly at the screen edge.
2. **Opt-in.** Turn on proactive mode: the pact says what it notices and what it never looks at.
3. **The right moment.** Open Mail and write an email, then pause. The agent offers to read it over. Tap Look: it reads the draft on screen and points out a missing attachment.
4. **It does the work.** Open a receipt PDF and the expense site. The agent offers to copy the totals; tap, and it fills the form while you watch, then asks before Submit.
5. **It listens.** Dismiss a tip twice; show it backing off in "What I've learned". Choose "Never show this" on another.
6. **It goes away.** Press ⌃⌥P: paused. Close the lid and reopen: it knows nothing about your day, but still remembers you said "never".

## 12. Open questions

1. **Part of day in preferences.** **Decided (November 2, 2026): yes.** Each tip keeps tap and dismiss counts for morning, afternoon and evening, and nothing finer. This changes P12, which kept no times of day: record it as a new HLD decision when phase 1 ships. The pact's "I forget" list gains one line: "I keep how you respond to each kind of tip, including whether it's morning, afternoon or evening, so I can ask at better times. See and clear it in What I've learned."

2. **Retiring vs. back-off.** Should "Less often" ever retire a tip on its own? Proposal: no; only "Never" retires.
3. **The classic bubble.** Is the cream 90s balloon a fun nod or too close to the original? Proposal: keep it generic (no paperclip, no Clippy colors), and test it with a few people.
4. **Error-page titles.** Some apps put user data in titles ("Error opening Katie's tax return.pdf"). Titles are already never stored or shown; the bubble text stays fixed (P9). Confirm that's enough.

## 13. Sources

The failure list in section 2 comes from research the user collected:
- [YouTube: the history of Clippy](https://www.youtube.com/watch?v=SwugbZO7cSU&t=29) and [a second video](https://www.youtube.com/watch?v=KuSrK-OUlRE&t=58)
- [Autoplay: the rise, fall and rebirth of Microsoft's assistant](https://blog.autoplay.ai/p/the-rise-fall-and-rebirth-of-microsoft)
- [Before ChatGPT, there was Clippy](https://jasonaverbook.substack.com/p/before-chatgpt-there-was-clippy-the)
- [Pixartprinting: Clippy](https://www.pixartprinting.co.uk/blog/clippy-microsoft/)
- [UneeQ: what went wrong with Clippy](https://medium.com/@uneeq/what-went-wrong-with-clippy-the-virtual-assistant-pioneer-people-loved-to-hate-5a8cac684778)
