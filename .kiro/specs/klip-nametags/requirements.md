# klip-nametags: requirements

## Introduction

The website draws every Klip with a name tag ("Wisp · Claude · Ready"); in the app Klips show no tag and no corner badge, and the status words lack Chatting, Typing and Napping. This spec brings the desktop Klips, the panel and the quick bar in line, from one pure source of status words. Source: `docs/website-parity.md`, Gap C; the website's `site/components/Ui.tsx` and `site/app/globals.css` ("App UI").

**Design decision:** the name tag SHALL NOT show which agent a Klip runs on. It shows name + status only. Tags appear only while a Klip is out of its dock (moving or working), never while docked. (This differs from the website, which shows the agent and shows tags always; the agent stays visible where it is chosen, in the panel switcher and Profile.)

## Glossary

- **Name tag**: the pill above a Klip: name and status word. No agent.
- **Corner badge**: the circle at the bottom right of a Klip: live, ask, look, done or stop.
- **Docked**: at its home spot and arrived (tucked at the edge or not).

## Requirements

### Requirement 1: One set of status words

**User Story:** As a user, I want the same words for what a Klip is doing everywhere, so that I never wonder whether the panel and the desktop disagree.

#### Acceptance Criteria

1. THE system SHALL derive a Klip's status from its ghost status, current action, whether its reply is streaming, and its mood, with one pure function `tagStatus`.
2. THE words SHALL be: Ready, Looking, Moving, Using your mouse, Typing, Needs you, Chatting, Thinking, Napping, Done, Stopped, Hit a problem, Needs setup.
3. Needs you SHALL win over every other status.
4. Typing SHALL mean the current action is `type` or `keys`. Chatting SHALL mean a reply is streaming while no action is in flight. Napping SHALL mean idle with the sleeping mood.
5. THE panel's agent switcher, its chat header and the quick bar SHALL use these words.

### Requirement 2: The name tag

**User Story:** As someone with several Klips, I want to see which Klip is which when one is out working on my screen, without clutter while they sit docked, and without the tag announcing which AI it runs.

Rationale: the tag identifies a Klip that is out working, without announcing its agent and without cluttering the desktop while Klips sit docked.

#### Acceptance Criteria

1. THE overlay SHALL show a name tag on a Klip only WHILE it is out of its dock: gliding to or working at a spot on the screen (following an action target or perched at its work), on its way back, or being dragged.
2. WHILE a Klip is docked (at its home spot and arrived, tucked or not), THE overlay SHALL NOT show its name tag, also not on hover.
3. THE name tag SHALL show the Klip's name, then its status word. It SHALL NOT show the agent it runs on. A cursor glyph MAY precede the name while it uses the mouse or types.
4. THE tag's ring SHALL be the Klip's own look colour; the status word SHALL use the app's state hues (ask, possess, done).
5. WHEN the Klip is near the bottom of a display, THE tag SHALL sit below it instead of above.
6. THE name tag SHALL NOT take clicks (no `data-hit`, `pointer-events: none`).

### Requirement 3: The corner badge

#### Acceptance Criteria

1. THE overlay SHALL show a corner badge: live (ember, pulsing) while it uses the mouse, types or moves; ask (dusk) while it needs the user; look (frost) while it looks; done (green, a check) or stop (grey, a pause sign) for 8 seconds after it finishes or stops.
2. THE badge SHALL NOT show while the Klip is tucked.
3. WITH reduced motion, the live badge SHALL NOT pulse.
4. THE badge SHALL NOT take clicks.

### Requirement 4: Unchanged

1. The caption keeps saying *what* it is doing ("Clicking Submit"); the tag says *who* and *state*.
2. Click-through, dragging, tucking and the unread dot work as before.
