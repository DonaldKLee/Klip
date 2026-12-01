# error-nudge-names-the-error: bugfix requirements

## Introduction

Klip sometimes says "That looks like an error. Want it explained?" when it has no idea what the error is, or whether there is one. The "Explain this error" routine fires whenever a browser tab's title contains the letters "error", which includes pages like "Error handling in JavaScript – MDN". The "Copied an error" routine says the same thing for any copied line the sensor flagged. When the user taps, the glance prompt starts with "There is an error on my screen", so the agent is told to assume one.

Reported: "Sometimes it sees something and says looks like there's an error. If you're going to tell someone there's an error, at least know what that error is beforehand."

## Glossary

- **Error kind**: one entry of a fixed list Klip owns (`ERROR_KINDS` in `shared/error-kind.ts`), such as "a page not found (404) error" or "a TypeError". Its words are Klip's own, never page text.
- **`{error}`**: a say-text placeholder that renders as the error kind's words.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN a browser title contains "error" anywhere (including articles, docs and search results about errors), THEN the system shows "That looks like an error. Want it explained?".

1.2 WHEN a copied line was flagged as an error by the sensor, THEN the system shows "Copied an error. Want it explained?" without saying what kind of error it is.

1.3 WHEN the user taps "Explain it" on the title tip, or the "Explain this error" starter, THEN the glance prompt asserts "There is an error on my screen", which invites the agent to describe an error that is not there.

1.4 WHEN any glance answers, THEN nothing stops the agent from saying "looks like there's an error" without quoting it.

### Expected Behavior (Correct)

2.1 WHEN a title or a copied line triggers an error routine, THEN the system SHALL show the bubble only if `errorKindOf(text)` identifies a specific error kind, and SHALL name that kind in the bubble ("This page shows a page not found (404) error. Want it explained?").

2.2 IF no specific error kind is identified, THEN the system SHALL NOT show the bubble, and SHALL NOT record a "shown" outcome or spend budget.

2.3 THE bubble text SHALL use only the error kind's fixed words. It SHALL NOT include the title, the page text or the copied text (proactive-mode requirement 13.4).

2.4 WHEN the user asks Klip to explain an error on screen (tip or starter), THEN the prompt SHALL ask the agent to find the error and quote its exact words first, and to say plainly that it sees no error if it can't read one.

2.5 EVERY glance prompt SHALL tell the agent not to say there is an error or problem unless it can quote it from the screen.

### Unchanged Behavior (Regression Prevention)

3.1 A user's own routine with a title trigger and no `{error}` in its text SHALL CONTINUE TO fire on its `contains` match as today.

3.2 "Copied an error" SHALL CONTINUE TO put the copied text, quoted as data, only in the prompt the user taps (`fillClip`).

3.3 Both error routines SHALL CONTINUE TO ship switched off, and a stored copy SHALL CONTINUE TO keep the user's on/off switch while getting the new words (`RETIRED_TEXT`).

3.4 The "Why this?" line SHALL CONTINUE TO describe only the trigger, from stored routine text.
