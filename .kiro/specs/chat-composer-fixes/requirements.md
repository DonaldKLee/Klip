# chat-composer-fixes: requirements

## Introduction

Six small problems in the chat, each confirmed by reading `Chat.tsx` and `Panel.tsx`. None changes what an agent may do. The visual language stays: warm glass, per-agent tint, tokens from `renderer/styles/tokens.css`. No new colors, fonts or dependencies.

## Glossary

- **Composer**: the message box at the bottom of the chat (`form.composer`, `#task-input`).
- **Draft**: text typed into the composer and not sent.
- **Out of limit**: the agent's CLI has under 1% of its usage limit left (`isOut` in `renderer/shared/agent.ts`).

## Requirements

### Requirement 1: The send error says what went wrong

**User Story:** As a user, I want the error under the composer to match the problem, so that I fix the right thing.

Today the `catch` in `send()` always sets "Couldn't read one of the files. Remove it and try again.", even when no file is attached and `sendPrompt` itself failed.

#### Acceptance Criteria

1. WHEN reading an attachment fails (`att.payload()` rejects), THE composer SHALL show "Couldn't read one of the files. Remove it and try again."
2. WHEN `sendPrompt` rejects, THE composer SHALL show "Couldn't send that. Try again." and SHALL keep the draft and the attachments.
3. WHEN a send fails for either reason, THE draft SHALL NOT be cleared.
4. THE error SHALL clear when the user edits the draft, changes the attachments, or sends successfully.

### Requirement 2: Drafts survive a restart

**User Story:** As a user, I want a half-typed task to still be there after I quit Klip, so that I do not retype it.

#### Acceptance Criteria

1. WHEN the draft changes, THE panel SHALL save it for that agent and chat within 500 ms.
2. WHEN the panel loads a chat, THE composer SHALL start with the saved draft for that chat.
3. WHEN a message is sent, THE saved draft for that chat SHALL be removed.
4. THE panel SHALL keep at most 20 saved drafts, dropping the least recently changed first, and each SHALL be at most 4,000 characters.
5. WHEN a chat or an agent is deleted, its saved draft SHALL be removed the next time drafts are read.
6. Drafts SHALL NOT be saved for an incognito run.
7. IF storage is unavailable, THEN the composer SHALL work as it does today, in memory only, with no error shown.
8. Attachments SHALL NOT be saved with a draft.

### Requirement 3: The practice card hides when it can't work

**User Story:** As a new user, I want the first thing I click to work, so that my first try is not an error.

#### Acceptance Criteria

1. WHEN the selected agent is out of limit, THE empty chat SHALL NOT show the practice card.
2. WHEN the agent is out of limit AND another set-up agent app has room (`roomyAlternative`), THE existing out-of-limit note SHALL remain the only prompt. No second card.
3. WHEN the agent is no longer out of limit, THE practice card SHALL show again if it is still `offered`.

### Requirement 4: Actions on the user's own message

**User Story:** As a user, I want to copy or fix a message I sent, so that a typo does not mean retyping the task.

#### Acceptance Criteria

1. WHEN the pointer is over a sent message OR the message has keyboard focus, THE chat SHALL show two actions under it: Copy and Edit.
2. WHEN Copy is activated, THE message text SHALL be copied and the button SHALL say "Copied" for 2 seconds.
3. WHEN Edit is activated, THE composer SHALL be filled with that message's text, focused, with the cursor at the end. Nothing is sent.
4. IF the composer already holds a draft, THEN Edit SHALL ask "Replace what you've typed?" with Replace and Cancel before replacing it.
5. WHILE a task is running, Edit SHALL still fill the composer; sending then queues the text as a next step, as it does today.
6. Edit SHALL NOT delete or change the earlier message or the agent's replies. (Rewriting history is out of scope.)
7. THE actions SHALL be reachable by keyboard: each sent message is one tab stop, and its actions follow it in tab order.

### Requirement 5: One polite announcement per reply

**User Story:** As a screen reader user, I want to hear a reply once when it is finished, so that I am not read every streamed word.

#### Acceptance Criteria

1. THE chat list SHALL NOT be a live region.
2. WHEN a reply finishes streaming, THE panel SHALL announce "{agent} replied" followed by the first 200 characters of the reply as plain text, through one visually hidden `aria-live="polite"` region.
3. WHEN a system notice is added (a stop, a denial, a receipt), THE same region SHALL announce its text.
4. WHILE a reply is streaming, nothing SHALL be announced except the existing status in the chat header.
5. THE approval card SHALL keep `role="alertdialog"` and its own announcement.

### Requirement 6: Closing an agent asks clearly

**User Story:** As a user, I want closing an agent to ask me in a way I can't miss, so that I do not lose its chats by accident or by not hearing the question.

#### Acceptance Criteria

1. WHEN Close is activated on an agent tab, THE panel SHALL show an inline confirm in the tab's place with the text from `closeConfirmText(chats)` and two buttons, Cancel and Close agent.
2. THE confirm SHALL move focus to Cancel and SHALL be announced (`role="alertdialog"`, labelled by its text).
3. THE confirm SHALL stay until answered, Esc is pressed (Cancel), or another agent is selected. It SHALL NOT time out.
4. Esc while the confirm is open SHALL cancel it and SHALL NOT hide the panel.
