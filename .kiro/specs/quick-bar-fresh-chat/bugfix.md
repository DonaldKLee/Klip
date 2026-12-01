# quick-bar-fresh-chat: bugfix requirements

## Introduction

⌥Space is meant to be "ask something new from anywhere". Today a question asked that way can land in the previous conversation, so the agent answers with the last question's context. And a question that is plainly about the screen ("how do I do this?", "what did I do wrong?") is sent as an ordinary task, so the agent answers blind instead of looking.

Reported: "When I press option + space to ask a new question, it uses context from the previous question. I need it to open a completely new chat with new context. If it's like how do I do this or what did I do wrong? Should be obvious to look at the screen, run that tool."

## Glossary

- **Quick bar**: `renderer/quickbar/QuickBar.tsx`, opened by the quick bar shortcut (⌥Space) or the dictation shortcut.
- **Fresh open**: one press of a quick bar or dictation shortcut that shows the bar.
- **New chat**: a new `ChatRecord` for the agent (`Controller.newChat`), whose CLI conversation starts empty (`attachChat` resets the backend when the chat id changes).
- **Glance**: "About my screen", a look-only task that calls `observe_screen` once and answers.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN the bar is opened with the dictation shortcut (or with ⌥Space while "voice first" is on), THEN `dictateShortcut` shows the bar without calling `newChat`, and the question continues the previous chat.

1.2 WHEN the bar is opened while the selected agent is still working on the previous question, THEN `newChat` returns early (`s.task` is set), and the new question is queued as a next step of that task, in the same chat, with all of its context.

1.3 WHEN the user asks a question that refers to what is on screen ("how do I do this", "what did I do wrong", "why isn't this working", "what does this mean"), THEN the bar sends it as a plain task. The only hint is a dot on the + button, so the agent answers without seeing the screen.

### Expected Behavior (Correct)

2.1 WHEN the bar is shown by any shortcut, THEN the system SHALL start a new chat for the selected agent before the first message, unless the current chat is still empty.

2.2 WHEN the first message of a fresh open is sent while the agent is working, THEN the system SHALL queue it as the first message of a new chat that starts when the running task ends, and SHALL NOT add it to the running task's chat.

2.3 WHILE the agent is working after a fresh open, THEN the bar's placeholder SHALL say that the message starts a new chat after the current task, not that it adds a next step.

2.4 WHEN the first message of a fresh open is in task mode, has no attachments, and asks about the screen (`asksAboutScreen` is true), AND screen recording is allowed, THEN the bar SHALL send it as a glance.

2.4a WHEN Klip turns a question into a glance by itself, THEN the first image in that task SHALL still ask for approval (D70), because the user didn't pick About my screen. (Added after the policy audit.)

2.5 `asksAboutScreen` SHALL be a pure function in `app/src/shared` that is true only for questions that need the screen to be answered, and false for tasks that only mention "this" or "here" in passing ("rename this file to notes.txt", "put it here: ~/Desktop").

### Unchanged Behavior (Regression Prevention)

3.1 WHEN the user sends a second message in the same open bar, THEN the system SHALL CONTINUE TO send it to the same chat (a follow-up keeps its context).

3.2 WHEN the bar is opened while the agent waits on a question it asked (D82), THEN what the user types SHALL CONTINUE TO answer that question in its own chat.

3.3 WHEN the user sends from the panel's composer while a task runs, THEN it SHALL CONTINUE TO queue as a next step in the same chat.

3.4 WHEN the user picks a mode by hand (glance, study, crew, break down), THEN the bar SHALL CONTINUE TO send in that mode; automatic glance applies only to task mode.

3.5 WHEN screen recording is not allowed, THEN a screen question SHALL CONTINUE TO go as a task, and SHALL NOT open System Settings by itself.

3.6 Opening and closing the bar without sending SHALL CONTINUE TO leave no blank chats behind (an empty chat is reused).
