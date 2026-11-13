# Design Document

## Overview

Full design and rationale: `docs/20-habit-memory.md`. This file maps it onto the code. Pure decisions live in `app/src/shared`, effects in `app/src/main`, UI in `app/src/renderer/panel`, following the proactive-mode split.

## Architecture

```
Controller (routine/scheduled run start + end)  ---->  HabitLog.append(record)        main/habits/log.ts
ProactiveService (offer shown/answered)         ---->  HabitLog.append(record)
ProactiveService sample loop (front app/site)   ---->  habitOffers(state, now)         shared/habits.ts (pure)
sendPrompt (user message to an agent)           ---->  similarRequest(chats, msg)      shared/habits.ts (pure, in memory)
HabitLog                                        ---->  summarize(log) -> Habits        shared/habits.ts
Habits                                          ---->  formatHabits / parseHabits      shared/habits-file.ts (uses doc-file.ts)
habits.md (disk)  <---- HabitFiles.save/approve ---->  Settings → What Klip knows       main/habits/files.ts, renderer/panel/Habits.tsx
```

## Components

| Component | Where | Responsibility |
|---|---|---|
| Record schema | `shared/habits.ts` | `HabitRecord`, `parseRecord` (rejects any extra key), constants (thresholds, retention) |
| Summarize | `shared/habits.ts` | Log to habits (parts of day, weekday habits, confidence with recency) |
| Offers | `shared/habits.ts` | `makeRoutineOffer`, `runRoutineOffer`: pure, take the state, the rules and `allowNudge` result |
| File format | `shared/habits-file.ts` | Format and parse `habits.md` with `shared/doc-file.ts`; Rules parsing; tombstone ids |
| Log store | `main/habits/log.ts` | Append-only JSONL, 0600, trim to 90 days and 5,000 lines, wipe |
| Files | `main/habits/files.ts` | Read and write `habits.md`, keep Rules intact, tombstones in the store |
| Service hooks | `main/proactive/service.ts` | Feed records, ask for offers, apply answers to `prefs-memory` |
| Pact v2 | `shared/privacy.ts`, `Proactive.tsx` | New pact wording, separate acceptance |
| UI | `renderer/panel/Habits.tsx`, `Routines.tsx`, `Actions.tsx`, `Panel.tsx` | What Klip knows page, editor, renamed nav and rows, last-run line |
| Seed | `main/habits/seed.ts` | Dev-only six-week fixture |

## Decisions

- **No model in detection.** Word overlap, counters and thresholds only (`HM`, Requirement 7.3).
- **Facts, ids and labels.** Nothing in the log can hold free text: `parseRecord` allows only enumerated values, ids that match the routine-id pattern, and site labels from the watch list.
- **Rules only narrow.** Same shape as routine-file keys: nothing in `habits.md` can raise a limit or relax approvals.
- **Rename in the UI only.** A single `UI_NAMES` map in `shared/` holds the visible words, so the vocabulary test has one place to check.

## Testing

Property tests (fast-check) and fake-clock service tests as listed in `docs/20-habit-memory.md` section 7; the privacy sentinel test extends the one in the proactive-mode spec.
