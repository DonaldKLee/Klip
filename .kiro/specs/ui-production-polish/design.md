# ui-production-polish: design

## Design brief

**Job and audience.** A developer or technical knowledge worker opens the panel for seconds at a time: to give a task, answer an approval, or check what an agent did. They are mid-task in another app. The mode is Operate: the tool should disappear into the task.

**Outcome.** Each screen has one obvious next action. An approval can be read in a second. The window stays readable while another app is in front.

**Direction.** The current identity stays: a dark glass window lit by the selected agent's color, Klip as the only character, amber for "using your Mac", violet for "needs you". The change is restraint. Glass and rounding move from every container to a few. Flat rows carry lists. Color appears only where it means a state. Klip carries the personality, so the chrome can be calm.

**Anti-goals.** No new colors, fonts or dependencies. No gradient text, no decorative icons, no extra illustration. No marketing-style hero blocks inside the app. No animation that does not report a state.

**Untouched.** The mascot art, the per-agent tint mechanism, all copy that states a fact about safety or privacy, every keyboard shortcut, and all behavior.

## The system

These rules apply to every surface below and to the new UI in specs 01 to 04.

### Surfaces

Change in `app/src/renderer/styles/glass.css`:

```css
:root {
  /* Was 10px / 20px. Controls 8, cards 14, pills full. */
  --radius-s: 8px;
  --radius-m: 14px;

  /* Was 74% opaque. Opaque enough that the desktop behind never decides contrast. */
  --surface-0: color-mix(in srgb, var(--tint) 6%, rgb(24 23 30 / 0.94));
  /* Cards and controls: unchanged recipe, slightly stronger so a card reads on the denser canvas. */
  --surface-1: rgb(255 255 255 / 0.06);
  --surface-2: rgb(255 255 255 / 0.09);
  --surface-3: rgb(255 255 255 / 0.14);
  --line: rgb(255 255 255 / 0.09);
  --line-strong: rgb(255 255 255 / 0.16);

  /* Secondary text was 74% and 56% white. Raise the weaker one so it holds 4.5:1 on the canvas. */
  --text-2: rgb(235 235 245 / 0.78);
  --text-3: rgb(235 235 245 / 0.62);
}
@media (prefers-color-scheme: light) {
  :root {
    --surface-0: color-mix(in srgb, var(--tint) 7%, rgb(246 246 249 / 0.95));
  }
}
```

The values are starting points. Measure with a contrast tool on a real screenshot of the inactive window over a white desktop and over a black one, then adjust `--surface-0` opacity and `--text-3` until Requirement 2 holds. Record the final numbers in the header comment of `glass.css`, as `tokens.css` does.

The agent tint stays visible as a wash at the top of the window: keep the existing top gradient, limited to the top 120 px, at no more than 14% strength.

Where each surface is used:

| Token | Use |
|---|---|
| `--surface-0` | The window canvas. Rows, headers, descriptions and replies sit on it with no fill |
| `--surface-1` | Cards: composer, offer, gallery tile, approval. Text inputs |
| `--surface-2` | Hover on a row or tile. The segmented control's track |
| `--surface-3` | Selected row, selected tile, selected segment |
| `--surface-float` | Menus, popovers, tooltips. Solid, never glass |

Card recipe, used everywhere a card is allowed:

```css
.card {
  background: var(--surface-1);
  border: 1px solid var(--line);
  border-radius: var(--radius-m);
}
```

Remove `box-shadow: var(--rim)` from in-page cards. Keep `--rim` for the window edge, the composer and floating things only.

Row recipe:

```css
.row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;   /* icon, text, trailing */
  align-items: center;
  column-gap: var(--space-3);
  min-height: 44px;
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-s);
}
.row + .row { box-shadow: 0 -1px 0 var(--line); }     /* hairline between rows, not a border on each */
.row:hover { background: var(--surface-2); }
.row[aria-current], .row[aria-selected='true'] { background: var(--surface-3); }
.row__title { font-size: var(--text-body); color: var(--text-1); }
.row__desc { font-size: var(--text-small); color: var(--text-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
```

### Type

| Role | Size / weight / font | Where |
|---|---|---|
| Page title | 17 / 600 / heading | The view title in the top bar; one per view |
| Display | 22 / 700 / heading | The empty chat question and the setup title only |
| Section label | 12 / 600 / body, `--text-3`, letter-spacing 0.02em | Above a group of rows. Sentence case, not capitals |
| Body | 14 / 400 / body, line-height 1.45 | Replies, descriptions, inputs |
| Body strong | 14 / 600 | Row titles, card titles, button labels |
| Small | 13 / 400, `--text-2` | Row descriptions, help text |
| Caption | 12 / 400, `--text-3` | Timestamps, hints, meta lines |

Numbers that change (seconds, percentages, counts) use `font-variant-numeric: tabular-nums`.

### Spacing

- Page padding: 24 px left and right in the content column when wide, 16 px when narrow. 16 px above the first element under the top bar.
- Between a section label and its content: 8 px. Between sections: 24 px.
- Inside a card: 16 px padding. Between a card's title and body: 4 px. Between body and actions: 12 px.
- Between sibling cards or tiles: 12 px.
- Content column maximum width: 720 px for pages of rows and forms (Settings, profile, Routines), centered in the column when the window is wider than that. Galleries use the full column.

### Controls

| Control | Height | Radius | Notes |
|---|---|---|---|
| Primary button | 32 | full | Accent fill, dark text. One per card or view |
| Secondary button | 32 | full | `--surface-2` fill, 1 px `--line-strong` |
| Small button | 26 | full | In rows and inline confirms |
| Icon button | 28 × 28 | 8 | Bare icon, `--surface-2` on hover |
| Text input, textarea | 36 min | 8 | `--surface-1`, 1 px `--line`; focus: 1 px tint border plus focus ring |
| Segmented control | 32 | 8 | Track `--surface-2`; selected segment `--surface-3` with 1 px `--line-strong`; segments have equal width |
| Switch | 20 × 34 | full | On uses `--switch-on` |

States, the same for every control: hover lightens one surface step; pressed darkens by `filter: brightness(0.94)`; focus-visible shows `outline: 2px solid var(--focus-ring); outline-offset: 2px`; disabled is 45% opacity with `cursor: default`; loading replaces the leading icon with the spinner and keeps the width.

The primary button today has a darker bottom edge (`--accent-edge`), a pressable look from the website. Keep it on the one primary action per view, and remove it from small buttons, where it reads as a misaligned underline.

### Motion

- Hover and press: 120 ms. Menus, disclosure, card entrance: 180 ms, `--ease-out`, opacity plus 4 px translate.
- No layout property is animated except disclosure height through `grid-template-rows`.
- Under reduced motion: opacity only, 0 ms translate.

## Shell

Today (`screens/02`, `03`): a 232 px sidebar with the logo at the top, a boxed agent group, a boxed chat list, and navigation at the bottom; the content column has a 48 px empty drag band above the chat header, and in other views that band holds a ringed Back pill.

Target, wide panel (860 × 720 default):

```
 0        232                                                        860
 ┌─────────┬──────────────────────────────────────────────────────────┐ 0
 │ (logo)  │  Title or agent header                    (right tools)  │
 │  Klip   │                                                          │ 52  ← top bar, also the drag region
 ├─────────┼──────────────────────────────────────────────────────────┤
 │ Agents  │                                                          │
 │ ● Klip  │                                                          │
 │ ● Midn… │                     content column                       │
 │ ● Mort… │                                                          │
 │ + New   │                                                          │
 │         │                                                          │
 │ Chats ✎ │                                                          │
 │ New chat│                                                          │
 │         │                                                          │
 │─────────│                                                          │
 │ Chat    │                                                          │
 │ Routines│                                                          │
 │ History │                                                          │
 │ Style   │                                                          │
 │ Settings│                                                          │
 └─────────┴──────────────────────────────────────────────────────────┘ 720
```

Positions:

- **Grid.** Two columns, 232 px and the rest. Two rows: a 52 px top bar and the body. The sidebar's logo cell and the content's title cell are both in the top bar row, so their baselines match in every view. This removes the 2 px logo shift: today the header row's height differs between views.
- **Divider.** A 1 px `--line` between the sidebar and the content, full height. No hairline under the top bar; the tint wash is enough.
- **Logo.** 22 px mark plus wordmark, left edge at 16 px, vertically centered in the 52 px bar. The macOS traffic lights sit at the far left of this bar; keep the logo clear of them (start at 76 px when the window has traffic lights; check how the window is configured).
- **Sidebar padding.** 8 px left and right. Rows inside are 216 px wide.
- **Agents.** Section label "Agents" at 16 px left, then one row per agent: 36 px tall, mascot 24 px, name, and at the right a state dot (asking: `--hue-ask`, pulsing; unread: accent). Selected: `--surface-3`. No box around the group. The eye and close controls appear on hover or focus at the row's right, replacing the dot.
- **New agent.** A row in the same list: plus icon, "New agent", `--text-2`. When five exist it stays, dimmed, with its reason as a tooltip.
- **Chats.** Section label with the new-chat icon button at its right. Rows 36 px: title on one line, time as a caption at the right (not a second line). The list scrolls inside the sidebar; the navigation below never scrolls away.
- **Navigation.** Pinned to the bottom of the sidebar with a 1 px `--line` above it and 8 px padding. Rows 32 px: icon 18 px, label. Order: Chat, Routines, History (spec 01), Style, Settings. "Hide from desktop" moves out of navigation, because it is an action, not a place: it becomes an eye icon button in the top bar's right tools, where it already is in the narrow layout.
- **"New" badge** on Style: a 6 px accent dot at the row's right. A text pill is too loud for a cosmetic unlock.

Top bar, content side:

- **Chat view:** the agent header (next section).
- **Other views:** `[‹] Title`. The Back icon button is 28 px at 16 px from the column's left edge; the title follows at 8 px, 17 px semibold. In a top-level view (Routines, History, Style, Settings) there is no Back button, since the sidebar marks where you are; the title starts at 24 px. Back shows only on sub-pages (a profile, a Settings page, an editor), and returns to the parent.
- **Right tools:** the hide-from-desktop eye, 28 px, 16 px from the right edge.

Narrow panel (under 680 px): no sidebar. The top bar holds the agent strip (mascots only, 28 px, 4 px gap, the selected one with its name) and the right tools become three icon buttons (Routines, Style, Settings) plus the eye. A sub-page replaces the strip with `[‹] Title`. Keep today's structure; apply the sizes above.

## Chat header

Today (`screens/02`): a 58 px tall rounded card with the name at 17 px, a second line holding the status, the meter and an amber sentence, and a chevron at the far right.

Target: one row in the top bar, no card.

```
 ┌──────────────────────────────────────────────────────────────────┐
 │ (m) Klip  ● Ready                              ▮▮▯▯ 42%   ⓘ  👁  │
 └──────────────────────────────────────────────────────────────────┘
   24  8        12                                    12      8   16
```

- Mascot 28 px at 24 px from the left; name 14 px semibold; then 12 px; the status dot (8 px) and text (13 px, `--text-2`).
- Right group: the meter (a 40 × 6 px bar plus the percentage in 12 px tabular numbers), then an info icon button that opens the agent's profile (it replaces the full-width click target and the chevron), then the eye.
- The whole left group (mascot, name, status) is one button that also opens the profile, with the usual hover fill, so the old habit still works.
- Status color rules: green dot only when idle and usage is 10% or more. Under 10%: amber dot and "Running low". Out: amber dot and "Out of {app} limit". Working: the state hue for that state (observe blue, acting amber, asking violet) with the live message, truncated with an ellipsis.
- The amber sentence leaves the header. It lives in the meter's hover card, and in the existing out-of-limit note under the header when the agent is out.
- During setup this row is not rendered; the top bar shows the title "Set up Klip".

## Empty chat

Today (`screens/02`): mascot 60 px, 22 px title, a three-line paragraph, a practice card with two buttons, a "What Klip can do" label and a two-column tile grid that runs under the composer.

Target: one centered column, 440 px wide, vertically centered in the space above the composer.

```
                         (mascot 64)

                   What should Klip do?

   ┌────────────────────────────────────────────────────────┐
   │ ▶  Watch a practice task              Start here    ✕  │
   │    Made-up files. It asks before the last step.        │
   ├────────────────────────────────────────────────────────┤
   │ 👁  Ask about my screen                                │
   │    One look, then an answer. It never clicks.          │
   ├────────────────────────────────────────────────────────┤
   │ ➤  Do something in my apps                             │
   │    It clicks and types while you watch.                │
   ├────────────────────────────────────────────────────────┤
   │ ▤  Break down how something is built                   │
   ├────────────────────────────────────────────────────────┤
   │ ◷  Watch and explain                                   │
   └────────────────────────────────────────────────────────┘
```

- Mascot 64 px, then 16 px, the title at 22 px bold, then 20 px, the list.
- The list is one card (14 px radius) holding rows divided by hairlines. Rows are 52 px with a description, 40 px without. The last two rows drop their descriptions when the available height is under 560 px, so the list always fits.
- The practice row is first while `setup.practice === 'offered'`. Its title is semibold, it carries a "Start here" pill (accent-soft fill, 12 px) and a 24 px dismiss button that calls `skipPractice`. Activating the row calls `startPractice`. When it is gone, the list starts with "Ask about my screen".
- Template agents show their own starters as the rows instead (title only, 40 px), with no "can do" rows.
- The paragraph is removed. Its two facts move: "looks and points until you let it use your mouse and keyboard" becomes the description of the "Do something in my apps" row when Remote control is off ("Asks to turn on Remote control first."), and "press Esc to take over" already shows under the composer while a task runs.
- The shortcut tip moves under the composer as the hint line: "⌥Space opens Klip from any app", with its dismiss button, 12 px, `--text-3`, centered.
- Total height at the default window: 64 + 16 + 28 + 20 + (52 × 3 + 40 × 2) = 364 px, inside the roughly 500 px available.

## Messages

- Column: replies and activity share a left edge at 24 px from the content column's edge plus 36 px (the 28 px mascot and 8 px gap), so the mascot hangs in the margin and text aligns down the page. Maximum text width 68ch.
- A run of replies starts with a 20 px line: mascot 20 px, name 13 px semibold, `--text-2`. No bubble around replies.
- User messages: right-aligned, maximum width 72% of the column, padding 8 × 12 px, radius 14 px with the bottom-right corner at 4 px, fill `color-mix(in srgb, var(--tint) 16%, transparent)`, 1 px border `color-mix(in srgb, var(--tint) 28%, transparent)`. This is the only tinted fill in the conversation, so "mine" is instantly findable.
- System notices: centered, 12 px, `--text-3`, maximum width 420 px, with a hairline on each side when there is room (a quiet divider, since notices mark events).
- Working line, plan and steps: left edge with replies, 13 px, `--text-2`. The current step has a 6 px dot in the state hue at its left; done steps a 12 px check in `--text-3`. No card around the live steps; the receipt (spec 01) is the boxed record once the task ends.
- Reply actions (Copy, Read aloud): 24 px ghost buttons under the reply, visible on hover, on focus, and always on the newest reply.
- "Jump to latest": a 28 px pill centered 12 px above the composer, `--surface-float`, shadowed.

## Composer

Today (`screens/02`, `08`): a tall card (about 84 px empty) with the placeholder at the top, attach and plus at the bottom left, mic and a grey circular send at the bottom right.

Target:

```
 ┌──────────────────────────────────────────────────────────────────┐
 │ [👁 About my screen ✕]                          ← mode chip row  │
 │ Message Klip                                                     │
 │                                                                  │
 │ (📎)(＋)                                             (🎤)  (↑)   │
 └──────────────────────────────────────────────────────────────────┘
```

- Position: 16 px from the content column's left, right and bottom edges. Radius 14 px. Fill `--surface-1` over a solid backing of `--surface-float` at 60%, so messages scrolling behind never show through the text. Shadow `--shadow-1`. Border 1 px `--line-strong`; on focus-within, the tint at 45%.
- Padding 8 px. Text area: 14 px, starts at one line (20 px) with 4 px vertical padding, grows to eight lines. Empty height of the whole composer: 72 px.
- Button row: 28 px icon buttons. Left: attach, tools, 4 px apart. Right: mic, then 8 px, then send at 32 px.
- Send: a 32 px circle. With something to send: accent fill, dark arrow. With nothing: `--surface-2` fill, `--text-3` arrow. Today it is always the pale accent, so it looks ready when it is not.
- While running: Stop replaces the mic (danger outline, 32 px tall, "Stop" label), and send appears only when there is text, labeled by its tooltip as "Add as next step".
- Mode chip: a 24 px pill in a row above the text (icon, name, dismiss), shown only when a mode is on. The Full access label uses the same row at the right, in the danger text color.
- Hint line under the composer: 12 px, `--text-3`, centered, 8 px above the window's bottom edge; one line, for the single most relevant hint (the tip, the stop hint, or the character count).

Tools menu (`screens/08`): today it is 298 px wide and opens centered over the content, covering the practice card. Target: 320 px wide, anchored to the composer's left edge, opening upward with its bottom 8 px above the composer's top. Rows 52 px (icon 18 px, title 14 px semibold, one-line description 13 px). The Remote control row shows its state as a switch at the right instead of the word "Off" after the title. Radius 14 px, `--surface-float`, `--shadow-2`.

## Approval card

Not seen on screen for this spec; specified from `Chat.tsx` and `panel.css`. Check it in the running app first.

```
 ┌──────────────────────────────────────────────────────────────────┐
 │▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░│ ← 2 px countdown
 │ (m) Wisp asks                                                    │
 │ Click “Submit” in Safari?                                        │
 │ “Submit” sounds like it could submit something.                  │
 │ ┌──────────────────────────────────────────────────────────────┐ │
 │ │ preview, when there is one                                   │ │
 │ └──────────────────────────────────────────────────────────────┘ │
 │ 42 s                                       [ Decline ] [Approve] │
 └──────────────────────────────────────────────────────────────────┘
```

- Position: directly above the composer, same left and right margins (16 px), 8 px gap. Nothing else may sit between it and the composer.
- Border 1 px in `--hue-ask` at 55%; fill `--surface-1` over the same solid backing as the composer; radius 14 px; padding 16 px.
- "Wisp asks": mascot 20 px plus 12 px caption, `--ask-text`.
- The action: 17 px semibold, `--text-1`, wraps to at most three lines. This is the largest text on screen while the card is up.
- The reason: 13 px, `--text-2`, 4 px under the action.
- Preview: `--surface-0` fill, 8 px radius, 8 × 12 px padding, 13 px monospace for typed text, maximum height 96 px with scroll.
- Button row, 12 px above the bottom: seconds at the left (12 px tabular, `--text-2`, plus the key hint from spec 03), buttons at the right, 8 px apart, each 32 px tall and at least 88 px wide.
- The countdown bar is the top 2 px of the card, clipped by its radius, in `--hue-ask`.
- The desktop bubble uses the same order at a smaller size: action 14 px semibold, reason 12 px, buttons 28 px tall, width 300 px.

## Setup

Spec 04 defines this screen. Apply the system here: the three steps are rows in one card, not three separate pills as in `screens/01`; the chat header is not shown; the title is 22 px with the app icon at 48 px (64 px is more than the screen needs); "Check again" is a secondary button under the card, left-aligned with it.

## Settings

Today (`screens/07`): a ringed Back pill, a second "Settings" heading under it, group labels, and rows with a 32 px circle behind each icon and two-line descriptions.

Target:

- Top bar title "Settings", no Back button, no second heading.
- Content column 720 px maximum, 24 px side padding.
- Rows per Requirement 9: bare 20 px icon, title 14 px semibold, description 13 px on one line with an ellipsis, chevron at the right. Row height 52 px. Hairlines between rows of a group; 24 px between groups.
- Shorten descriptions so they fit one line at the default width (about 70 characters). The full text goes at the top of the page the row opens. Examples: "General: switches that apply to every agent." "AI app: which AI your agents use, and how much is left." "Approvals: when an agent waits for your OK." "Connections: other MCP tools your agents can use." "Assistant: offers and scheduled routines." "Voice: talk with your agents." "Local models: run private work on this Mac." "This Mac: permissions, data, and how to clear it."
- A Settings sub-page: top bar `[‹] General`. Its controls are rows too: label and help at the left, the control at the right, 44 px minimum.

## Agent profile

Today (`screens/03`): a 175 px hero card with the mascot and the name, then Color, "What Klip does", AI app and Model, each as a 17 px heading with a control and a help line.

Target:

```
 [‹] Klip
 ┌────────────────────────────────────────────────────────────────┐
 │ (mascot 56)  Klip                               [ Rename ]     │  72 px, no card
 │              On Claude Code · Asks before important steps      │
 └────────────────────────────────────────────────────────────────┘
 Color
 (●)(●)(●)(●)(●)(●)          ← 36 px swatches with the mascot, name as tooltip and below on select
 What Klip does
 ┌ textarea, 3 lines ─────────────────────────────────────────────┐
 Said to Klip before every task. It never changes what Klip may do.
 AI app            [ Default | Kiro | Claude Code | Codex | Local ]
 Model             [ Default | Fast | Smart | Smartest ]
 Approvals         [ Default | Important steps | Every step ]
 ▸ Advanced
```

- Header row on the canvas: mascot 56 px, name 17 px semibold, one caption line that summarizes its settings. 72 px tall, 16 px below the top bar.
- Section labels are 12 px section labels, not 17 px headings: these are form fields, not chapters.
- Color: six 44 px tiles in one row (mascot at 28 px), 8 px apart, with the name under each in 12 px. Selected: `--surface-3` and a 1.5 px accent border. Today's tiles are 95 px wide with five of six looking empty; the smaller tiles put the whole control in one glance.
- AI app, Model and Approvals: label at the left (140 px column), segmented control at the right, on one line when wide; stacked when narrow. Help text under the control, 13 px, one line.
- An unavailable segment (an AI app that is not installed): 45% opacity, not struck through, with "Not installed" as its tooltip and in its accessible name. Activating it explains how to install, as today.

## New agent

Today (`screens/04`): a hero card with a mascot and a title, then a two-column grid of tiles with uneven heights (two tiles carry an extra paragraph).

Target:

- Top bar `[‹] New agent`. Under it, one line of 13 px text: "Pick one to start. You can change its name, look and job later." No hero card.
- Grid: two columns when wide, one when narrow, 12 px gap. Each row of the grid has equal-height tiles (`grid-auto-rows: 1fr` per row, or `align-items: stretch`).
- Tile: card recipe, 16 px padding, a column: title 14 px semibold; description 13 px, `--text-2`, clamped to two lines; a spacer; meta line 12 px, `--text-3`, pinned to the bottom. The extra capability paragraph on Site Detective and Reading Notes moves into the meta line as "Only looks" (which is already there) and into the agent's profile.
- Hover: `--surface-2`. Focus: focus ring. Pressed: brightness 0.94. The tile is one button.
- "Blank" is last and uses a dashed 1 px border in `--line-strong` instead of a fill, so it reads as "empty".

## Routines

Today (`screens/05`): a description line, a "No routines yet." line, three starter tiles in a two-column grid with the third alone on a row, and a dim link.

Target, empty state:

- Top bar title "Routines"; a primary "New routine" button in the top bar's right tools once any routine exists.
- Centered column, 440 px: mascot 48 px, "No routines yet" at 17 px semibold, one 13 px line ("A routine is a saved task you run with one click."), then the three starters as rows in one card (icon, title, one-line description), the same pattern as the empty chat. Three rows fit a column; a 2 + 1 grid does not.
- "Open the routines folder in Finder" is a caption link under the card.

With routines: a list of rows (title, one-line summary, last run as a caption), each with a trailing "Run" small button and a "more" icon button for Edit, Schedule and Delete.

## Style

Today (`screens/06`): a 135 px hero card, a full-width two-segment control, and a five-column grid of 179 px tall tiles where locked items wrap to four lines.

Target:

- Header row on the canvas, 72 px: mascot 56 px wearing the current look, "1 of 30 unlocked" at 14 px semibold, and "Next: Crown. Have 5 agents (3 of 5)." at 13 px.
- Segmented control (Costumes, Hair): 200 px wide, left-aligned, not full width.
- Grid: `repeat(auto-fill, minmax(112px, 1fr))`, 12 px gap; five or six columns at the default width.
- Tile, 132 px tall: mascot preview 56 px centered at the top; name 13 px semibold, one line; then one of: "Wearing" (accent text), a lock icon plus a 12 px requirement on one line with an ellipsis, or nothing. A locked tile with a countable goal shows a 3 px progress bar along its bottom edge; the "0 of 5" text moves to the tooltip.
- Locked previews stay grey as today. The selected tile uses `--surface-3` and the accent border.

## Quick bar

Today (`screens/09`): 640 × 150 px with three rows: the input row; the agent picker with a lone "+" at the far right; and a footer with "Open chat" at the left and three key hints at the right.

Target: 640 px wide, two rows, 104 px tall at rest.

```
 ┌────────────────────────────────────────────────────────────────────┐
 │ (m)  Ask Klip, or give it a task                (＋) (🎤)   (↑)    │  56 px
 ├────────────────────────────────────────────────────────────────────┤
 │ [(m) Klip] (m) (m)                    ↵ send   esc close    (⤢)    │  40 px
 └────────────────────────────────────────────────────────────────────┘
```

- Input row: mascot 28 px at 16 px from the left; the text field at 17 px (the one place body text is larger, since this is a launcher); tools, mic and send at the right in the composer's order and sizes.
- Footer row: the agent picker at the left (the selected agent as a 28 px pill with its name, the others as 24 px mascots, shown only with two or more agents); key hints at the right in 12 px; the expand icon button (open chat) last.
- Divider between rows: 1 px `--line`.
- The drag handle at the top center stays, at 36 × 4 px.
- Replies and approvals expand the bar downward below the footer, as today; apply the message and approval rules above at the quick bar's width.
- Setup not finished: one row, "Klip needs a few things set up first." with a primary small button "Finish setup". No picker, no hints except Esc.

## Desktop overlay

Seen only at rest (one tucked agent). Specified from `Overlay.tsx` and `overlay.css`; confirm each on screen.

- **Caption** (what it is doing): a pill under the agent, 12 px semibold, opaque `--surface-float` equivalent for the overlay (the overlay keeps the opaque tokens from `tokens.css`), 1 px `--line-strong`, `--shadow-1`, padding 4 × 10 px, maximum width 280 px, one line with an ellipsis. A 6 px state dot at its left in the state hue.
- **Speech** (what it is saying): a bubble above or beside the agent, 13 px, maximum 280 px wide and three lines, same surface, radius 14 px. It never overlaps the caption; when the agent is within 200 px of the top, it goes below.
- **Approval bubble:** 300 px wide; the order and sizes from the approval card section. It stays fully on the agent's display with an 8 px margin (already implemented for the vertical axis; check the horizontal one).
- **Control pill and buttons:** top right of the work area, 16 px from each edge. Buttons first (Pause, Stop: 32 px tall, opaque, with labels), the pill to their left. One line of text plus one optional sub-line. This group must not move, resize or fade while a task runs.
- **Screen tint:** keep it faint. It should be visible as a frame at the display's edges, at most 6 px wide at 35% strength, never a full-screen wash that changes the colors of the user's work.
- **Agents at rest:** unchanged.

## States matrix

Every surface must have each of these designed, not left to defaults. Check each on screen.

| Surface | Empty | Loading | Error | Working | Disabled |
|---|---|---|---|---|---|
| Chat | Starting-point list | Three skeleton lines | Notice with "Try again" | Working line, plan, steps | Composer while setup is unfinished |
| Agent list | (always at least Klip) | One skeleton row | n/a | Dot in the state hue | "New agent" at five |
| Chat list | "No other chats" caption | Skeleton rows | n/a | n/a | n/a |
| Routines | Mascot, line, starter rows | Skeleton rows | "Couldn't read the routines folder" with the path | "Running" on the row | Run while the agent is busy |
| History (spec 01) | Mascot, line, "Go to chat" | Skeleton rows | "Couldn't load history" | n/a | n/a |
| Style | n/a | Tile skeletons | n/a | n/a | Locked tiles |
| Settings pages | n/a | Skeleton rows for usage and models | Inline message per control | Spinner in the control | Dimmed sub-settings with the reason |
| Quick bar | Placeholder | Spinner in send | Inline line under the input | Live reply | Setup unfinished |

## What was and was not seen

Seen on screen (dark, wide, fresh data): setup, empty chat, agent profile, New agent, Routines (empty), Style, Settings index, the tools menu, the quick bar during setup, and the overlay at rest.

Not seen, so specified from code and to be confirmed first: light appearance; the narrow panel; a chat with messages; a running task; the approval card and bubble; the control pill; captions and speech; the receipt and History (not built); Settings sub-pages; the editors.

## Testing

- **Contrast:** measure text on a screenshot of the inactive panel over a white and a black desktop, in both appearances. Record the ratios in `glass.css`.
- **Stability:** capture every view with the dev capture helper and compare the logo's and the navigation's bounding boxes; they must be identical across views.
- **Fit:** at 860 × 720 and at 360 × 520, the empty chat, the setup screen and the approval card show fully with no clipping.
- **Token test:** the hex-color test from spec 05 (Track C) keeps literals out.
- **Design checker:** run the project's design checker on each changed file when a group is finished, once.
- **Manual:** keyboard-only pass through every view; VoiceOver pass on the chat, the approval card and Settings; reduced motion on.
