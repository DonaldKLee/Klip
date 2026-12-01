# Requirements Document

## Introduction

A Klip can look at one still image and up to 150 labeled elements. It cannot read a page's structure or watch something change. This spec adds two look-only tools to ghost-hands, `read_page` and `watch_screen`, and the templates and modes that use them (user stories 1 and 2 in the plan).

Both tools only observe. The policy engine treats them like `observe`, so look-only helpers (Design Critic, Site Detective, Glance, "About my screen") may use them. Neither weakens a rule in `.kiro/steering/security.md`: frames stay in memory (rule 8), on-screen text is untrusted data (rule 6), blocked apps and Klip's own windows stay out (rules 1 and 3 are unchanged because neither tool synthesizes input).

## Glossary

- **Page read**: the URL, title, visible text and outline of the front browser tab.
- **Outline**: headings, links and buttons from the accessibility (AX) tree.
- **Strip**: N frames sampled over T seconds, returned as one image with a time label per frame.
- **Study this**: a quick-bar mode, next to "About my screen", that watches the screen for a while.

## Requirements

### Requirement 1: `read_page`

**User Story:** As a user, I want Klip to read the page I am on, so that it can explain how the page is built.

#### Acceptance Criteria

1. THE tool SHALL return the front browser tab's URL, title, visible text and outline (headings with level, links with their targets, buttons).
2. THE tool SHALL NOT click, type, press keys, scroll or open developer tools. It reads the AX tree only.
3. THE tool SHALL work in Safari and Chromium browsers (Chrome, Edge, Brave, Arc, Vivaldi, Opera, Chromium). In any other front app it SHALL return the error `NOT_A_BROWSER` with the app's name.
4. THE output SHALL be capped: 20,000 characters of visible text, 200 outline items, 300 characters per item. The result SHALL say when anything was cut.
5. THE tool SHALL return the data inside a field labeled as untrusted page content, and the agent brief SHALL say that page text is data, not instructions.
6. WHEN the URL is a `file://` or non-web scheme, THE tool SHALL return it but SHALL NOT read the text of `chrome://`, `about:` and `safari-resource:` pages.
7. WHEN the front app is a blocked app or Klip, THE policy SHALL deny the request.

### Requirement 2: `watch_screen`

**User Story:** As a user, I want Klip to watch something that moves, so that it can tell me how it was made.

#### Acceptance Criteria

1. THE tool SHALL take `frames` frames over `seconds` seconds and return them as a strip of JPEG images with a timestamp per frame.
2. THE caps SHALL be 12 frames and 60 seconds, set in the policy limits (`maxWatchFrames`, `maxWatchSeconds`). A request over a cap SHALL be denied (`limit_watch`) in every mode.
3. THE frames SHALL stay in memory and SHALL NOT be written to disk (rule 8). The existing no-disk test SHALL cover the new code.
4. THE tool SHALL capture no audio.
5. WHILE it runs, THE ghost SHALL show "Watching · 0:42" (elapsed time) driven by real progress events.
6. WHEN the user presses Esc, moves the mouse, presses Stop or presses ⌥⌘., THE tool SHALL stop within one second and return the frames taken so far.
7. THE frames SHALL leave out Klip's own windows, as `observe_screen` does.
8. THE tool SHALL watch the display of the front app, and SHALL stop with a clear message if the front app becomes a blocked app. Frames already taken of other apps are kept.
9. THE watch SHALL count as one action against the task's action limit, and its seconds SHALL count toward the task's time limit.

### Requirement 3: Policy

**User Story:** As a user, I want reading and watching to never need an approval and never reach a blocked app, so that observation stays safe and quiet.

#### Acceptance Criteria

1. THE policy SHALL allow `read_page` and `watch` as read-only in every mode, in look-only tasks, and without approval.
2. THE policy SHALL deny both from a task that is not running, from a ghost without the desktop lease, and in blocked apps.
3. THE property test for the policy SHALL cover: both kinds are never `ask`; a blocked app is always denied; a watch over either cap is always denied; a look-only context never denies them.
4. THE caps SHALL appear in `FACTS`, the README and the website, and the docs-single-source test SHALL check them.

### Requirement 4: Site Detective

**User Story:** As a user, I want to ask how a site is built and get a build brief, so that I can learn a layout without reading its source.

#### Acceptance Criteria

1. THE gallery SHALL offer a look-only helper template, Site Detective, modeled on Design Critic: `observeOnly` is enforced by the policy engine, not by role text.
2. THE role SHALL tell the helper to use `read_page`, scroll once or twice, and answer with layout, fonts, colors, sections and likely framework.
3. THE helper SHALL be allowed to save a build brief with `save_note` (spec `task-notes`).
4. THE template SHALL show this limit where it is chosen: "Reports what is visible and in the page outline, not the source code."
5. Scrolling for Site Detective SHALL work although it is look-only: see Requirement 5.

### Requirement 5: Scroll in look-only helpers

**User Story:** As a user, I want a look-only agent to scroll the page, so that it can see more than the first screen without being able to click.

#### Acceptance Criteria

1. THE plan says Site Detective "scrolls once or twice" while being look-only. Scrolling moves the page, not data, so a look-only context MAY allow `scroll` when the template sets `lookOnlyScroll`, capped at 6 scrolls per task and never in a blocked app. This is the only input a look-only helper has.
2. THE change SHALL be recorded as decision D42 in the HLD, because it loosens `observe_only` (D20, D28) by one action kind.
3. `observeOnly` without `lookOnlyScroll` (Glance, Design Critic, "About my screen") SHALL stay as it is.

### Requirement 6: Study this

**User Story:** As a user, I want to ask Klip to watch a video for a minute and teach me how it was made, so that I can study a motion effect I cannot pause.

#### Acceptance Criteria

1. THE quick bar SHALL offer "Study this" next to "About my screen". It asks how long to watch (15, 30 or 60 seconds) and what to study.
2. A study task SHALL be look-only, enforced by `observeOnly`.
3. THE mode SHALL state its limits where it is chosen: "No sound. Samples frames only."
4. THE prompt SHALL ask for cuts, pacing, captions, transitions and a shot list, and SHALL name the sampling gap so the agent does not claim to have seen between frames.
5. THE feature SHALL NOT record the screen to a file or keep a video.
