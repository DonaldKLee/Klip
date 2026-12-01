# quick-bar-fresh-chat: design

## Overview

Make "fresh" an explicit property of the first message sent after the bar opens, carried to main as a send option, instead of relying on the bar-open path to have created a chat. Add a small pure classifier for screen questions.

## Root cause

- `toggleQuickBar` calls `newChat`, but `dictateShortcut` does not. Two shortcuts open the same bar with different context.
- `newChat` is a no-op while `s.task` is set, by design (a running task's chat must stay put). The bar then has no way to say "this one is new", so `sendPrompt` queues it into `s.queued`, and the queued message runs in the old chat.
- The screen-question regex in `QuickBar.tsx` only sets `data-suggest` on the + button.

## Bug condition

```
isBugCondition(open, send) :=
  open.via = 'dictate'                                   -- 1.1
  ∨ agent.working at send ∧ send.isFirstOfOpen           -- 1.2
  ∨ send.mode = 'task' ∧ asksAboutScreen(send.text)      -- 1.3
```

## Fix

### Shared: `app/src/shared/screen-intent.ts` (new, pure)

```ts
/** True for a question that can only be answered by looking at the screen. */
export function asksAboutScreen(text: string): boolean
```

Rules, case-insensitive, on the trimmed text up to 300 characters:

- Positive patterns: "how do I (do|fix|use|change|get|turn|make|undo|set) this|that|it", "what did I do wrong", "what am I doing wrong", "what's wrong (here|with this|with it)", "why (isn't|doesn't|won't|can't|is not|does not) (this|it) work", "what (is|does|'s) (this|that)( mean| say| do)?", "explain (this|what I'm looking at)", "is this right", "what (should|do) I (click|press|do) (here|next|now)", "where do I click", "on (my|the) screen", "I'm looking at", "what am I looking at".
- Never true when the text contains a path (`/`, `~/`), a URL, or an imperative file verb ("rename", "move", "delete", "copy", "save", "create", "write", "send", "email") before the pattern. Those are tasks that happen to say "this".

Property test (fast-check): any string built from a positive phrase plus neutral words is true; any string with no positive phrase is false; adding a path to a positive question makes it false.

### IPC: `PromptOptions.fresh?: boolean`

Documented as "the first message of a fresh quick bar open: it starts a new chat". Validated in main as `o.fresh === true`.

### Main: `controller.ts`

- `dictateShortcut`: when it shows the bar, call `this.newChat(this.selectedId)` first, exactly like `toggleQuickBar`. Factor both into `openQuickBarFresh(listen: boolean)`.
- `sendPrompt`, before the queue check:
  - `fresh` and no task running: `this.newChat(s.id)` (a no-op when the chat is empty, which it is after a fresh open).
  - `fresh` and a task running: push `{ text, options }` to `s.queued` unchanged. When it is dequeued in `endTask`, `sendPrompt` sees `fresh` with no task and makes the new chat then.
  - The D82 question path runs first and ignores `fresh` (3.2).

### Renderer: `QuickBar.tsx`

- `freshRef = useRef(false)`: set true in `onQuickBarShown`, cleared after the first successful send.
- In `sendRef.current`: `const fresh = freshRef.current && !target.question`. Pass `fresh` in the options.
- Auto glance: `const auto = fresh && mode === 'task' && att.files.length === 0 && !missingPermissions(snap).length && asksAboutScreen(t)`. Send with `glance: true` when `auto`. Look mode's own path (chat opens after the screen is read) then applies as if the user had picked it.
- Placeholder when `busy && freshRef.current`: "`{name}` is finishing a task. This starts a new chat after it". The existing `suggestScreen` uses `asksAboutScreen` instead of its own regex.

After the policy audit, the auto glance also sends `autoGlance: true`. Main stores it on the task, and `action-gate.ts` does not treat such a glance as consent to an image, so the first image asks as D70 requires.

`freshRef` is a ref, not state, so the placeholder reads a `fresh` state mirror (`useState`) set at the same two points.

## Correctness properties

- **Fix checking (P1)**: after a fresh open by either shortcut, the first message is never appended to a chat that already had messages before the open.
- **Fix checking (P2)**: `asksAboutScreen` holds for the reported phrasings: "how do I do this?", "what did I do wrong?".
- **Preservation (P3)**: a non-fresh send while a task runs is queued into the same chat; the second message of an open bar goes to the same chat as the first.

P1 and P3 are controller tests with a fake backend (`controller.test.ts` already builds one). P2 is in `screen-intent.test.ts`.

## Manual check

1. Ask "what's 2+2" with ⌥Space. Close. ⌥Space, ask "what did I just ask?". It doesn't know.
2. Ask something long; while it works, ⌥Space and ask something else. The placeholder says it starts a new chat. When the first ends, the second runs in a new chat.
3. With an error on screen, ⌥Space, "what did I do wrong?". The chat shows "About my screen: …" and the answer is about the screen.
4. "rename this file to notes.txt" stays a task.
