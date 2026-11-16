# ui-production-polish: tasks

Run `cd app && npm run typecheck && npm test` at each checkpoint. Capture before and after screenshots of every view for each group (`KIROGO_CAPTURE_DIR`, `KIROGO_CAPTURE_CLICKS`, `KIROGO_CAPTURE_THEME`, `KIROGO_CAPTURE_WIDTH`; use a short `KIROGO_USER_DATA` path such as `/tmp/klip-ui`, because a long one makes the bridge socket path too long and the app fails to start).

- [ ] 0. Baseline
  - [ ] 0.1 Capture every view in dark and light, wide and narrow, with a fresh data folder and with a seeded chat
  - [ ] 0.2 Capture the states not seen for this spec (running task, approval card and bubble, control pill, captions); note anything that differs from what this spec assumes
- [ ] 1. The system
  - [ ] 1.1 `glass.css`: radii, canvas opacity, line and text tokens; measure contrast for the inactive window and record it
    - _Requirements: 1.3, 2.1, 2.2, 2.3_
  - [ ] 1.2 Shared `.card` and `.row` recipes; control heights and the five states for buttons, icon buttons, inputs, segmented controls and switches in `controls.css`
    - _Requirements: 1.4, 1.5, 13.5, 13.6_
  - [ ] 1.3 Type roles: page title, display, section label, body, small, caption; heading font only at 17 and 22 px
    - _Requirements: 13.1, 13.2_
  - [ ] 1.4 Checkpoint: every view still renders; compare captures
- [ ] 2. Shell
  - [ ] 2.1 Two-row grid with a 52 px top bar; logo and title on one baseline; divider between sidebar and content
    - _Requirements: 3.1, 3.2, 3.4_
  - [ ] 2.2 Agent rows, chat rows and navigation as rows; remove the boxed groups; Chat as a destination; eye button to the top bar; dot for "New"
    - _Requirements: 3.4, 3.5, 3.6, 9.1_
  - [ ] 2.3 Back as an icon button on sub-pages only
    - _Requirements: 3.3_
  - [ ] 2.4 Narrow layout pass
  - [ ] 2.5 Checkpoint: the logo and navigation boxes are identical across views
- [ ] 3. Chat
  - [ ] 3.1 Chat header as one row; status and color rules; meter; hidden during setup
    - _Requirements: 4.1 to 4.5_
  - [x] 3.2 Empty chat as one starting-point list; practice as the first row; tip under the composer
    - _Requirements: 5.1 to 5.6_
  - [ ] 3.3 Messages: reply column, tinted user bubble, centered notices, activity style, spacing
    - _Requirements: 6.1 to 6.5_
  - [ ] 3.4 Composer: sizes, send states, mode chip row, hint line, solid backing
    - _Requirements: 7.1 to 7.4, 7.6_
  - [ ] 3.5 Tools menu: anchored, 320 px, switch for Remote control
    - _Requirements: 7.5_
  - [ ] 3.6 Approval card layout and the 2 px countdown
    - _Requirements: 8.1 to 8.5_
  - [ ] 3.7 Checkpoint: fit at 860 × 720 and 360 × 520
- [ ] 4. Lists and settings
  - [ ] 4.1 Settings index and sub-pages as rows; shortened descriptions; no second heading
    - _Requirements: 9.1 to 9.5_
  - [ ] 4.2 Routines empty state and list
    - _Requirements: 9.1_
- [ ] 5. Profile, Style, New agent
  - [ ] 5.1 Profile header row, compact color tiles, labeled segmented rows, unavailable option style
    - _Requirements: 10.1, 10.2, 10.3_
  - [ ] 5.2 Style header row, grid and tile, progress bar
    - _Requirements: 10.1, 10.4, 10.5_
  - [ ] 5.3 New agent without a hero; equal-height tiles; dashed Blank
    - _Requirements: 10.4, 10.6_
- [ ] 6. Quick bar
  - [ ] 6.1 Two rows; tools in the input row; open chat in the footer; setup state
    - _Requirements: 11.1 to 11.5, 2.4_
- [ ] 7. Overlay
  - [ ] 7.1 Opaque surfaces and contrast for caption, speech, bubble, pills; sizes and limits
    - _Requirements: 12.1, 12.4_
  - [ ] 7.2 Approval bubble order and sizes; control group position
    - _Requirements: 12.2, 12.3_
  - [ ] 7.3 Check every overlay state on screen over a white and a black window
    - _Requirements: 12.5_
- [ ] 8. Final checkpoint: typecheck, `npm test`, `ui-words.test.ts` and `docs-facts.test.ts` pass; full capture set in both appearances; keyboard and VoiceOver passes; update `docs/21-panel-review-polish.md` with what changed

Status: mostly not started. Built from this spec: the chat header is hidden during setup (4.4), the approval card's mascot is 28 px (8.5), and the setup and History screens follow its row and card rules. A dev preview now exists for the work that is left: `cd app && npm run preview:ui`, then open `http://127.0.0.1:5199/panel.html#preview/<scene>` in Chrome (scenes: chat, empty, approval, waiting, setup-ai, setup-signin, setup-tools, setup-failed, setup-data, finale, history, receipt). Headless Chrome screenshots of those scenes can stand in for `KIROGO_CAPTURE_*`, which needs Electron. Not measurable there: the inactive-window contrast (2.1, 2.2) and the overlay (group 7), which need the real windows.

Update: 3.2 is built (screens `empty` at 900 × 720 and 640 × 720: the practice task is the first row, marked Start here with a small Skip; the four "can do" items are one column of rows; the whole list fits above the composer). The quick-bar tip still sits inside the empty state, not under the composer (5.6).

Update 2: 3.1 and 3.3 are built and seen at 900 × 720 and 640 × 720. The chat header is one 44 px row on the canvas (mascot, name, status, battery and percentage, chevron); under 10% left the dot is amber and the words say "Running low"; the full sentence stays in the hover card. Messages: your messages are the only tinted fill, replies are plain text at most 68 characters wide, notices are small and centered, Copy and Read aloud stay under the newest reply. Not done in 3.1: the 40 px meter bar and the separate info button (the old battery icon and the chevron stay). Not done in 3.3: hairlines beside notices, and the done-step check and dot in the live step list. The shell (group 2: the 52 px top bar grid, rows instead of boxed groups, Back only on sub-pages, Hide from desktop moved to the top bar) is not started; it moves `Panel.tsx`'s layout and needs its own pass.

Update 3: group 2 (the shell, wide panel) is built and seen at 900 × 720 in the chat, History and Style views (`panel/styles/11-shell.css`, `Panel.tsx`). The top bar is 52 px in every view, so the logo and the first row no longer move; the title starts at the content column; top-level views show a title with no Back button (Back stays on sub-pages and in the narrow layout); Chat is the first place in the navigation; "Hide from desktop" is the eye at the top right; the agent list is rows with no box, chats are one line with the time at the right; the current place and the current agent share one fill; a hairline separates the sidebar; "New" on Style is a dot. Not done: the narrow layout pass (2.4) was not looked at, the 20 px card radius in `glass.css` is still there (1.3), and "Esc" in a top-level view still goes to Chat. In the screenshots the Chat row looks filled in other views because the capture catches its colour transition; the DOM marks only the current place.

Update 4: built and seen at 900 × 720 and 640 × 720: the card radius now follows the tokens (8 and 14 px; the 10 and 20 px override in `glass.css` is gone, 1.3), the Settings home is bare-icon rows with one line of description and no second heading (9), the profile, Style and New agent pages use a compact header instead of a hero card, template tiles are equal height with the meta line at the bottom, Blank is dashed (10), the approval card has a 2 px countdown along its top edge, a larger action line and 32 px buttons (8), notices have a hairline each side, and the shortcut tip is a hint line under the message box (5.6). Not done, and not checkable without the real windows: inactive-window contrast (2), the quick bar (11), the overlay (12), and the type and spacing audit (13). Not done in the chat header: the 40 px meter bar and the separate info button.
