# ui-production-polish: requirements

## Introduction

Klip's UI is past the prototype stage: it has tokens, a consistent mascot, real empty states and keyboard support. What keeps it from reading as a finished product is a short list of systemic habits, each visible in the screenshots:

1. **Everything is a rounded glass card.** The chat header, each setup step, the practice offer, the "can do" tiles, the profile hero, the style hero, the gallery tiles and the sidebar group all use the same 20 px radius and the same translucent fill. With nothing flat to rest on, nothing stands out. (`screens/02`, `03`, `06`.)
2. **The first screen has no clear first action.** The empty chat stacks a mascot, a title, a paragraph, a practice card and four tiles, and the tiles are cut off by the message box. (`screens/02`.)
3. **The window looks washed out when it is not the active window.** The panel is 74% opaque over macOS vibrancy. When another app is in front, which is exactly when an agent is working, vibrancy goes flat and secondary text turns grey on grey. (`screens/01`, `05`, `07` against `03`, `04`, `06`.)
4. **Hero blocks spend the fold.** The profile's mascot card is about 175 px tall and the Style header about 135 px, in a 720 px window. (`screens/03`, `06`.)
5. **States leak into each other.** The chat header shows a usage warning during setup; "Ready" in green sits beside an amber "Running low"; the practice card is offered while the limit is nearly gone. (`screens/01`, `02`.)
6. **Small inconsistencies add up.** The Back control carries a heavy ring; the logo moves 2 px between views; a not-installed app is shown struck through; gallery tiles have uneven heights; locked styles wrap to four lines.

This spec fixes those, surface by surface, with positions and sizes. Sizes are in points (CSS px). The screenshots are 2x, so halve any measurement taken from them.

## Glossary

- **Canvas**: the window's base surface (`--surface-0`), which everything sits on.
- **Row**: a full-width line item with no box of its own, separated from its neighbors by a hairline.
- **Card**: a boxed container with a fill and a radius. After this spec, a card means "one thing the user can act on or that needs attention".
- **Wide / narrow**: panel width 680 px and up, or below. The one breakpoint that exists.

## Requirements

### Requirement 1: One surface system

**User Story:** As a user, I want the important thing on each screen to stand out, so that I know where to look.

#### Acceptance Criteria

1. THE panel SHALL use boxed cards only for: the composer, an approval, an offer the user can accept or dismiss, a selectable tile in a gallery, and a menu. Lists, settings, headers and descriptions SHALL sit directly on the canvas as rows.
2. NO card SHALL be nested inside another card.
3. THE panel SHALL use three radii only: 8 px for controls, 14 px for cards and menus, and full for pills and avatars. The 20 px card radius in `glass.css` SHALL be removed.
4. EVERY card SHALL use the same fill, the same 1 px hairline and the same radius. Only an approval may add a colored border.
5. Shadows SHALL be used only on things that float above content: menus, popovers, the composer and the quick bar.

### Requirement 2: Readable when the window is not active

**User Story:** As a user watching an agent work in another app, I want the Klip window to stay readable, so that I can read its steps without clicking on it first.

#### Acceptance Criteria

1. WHEN the panel is not the key window, body text SHALL have a contrast ratio of at least 4.5:1 and secondary text at least 4.5:1 against the surface behind them, measured on a screenshot over both a light and a dark desktop.
2. THE panel's canvas SHALL be opaque enough that the desktop behind it never changes the measured contrast by more than 0.5.
3. THE tint from the selected agent SHALL remain visible as a soft wash at the top of the window, in both active and inactive states.
4. THE quick bar SHALL meet the same contrast rule.

### Requirement 3: The shell is stable and quiet

**User Story:** As a user, I want the frame of the app to stay still while I move between views, so that only the content changes.

#### Acceptance Criteria

1. THE logo, the agent list and the navigation SHALL be at the same pixel position in every view. Switching views SHALL NOT move them.
2. THE view title SHALL be at one position in every view: the top left of the content column, on the same baseline as the logo.
3. THE Back control SHALL be a 28 px icon button to the left of the title, with no ring except the standard focus ring when focused by keyboard.
4. THE sidebar SHALL be visually separated from the content by a 1 px hairline, and SHALL have no boxed group around the agent list.
5. THE current view SHALL be marked in the sidebar navigation, and the current agent in the agent list, with the same selected style.
6. Chat SHALL be a navigation destination like the others, so there is always a visible way home.

### Requirement 4: The chat header says one thing

**User Story:** As a user, I want the header to tell me who I am talking to and whether it is working, so that I can tell at a glance.

#### Acceptance Criteria

1. THE chat header SHALL be a single 44 px row on the canvas, not a card: the agent's mascot at 28 px, its name, its status, and at the right the usage meter and a "details" chevron.
2. THE status dot color and the status text SHALL always agree. WHEN usage is under 10%, the status SHALL NOT be green.
3. THE usage meter SHALL show the percentage and a 40 px bar. The full sentence ("Running low, full again tomorrow at 10:59 PM") SHALL be in its hover card and SHALL appear inline only when the agent is out of its limit.
4. WHILE setup is not complete, THE chat header SHALL NOT be shown.
5. THE header SHALL NOT wrap to two lines at any width from 360 px up. Items drop in this order as width shrinks: the usage percentage text, then the bar, then the status text (the dot stays).

### Requirement 5: The empty chat has one clear start

**User Story:** As a new user, I want to see what to do first, so that I do not have to choose among five things.

#### Acceptance Criteria

1. THE empty chat SHALL fit in the visible area at 720 px window height with nothing cut off by the composer, in both wide and narrow layouts.
2. THE empty chat SHALL show, top to bottom: the mascot (64 px), the question ("What should {name} do?"), and one list of starting points. Nothing else.
3. WHEN the practice task is on offer, it SHALL be the first item of that list, marked "Start here", not a separate card with its own buttons. "Skip" SHALL be a small dismiss control on that item.
4. THE four "can do" items SHALL be rows in that list (icon, title, one line), not tiles in a grid.
5. THE explanatory paragraph SHALL be one line at most, and SHALL be removed when the list makes it redundant.
6. THE shortcut tip SHALL sit under the composer as a hint line, not inside the empty state.

### Requirement 6: Messages read as a conversation

**User Story:** As a user, I want to tell my messages from the agent's and its actions from its words, so that I can scan a long task.

#### Acceptance Criteria

1. Agent replies SHALL be plain text on the canvas with a maximum line length of 68 characters, with the agent's mascot and name once per run of replies.
2. THE user's messages SHALL be right-aligned bubbles using the agent tint at low strength, so they are distinct from every other card in the app.
3. System notices SHALL be centered, small, and without a box.
4. THE working line, the plan and the steps SHALL share one left edge with replies, and SHALL look like activity (smaller, secondary color), not like a reply.
5. Vertical spacing SHALL be 4 px inside a run from one speaker, 16 px between speakers, and 24 px before a new task (a user message that follows a finished reply).

### Requirement 7: The composer is the anchor

**User Story:** As a user, I want the message box to be the clearest control on the screen, so that I always know where to type.

#### Acceptance Criteria

1. THE composer SHALL be the only shadowed element in the chat view, pinned to the bottom with 16 px side and bottom margins.
2. THE send button SHALL use the accent fill when there is something to send and a neutral fill when there is not, and SHALL be 32 px.
3. THE left tools (attach, tools) SHALL be 28 px icon buttons with a 4 px gap. The mic SHALL sit immediately left of send.
4. WHEN a tool mode is on, its chip SHALL appear inside the composer above the text, not beside the buttons, so the button row never changes width.
5. THE tools menu SHALL open upward from its button, left-aligned to the composer's left edge, 320 px wide, and SHALL NOT cover the text being typed.
6. WHEN Full access is on, THE composer's border SHALL use the danger color and a one-line label SHALL sit above the text. (Existing behavior; keep it and align it to rule 4.)

### Requirement 8: The approval card is unmistakable

**User Story:** As a user interrupted by a question, I want to read it in one second, so that I can answer before it times out.

#### Acceptance Criteria

1. THE approval card SHALL be the only element in the app with a colored border and SHALL sit directly above the composer.
2. THE card SHALL read in this order: who asks (small), the action as a sentence (the largest text on the card), the reason (secondary), the preview when there is one, then the buttons.
3. Approve SHALL be the primary button at the right; Decline the secondary button to its left; both 32 px tall and at least 88 px wide.
4. THE countdown SHALL be a 2 px bar along the card's top edge plus the seconds as text at the left of the button row.
5. THE mascot in the card SHALL be 28 px, not 40 px, so the action text has the width.

### Requirement 9: Settings and lists are rows, with one pattern

**User Story:** As a user, I want every list in the app to work the same way, so that I learn it once.

#### Acceptance Criteria

1. Settings, Routines, History, the chat list and the agent list SHALL use one row pattern: 44 px minimum height, an optional 20 px icon, a title, an optional one-line description, and an optional trailing control or chevron.
2. Row descriptions SHALL be one line with an ellipsis at the wide width, and at most two lines at the narrow width.
3. Icons in rows SHALL be bare 20 px icons in the secondary text color, with no circle behind them.
4. Group labels SHALL be 12 px, secondary color, 24 px above their first row and 8 px above it in spacing terms (24 px top margin, 8 px bottom margin).
5. A row that opens another page SHALL have a trailing chevron. A row with a control SHALL have the control and no chevron.

### Requirement 10: Profile, Style and New agent spend space on choices

**User Story:** As a user, I want these pages to show me my options first, so that I do not scroll past a banner to reach them.

#### Acceptance Criteria

1. THE profile and Style pages SHALL replace the hero card with a compact header row: the mascot at 56 px, the name (editable where it is today), and one line of status, in at most 72 px of height.
2. THE first choice on each page SHALL be visible without scrolling at 720 px window height.
3. An option that is not available (an AI app that is not installed) SHALL be shown dimmed with a short reason ("Not installed"), never struck through.
4. Gallery tiles (New agent, Style) SHALL have equal height within a row, with the meta line pinned to the tile's bottom.
5. Style tiles SHALL show the name, and for a locked item one line of requirement plus a thin progress bar. Text SHALL NOT wrap beyond two lines; the full requirement is in the tile's title attribute and its accessible name.
6. THE New agent page SHALL have no hero card: a title, a one-line description, then the grid.

### Requirement 11: Quick bar

**User Story:** As a user calling Klip from another app, I want the bar to be one clear line, so that I can type and go.

#### Acceptance Criteria

1. THE quick bar SHALL have two rows at rest: the input row (agent mascot, text field, mic, send) and a footer row (agent picker at the left, key hints at the right).
2. THE "+" tools button SHALL sit in the input row, left of the mic, matching the panel's composer order (tools, mic, send).
3. "Open chat" SHALL move into the footer's right side as an icon button with a tooltip, so the footer is one row, not two.
4. WHEN setup is not complete, THE bar SHALL show one line with a button, "Finish setup", that opens the panel. The agent picker and the hints SHALL be hidden.
5. Key hints SHALL show at most two keys at rest (Return to send, Esc to close). Others appear in context.

### Requirement 12: Desktop overlay

**User Story:** As a user with an agent on my desktop, I want its messages to be readable over any app, so that I never have to guess what it is doing.

#### Acceptance Criteria

1. Every text element on the desktop (caption, speech, approval bubble, control pill, voice pill) SHALL sit on an opaque surface with a hairline and a shadow, and SHALL meet 4.5:1 over both a white and a black window.
2. THE approval bubble SHALL use the same reading order, button order and button sizes as the panel's approval card (Requirement 8).
3. THE control pill and its Pause and Stop buttons SHALL sit in the top right corner, 16 px from the top and right edges of the work area, and SHALL NOT move during a task.
4. Caption and speech bubbles SHALL be at most 280 px wide and at most three lines, and SHALL stay fully on the display the agent is on.
5. THE overlay SHALL be checked on screen in each state before this group is closed. It was seen only at rest for this spec.

### Requirement 13: Type, spacing and motion are from the scale

#### Acceptance Criteria

1. Text SHALL use five sizes only: 12, 13, 14, 17 and 22 px (the existing tokens). 22 px SHALL be used at most once per screen.
2. The rounded heading font SHALL be used for the 22 and 17 px sizes only. Labels, buttons and body text use the body font.
3. Spacing between elements SHALL come from the 4 px scale tokens.
4. Interactive transitions SHALL be 120 to 180 ms. No element SHALL animate on page open except content fading in over 120 ms.
5. EVERY interactive control SHALL have visible default, hover, focus-visible, pressed and disabled states, and a loading state where an action can take over 300 ms.
6. Hit targets SHALL be at least 28 × 28 px, and 32 px tall for primary actions.
