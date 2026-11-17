# Requirements Document

## Introduction

Doodle mode lets Klip mark up the screen: circle a button, draw an arrow, number a route, highlight text, or leave a sticky note. It is display only. It needs no Remote control and never moves the mouse or types, so it gives the look-and-point mode real value. Klip draws the marks visibly with its paperclip tail, in a handwriting font, inside the same glowing frame Remote control uses.

Scope: "Hey Klip" always goes to Klip, the first agent (D78, built). Other agents are side characters. The one flow to make great first is "how do I get around this site?" (numbered route with arrows). Everything else follows only after that works.

Needs decision D79 in `docs/02-high-level-design.md` in the same change as the first code.

## Glossary

- **Mark**: one drawn item. Kinds: `circle`, `arrow`, `underline`, `box`, `highlight`, `badge` (numbered), `cross`, `note` (sticky note).
- **Anchor**: what a mark is attached to: an element box from the AX tree, a text range, or a window-relative point.
- **Doodle overlay**: a transparent, click-through window above everything. Only a note and its controls take the mouse.
- **Marked**: a mark whose anchor was found. **Unplaced**: an anchor that could not be found.

## Requirements

### Requirement 1: Fixed marks, not free drawing

**User Story:** As a user, I want circles that land on the right thing, so I can trust them.

#### Acceptance Criteria

1. THE agent SHALL send a list of marks of the kinds in the glossary, each with an anchor. It SHALL NOT send free-form paths.
2. THE message SHALL be validated whole. A message with any invalid mark SHALL be rejected, never partly shown.
3. A list SHALL hold at most 12 marks; a note's text SHALL be at most 600 characters of plain text, with math through the bundled KaTeX. HTML SHALL never be rendered.
4. WHEN an anchor cannot be found THE mark SHALL NOT be drawn, and the chat SHALL say which mark was unplaced and why.

### Requirement 2: Safe by construction

**User Story:** As a user, I want marks that can never act for me or hide something.

#### Acceptance Criteria

1. Marks SHALL be display only. THE overlay SHALL never send a click, key or mouse move to another app. Drawing needs no approval, and the policy engine does not change.
2. THE overlay SHALL be click-through everywhere except a note, its drag handle and its buttons.
3. Marks SHALL NOT be drawn over a secure text field or an app on the blocked list.
4. Every note SHALL say it is from Klip. WHEN the marked target is a send, pay or delete control THE chat caption SHALL say so.
5. Marks SHALL be hidden from the screenshots and AX reads ghost-hands takes, so the agent does not read its own marks.
6. WHEN a call is detected (microphone or camera in use) THE note text SHALL show in the chat instead of on screen, unless the user turned "Doodles during calls" on.
7. Text in a note SHALL be treated as untrusted model output: never executed, never used to change a setting.

### Requirement 3: Marks stay true

**User Story:** As a user, I want a circle to vanish when it stops being right.

#### Acceptance Criteria

1. Each mark SHALL belong to one window. WHEN that window scrolls, moves, resizes, loses the front or its tab changes THE mark SHALL fade out and be re-placed, or be dropped.
2. THE re-check SHALL run at most once a second and only while marks exist.
3. Marks (pointers and notes) SHALL NOT expire on a timer. THE marks SHALL stay until the user clears or closes them, they are dropped under criterion 1, or the app quits. Marks are held in memory only.
4. THE user SHALL be able to clear all marks with the menu bar item "Clear doodles", and a button in the chat.

### Requirement 4: User control of the overlay

**User Story:** As a user, I want to hide, remove or move what Klip draws.

#### Acceptance Criteria

1. Each note SHALL have a close button, a drag handle and a pin. A pinned note stays when others clear.
2. Clicking a pointer mark's small × SHALL remove only that mark.
3. THE overlay SHALL have a glowing frame in the Remote control style while Klip is drawing, and a Hide button that hides all marks until the next request.
4. Strokes SHALL be two-tone (white outline, colored core) to read on light and dark pages. THE draw animation SHALL not play under reduced motion.
5. Every set of marks SHALL leave a text line in the chat ("Marked: Pricing link (1), Sign up (2)"), for VoiceOver and for marks that could not be placed.

### Requirement 5: The navigation flow

**User Story:** As a user, I want Klip to show me where to click on an unfamiliar site, with Remote control off.

#### Acceptance Criteria

1. WHEN the user asks how to do something on a page THE agent SHALL read the page outline (text only, no screenshot) and mark a route: numbered badges and arrows, one step at a time.
2. THE next step SHALL appear when the target changes or the user presses Next.
3. THE chat SHALL offer **Do it for me**, which is the existing Turn on Remote control and do it button (D61).
4. IF the page has no readable outline THE agent SHALL say so and ask to take a screenshot, which needs the usual approval.

### Requirement 6: Later waves

1. Notes with math and Hint, Show steps, Check my work chips. Text highlights, once a spike shows macOS gives text-range positions in Safari, Chrome, Preview and Word. "Mark my mistakes". A fallback to the whole element is allowed and SHALL be said in the chat.

### Requirement 7: Quality bar

1. A saved set of about 30 test pages with expected target boxes SHALL score how often a mark lands on its target. Ship the first wave at 90% or better (a guess to adjust).
2. Pure parts (schema, caps, re-anchoring after scroll or move) SHALL have property tests.
