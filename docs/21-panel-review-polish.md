# Panel review and polish

Status: **built, uncommitted.** HLD decision: D69. A first-time-user review of the panel and quick bar, three rounds: review fixes, recommended changes and features, then fixes found by checking on screen. Typecheck clean; 976 tests pass (9 new). Related: `docs/17-actions.md` (the form editor), `docs/11-clippy-reborn.md`, `docs/13-existing-features-review.md`.

## 1. How it was checked

- Run from source with a separate data folder, so the installed Klip, its data and its macOS permissions were not touched. Clicked through and screenshotted after each step.
- The quick bar hides from screenshots and closes on blur on purpose. A temporary dev-only flag turned both off to view it; it was removed both times and `windows.ts` matches the original.
- After each round: typecheck, full tests, and the design checker on changed files.

**Seen on screen:** setup to chat, header and out-of-limit note, capability cards (both clicks), the tip, the whole Action form (typing, Add question, file view and back, unsaved-changes question, Save, Run now), Settings layout and navigation, profile wording, Voice and This Mac pages, the quick bar "/" menu with a saved action and filtering.

**Not seen:** ↑ recall in the quick bar (needs a sent task, which starts a real agent task); running a saved action; dark mode; the panel below 680 px; the working, approval and incognito screens.

## 2. Round 1: bugs and unclear screens (14)

| # | Problem | Fix | Where |
|---|---|---|---|
| 1 | Welcome screen opened scrolled to the bottom | An empty chat opens at the top | `Chat.tsx` |
| 2 | Routine switches always looked on (no `:checked` rule) | Added | `panel.css` |
| 3 | **Data loss:** the header back button in the Action and Routine editors skipped "unsaved changes?" | Removed; the editor's own Back asks first | `Panel.tsx` |
| 4 | Pages opened at the old scroll position | Every page opens at the top | `Panel.tsx` |
| 5 | No way back to chat on wide windows | Back arrow shown | `panel.css` |
| 6 | Chat **+** menu was four bare labels | One-line explanation each; Remote control shows On / Off / Needs permission; picking closes the menu | `Chat.tsx`, `SkillMenu.tsx` |
| 7 | Practice task offered twice | Duplicate hidden | `Chat.tsx` |
| 8 | On switches pale in light mode | New `--switch-on` colour | `panel.css`, `glass.css` |
| 9 | Chosen radio option hard to see | Stronger dot, highlighted row | `panel.css` |
| 10 | Assistant sub-settings looked live while Assistant was off | Dimmed, "These take effect once Assistant is on" | `Proactive.tsx` |
| 11 | Locked Style items wrapped badly, no progress | Lock inline, "0 of 25" | `Wardrobe.tsx` |
| 12 | "Show the folder" named no folder | "Open actions/routines folder in Finder" | `Actions.tsx`, `Routines.tsx` |
| 13 | Quick bar chip "Remote control x" read as dismiss | "Remote control **on** x" | `QuickBar.tsx` |
| 14 | One-option agent picker; cryptic voice hint | Picker only with 2+ agents; "speak, press again to send" | `QuickBar.tsx` |

## 3. Round 2: changes

### 3.1 Form-based action editor

Specified in `docs/17-actions.md` section 5. Pure conversion in `shared/action-form.ts`, UI in `renderer/panel/ActionForm.tsx`, 9 tests in `shared/action-form.test.ts`. The form writes the same file, so approval, the exact-text hash and every security point in that doc are unchanged. A file the form can't read opens as text with a reason.

### 3.2 Out of limit

When an agent's limit is used up (less than 1% left, `isOut` in `renderer/shared/agent.ts`), the header says **Out of Kiro limit** (amber dot), not "Ready · 0% of limit left". A note below gives the reset time and **Use … instead**, which switches to the set-up AI app with the most room (`roomyAlternative`: another installed app with no problem, at least 10% left, or one that reports no limit if none says it has room). The note shows only after setup. It is a fact from usage data, not a mood.

### 3.3 One place to edit an agent

Settings → Agent is **General**. It links to each agent's profile instead of repeating the profile's controls. Back and Esc from a profile opened in Settings return to Settings. Settings groups are "Agent settings" and "App", so "Agents" is not in the sidebar twice. On wide windows the Settings sections sit in the main sidebar (two columns, not three). Per the standing rule, each control says whether it is the default or one agent.

### 3.4 Wording

- "Bored" and "Napping" are removed from the header, agent tabs and screen-reader labels. The mood stays on the mascot's face.
- "Runs on" is **AI app**; template cards say "Smart **model**"; the action run box says **Agent**.
- "Same as Settings" is **Default (important steps)**; the AI app row shows **Default (Kiro)**.
- Welcome copy: "While it works, press Esc to take over."
- Long help is cut to one line with **Learn more** (Voice: Talk with Klip, Hey Klip; This Mac safety points, each title opens its details).
- "Give it a name (up to N characters)" reads the real number; the stop line no longer ends with a double full stop after a shortcut ending in "." (`remote-notice.ts`).
- Keyboard shortcuts row in General shows the user's ⌥Space shortcut.

### 3.5 New agents start with Remote control off (a default change)

`createGhost` in `controller.ts` sets `lookOnly` for an agent whose look was never used before (`isNew`); templates keep their own value or turn it on for new ones. Agents remembered from before keep what they had. The first task that needs clicks shows the D61 button, **Turn on Remote control and do it**, which also shows the first-use notice (D56). The practice task and the hero eval (`hero-eval.ts`, `docs/18-hero-eval.md`) turn it on themselves. Why: tenet 1 and 4, an agent that can act must have been allowed by the user, after seeing what it needs. Cost: one extra click on the first acting task. To undo, remove the `isNew` lines.

### 3.6 Features

- **First-open tip:** a dismissible "Tip: ⌥Space opens Klip from any app", saved in the panel's local storage once dismissed.
- **↑ in an empty quick bar** brings back the last 3 tasks of the target agent; ↓ goes forward; a footer hint "↑ last task" appears when there are any. Recall only fills the text box; sending is still the user's action.
- **Saved actions in the quick bar "/" menu,** after skills, tagged "Run action". Picking one runs it or opens its question box (same rules as the **+** menu in `docs/17-actions.md`). The chat message box "/" menu lists them too (added in November 2026; see section 6).
- **"What [agent] can do" card** in the empty chat: four rows (answer questions about your screen, do things in your apps, break down how something is built, watch and explain). Each switches to that tool or fills in an example; agents made from a template keep their own examples. No new power: it fills in or switches, it never sends.

## 4. Round 3: found on screen (10)

| # | Found | Fix |
|---|---|---|
| 1 | Header squeezed right, note above it | Old grid placement reset inside the new wrapper |
| 2 | Out-of-limit note covered the setup screen | Shows only after setup |
| 3 | Status dot green while out of limit | Amber dot and text |
| 4 | "up to 1 characters" | Real number; test updated |
| 5 | Blank form showed a red error before typing | Neutral hint until typing |
| 6 | Hidden "Try it" label squeezed the cards | Removed |
| 7 | "Agents" twice in the sidebar | Groups renamed |
| 8 | Back from a profile opened in Settings went to chat | Back and Esc return to Settings |
| 9 | Voice switches looked live while off; choppy "Learn more" under each point | Dimmed; titles open details |
| 10 | "...or ⌥⌘.." typo; form hard-cut at the footer | Fixed; soft fade |

## 5. Security and product check

- **Rules 1, 3, 4:** no change to the policy engine, bridge, secure-field handling or any input path. The form, recall, tip and cards only change what is shown or what a text box holds.
- **Fail closed (tenet 4):** the one default change (3.5) makes new agents more restricted, not less.
- **Approval and hashing** for actions are unchanged: the form produces file text, and Save/Approve act on that text.
- **Copy** follows the standing preference: short, plain, one line per item.

## 6. Open items

Closed in November 2026 (spec `ui-production-polish`, round 4 below):

1. ~~The practice card still shows when out of limit.~~ It shows only while the agent has room (`Chat.test.tsx`).
2. ~~Check the unchecked screens.~~ Every view was captured from the real app in dark and light at 860, 600 and 360 px, and the working, approval and setup states in the preview.
3. ~~Chat "/" menu for actions.~~ The owner chose skills and routines. The chat's "/" menu now lists approved routines after the skills, as the quick bar does. A routine that asks something opens its run box above the message box (`Chat.test.tsx`).
4. ~~Commit.~~ Done.

## 7. Round 4: spec 06, production polish

From `.kiro/specs/ui-production-polish/`, checked in the real Electron windows (`npx electron-vite dev --noSandbox` with `KIROGO_CAPTURE_*`):

- **System.**
  - The canvas is 98% opaque, with stronger secondary and tertiary text in both appearances.
  - `src/main/glass-contrast.test.ts` holds body text at 4.5:1 or better over a white or a black desktop, with every agent tint.
  - One set of control heights and five states lives in `controls.css`, along with shared `.card` and `.row` recipes and named type roles.
- **Shell.**
  - A 52 px top bar in every view.
  - Agents, chats and navigation are rows, not boxes, and Chat is the first place in the navigation.
  - Hide from desktop is the eye in the top bar.
  - Back appears only on sub-pages.
- **Chat.**
  - The header is one row, with a 40 px usage meter and an info button.
  - Only your messages are tinted. Notices are centred, with a hairline each side.
  - The empty chat is one list of starting points.
  - The send button has empty, ready and working states.
  - The tools menu is anchored and 320 px wide, with Remote control as a switch.
  - The approval card has a 2 px countdown. At 360 px its timer takes its own line and the buttons stay together.
- **Lists and pages.**
  - The Settings home is rows with one-line descriptions.
  - Profile, Style and New agent have compact headers. Template tiles are equal height, and Blank is dashed.
- **Quick bar.** Two rows: the tools are in the input row, and Open chat is in the footer. In the setup state it says what is missing.
- **Overlay.**
  - Captions, speech, the approval bubble and the pills sit on opaque surfaces.
  - The control pill's buttons are one group.
  - The bubble stays on screen near the screen edges.
- **Found and fixed while checking.**
  - The sidebar chat row overflowed.
  - Round 1 #12 had come back: the folder link said "Show the folder in Finder" again. It now names the folder: "Open the routines folder in Finder" or "Open the scheduled routines folder in Finder".
  - The approval card's buttons ran off the right edge at 360 px.
- **Tests.** `panel/regressions.test.tsx` now checks every item in rounds 1 and 3 that a test can see, and `src/main/control-states.test.ts` checks the CSS-only ones. `panel/a11y.test.tsx` checks names, roles and focus.
- **Not done here:** a VoiceOver pass, which needs a person at the Mac.
