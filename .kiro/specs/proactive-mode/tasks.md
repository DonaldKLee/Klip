# Implementation Plan

Work top to bottom. Each phase ships on its own, and Phase 1 alone makes proactive mode less annoying. Run `npm run -s typecheck` and `npm test` in `app/`, and `uv run --quiet pytest -q` in `ghost-hands/`, at every checkpoint.

## Phase 0: Spikes

- [ ] 0.1 SP-1: read the focused element's role in Chrome, Safari and an Electron app without leaving AX flags on
  - Record what each reports, and the CPU cost of a 2-second read
  - Decide role-based or title-based form detection, and note it in `design.md`
  - _Requirements: 9.3, 9.8_
- [ ] 0.2 SP-2: compare structured reads with screenshots on 20 real pages
  - Record tokens, time and whether the agent got the answer right
  - Stop Phase 3 if reads aren't clearly cheaper or are often wrong
  - _Requirements: 11.1, 11.3_
- [ ] 0.3 SP-3: look for a reliable way to tell that the screen is being shared
  - If there's none, say so in the pact and rely on mic, camera and full screen
  - _Requirements: 4.1_

## Phase 1: Quiet by default

- [x] 1. Add signal classes and attention levels
  - [x] 1.1 Add `SignalClass` and `Attention` to `Recipe` in `app/src/shared/recipes.ts`, with schema parsing
    - _Requirements: 1.1, 2.1_
  - [x] 1.2 Classify every routine in `app/src/shared/builtin-recipes.ts`, and ship Focus streak and Doomscroll off
    - _Requirements: 2.2, 2.3_
  - [x] 1.3 Migrate saved settings so that existing choices stay and nothing turns on
    - _Requirements: 2.4, 2.5_
  - [x] 1.4 Default the proactive helper to the first agent
    - _Requirements: 2.6_
  - [x] 1.5 Show ambient cues without a bubble or budget spend
    - _Requirements: 1.2, 1.3, 1.4, 1.5, 5.9_
- [x] 2. Build the pause gate and bad-time rules
  - [x] 2.1 Reorder `allowNudge`, and narrow the full-screen exception to opt-in routines about distracting sites
    - _Requirements: 4.1, 4.2, 4.3_
  - [x] 2.2 Add `pauseGate` and one held nudge in `ProactiveService`
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5_
  - [x] 2.3 Add the 5-minute grace after wake and unlock
    - _Requirements: 4.4_
  - [x] 2.4 Write properties 1, 2 and 5
    - _Requirements: 1.2, 3.1, 4.1, 4.2, 5.9_
- [x] 3. Build preference memory and exits
  - [x] 3.1 Add `app/src/shared/prefs-memory.ts` with the ladder, soft nos and part-of-day counts, migrate `snoozedUntil`, and raise `PACT_VERSION` to 3 with wording that admits reactions are stored
    - _Requirements: 5.1, 5.2, 5.3, 5.7, 5.8, 14.1, 14.3_
  - [x] 3.2 Add the 30-minute grace, the day-long cool-down and the lowered cap
    - _Requirements: 5.4, 5.5, 5.6_
  - [x] 3.3 Add "Not now", "Less often", "Never show this" and "Why this?" to `app/src/renderer/overlay/Bubble.tsx`
    - _Requirements: 6.1, 6.2, 6.3_
  - [x] 3.4 Add Quiet for an hour and the global pause shortcut
    - _Requirements: 6.4, 6.5_
  - [x] 3.5 Add the panel line for each nudge, after checking whether anything renders one today
    - _Requirements: 6.7_
  - [x] 3.6 Add "What I've learned" and tap rates to `app/src/renderer/panel/Proactive.tsx`
    - _Requirements: 6.6, 15.1, 15.2_
  - [x] 3.7 Write properties 4, 6 and 13
    - _Requirements: 2.4, 2.5, 5.1, 5.2, 5.8, 14.3_
- [x] 4. Rewrite nudge text
  - [x] 4.1 Rewrite every built-in routine to the wording rules, and remove "Even I'm bored"
    - _Requirements: 13.1, 13.2, 13.3, 13.5_
  - [x] 4.2 Write property 12
    - _Requirements: 13.1, 13.4_
- [ ] 5. Checkpoint: use Phase 1 for three days, and confirm nothing appears mid-typing

## Phase 2: Watching agents

- [ ] 6. Add agent watching
  - [x] 6.1 Add "Agent needs you", with `waitingSince` in memory and a bubble after 2 minutes
    - _Requirements: 7.1, 7.2_
  - [ ] 6.2 Make "Agent finished" ambient first, with a bubble on return
    - _Requirements: 7.3_
  - [x] 6.3 Combine several waiting agents into one nudge
    - _Requirements: 7.4_
  - [ ] 6.4 Add the limit projection to `app/src/shared/usage.ts`, and its routine
    - _Requirements: 7.5_
  - [x] 6.5 State what each CLI reports where agents are connected
    - _Requirements: 7.6_
  - [x] 6.6 Add a test that signals carry no prompts, replies or tool input
    - _Requirements: 7.7_

## Phase 3: Structured read

- [ ] 7. Read the window
  - [ ] 7.1 Add `read_text` to the desktop interface, `ghost-hands/src/ghost_hands/macos/quartz.py` and the test fake
    - _Requirements: 11.5, 11.6, 11.7, 12.5_
  - [ ] 7.2 Add `include_text` to `observe_screen`, with the `coverage` report and the untrusted block
    - _Requirements: 11.1, 11.3, 11.4, 12.1_
  - [ ] 7.3 Add `text` to the `observe` action in `app/src/shared/protocol.ts`, and log it
    - _Requirements: 11.8, 11.9_
  - [ ] 7.4 Change `ghostBrief` and the Glance prompt to read first
    - _Requirements: 11.2_
  - [ ] 7.5 Judge `offRecord` tasks at no less than `ask_risky` in `app/src/main/controller.ts`
    - _Requirements: 12.2, 12.3_
  - [ ] 7.6 Confirm that routines still can't be created from read text
    - _Requirements: 12.4_
  - [ ] 7.7 Write properties 7, 8, 9, 10 and 11
    - _Requirements: 11.6, 11.8, 11.10, 12.2, 12.5, 14.4_
- [ ] 8. Checkpoint: run reads by hand in Chrome, Safari, Mail, Notes, Preview and a canvas app

## Phase 4: Stuck, forms and study mode

- [x] 9. Add study mode
  - [x] 9.1 Add the switch, end time and terms list, checked first in `allowNudge` (in the Tips panel; the menu bar and quick bar entries are not added yet)
    - _Requirements: 4.5, 4.6, 4.7_
  - [x] 9.2 Write property 3
    - _Requirements: 4.5_
- [ ] 10. Rebuild Stuck
  - [ ] 10.1 Trigger on input without typing, and treat no input as away
    - _Requirements: 8.1, 8.2_
  - [ ] 10.2 Add "Give me a hint", which asks for a hint and not the answer
    - _Requirements: 8.3_
  - [ ] 10.3 Keep it off by default
    - _Requirements: 8.4_
- [ ] 11. Add form help, using the SP-1 result
  - [ ] 11.1 Add `focusRole` and `focusId` to the sensor sample, with no field values
    - _Requirements: 9.3_
  - [ ] 11.2 Add `FieldTrail`, the trigger, and the copy loop boost
    - _Requirements: 9.1, 9.2_
  - [ ] 11.3 Suppress on secure fields, blocked apps and sensitive terms
    - _Requirements: 9.4, 9.5_
  - [ ] 11.4 Add the fallback title match
    - _Requirements: 9.8_
  - [ ] 11.5 Write the form task: state each value and its source, then stop before Submit
    - _Requirements: 9.6, 9.7_
  - [ ] 11.6 Raise `PACT_VERSION` to 4, and update the pact wording
    - _Requirements: 14.1, 14.2, 14.5_

## Phase 5: Developer signals

- [ ] 12. Add the shell hook
  - [ ] 12.1 Add an opt-in hook with the diff, backup and confirm flow, recording only a hash, exit code and duration
    - _Requirements: 10.1, 10.4, 10.5_
  - [ ] 12.2 Add the "same command failing" routine
    - _Requirements: 10.2_
  - [ ] 12.3 Add the long-command ambient cue
    - _Requirements: 10.3_

## Phase 6: Close out

- [ ] 13. Finish
  - [ ] 13.1 Update `docs/09-proactive-mode-hld.md`, `docs/10-proactive-mode-lld.md` and `docs/11-clippy-reborn.md`, and record the two new decisions
    - _Requirements: 16.1, 16.2_
  - [ ] 13.2 Dogfood for a week, and cut any routine that misses the targets
    - _Requirements: 15.3, 15.4_

## Status

Checked against the code on 2026-11-10. Phase 1 and parts of Phases 2 and 4 are built; the rest is open, and most of it needs a real Mac.

- **Built.** Phase 1 (quiet by default). From Phase 2: agent watching, which is an ambient cue the moment an agent waits, then one bubble after 2 minutes for every waiting agent together (held while you're in an editor or terminal, wiped with the rest of the memory); the Settings line saying Codex has no waiting signal; and a property test that signals carry no prompt, reply or tool input. From Phase 4: study mode, with a switch, an end time and a title-terms list, checked right after off and paused in `allowNudge`, plus property 3.
- **Open, can be built here.** 6.2 (Agent finished ambient first), 6.4 (limit projection), 10 (rebuild Stuck on input without typing), the menu bar and quick bar entries for study mode, and 13.1 (docs and decisions).
- **Open, needs a real Mac first.** Spikes 0.1 to 0.3, checkpoints 5 and 8, Phase 3 (structured reads: SP-2 decides whether it's worth it, and it changes `protocol.ts` and ghost-hands, which are safety-critical), and 11 (form help depends on SP-1).
- **Open, needs a decision.** Phase 5 edits the user's shell configuration, so it's opt-in work to plan with care, not to rush. 13.2 is a week of dogfooding.
