# Design Document

## Overview

`save_note` lets an agent hand the user a Markdown or text file. ghost-hands validates the request and never touches the disk. Klip's main process writes the file into that task's own folder after a policy decision (ask the first time in a task). The CLI's own write tools stay off (D2). Pure naming and path rules live in `shared/notes.ts`; the effects live in `main/notes.ts`.

## Architecture

```
save_note(title, text, format)   (ghost-hands: validate, no file access)
  -> action.request { action: {kind:'save', name, format, bytes}, preview: text }
  -> Controller.onRequest: evaluate -> allow | ask -> allow
  -> allow: main writes the file (shared/notes.ts resolveNotePath + fs 'wx')
  -> action.decision { decision:'allow', reason:'', detail:'<final file name>' }   (new optional field)
  -> ghost-hands: bridge.result(rid, true, "saved <name>") -> tool returns the name
  -> main: onResult adds a chat file row
```

If the write fails, main answers `deny` with the reason ("Couldn't save: …"). No file is left half-written (write to the open `wx` descriptor, remove on error).

## Components and Interfaces

### Protocol

- `Action` gains `{ kind: 'save'; app: null; name: string; format: 'md' | 'txt'; bytes: number }`. `name` is the requested title (max 120 chars, any characters, since it is sanitized in main). `bytes` is an int in [1, 65536]. The text travels in the `preview` field introduced by `approval-preview` (generalised: allowed for `type` and `save`); main keeps it in memory for the write and for the card, and drops it afterwards.
- `parseInbound` for `action.decision` is outbound only; add `detail?: string` to `OutboundMessage` `action.decision`.
- `describeAction`: `Save a note “Build brief”`.

### Pure logic (`shared/notes.ts`, new, no Node imports)

```ts
export const MAX_NOTE_BYTES = 64 * 1024
export const MAX_NOTES_PER_TASK = 5
export function sanitizeNoteName(title: string, format: 'md' | 'txt'): string      // always a safe leaf name
export function uniqueNoteName(name: string, existing: ReadonlySet<string>): string
export function noteLeaf(taskDir: string, name: string): string | null            // join, then verify containment lexically
```

`noteLeaf` returns `taskDir + '/' + name` only when `name` is a plain leaf (no separator, not `.` or `..`, no NUL) and the joined path starts with `taskDir + '/'`; otherwise `null`.

The Node side (`main/notes.ts`) adds the effects: `mkdir -p` the task folder (0700), `realpath` the folder and check it is inside `realpath(workspace)`, `open(path, 'wx', 0o600)` (fails on an existing file and, with `O_NOFOLLOW`, on a symlink), write, close. A `lstat` on the folder rejects a symlinked task folder.

### Policy (`shared/policy.ts`)

- `limits.maxNotesPerTask = 5`, `limits.maxNoteBytes = 65536`.
- `PolicyContext` gains `notesThisTask: number` and `notesApproved: boolean` (true after the first note was approved and saved in this task).
- `evaluate` handles `save` before the desktop checks (no lease, no `desktopBusy`, no blocked apps since `app` is null) but after `no_task`:
  - bytes over cap: `deny('limit_note_size')`; count at cap: `deny('limit_notes')`.
  - not approved yet: `ask('save_first', 'Klip wants to save a file for you.')` (not firm, so Full access allows it as `run_free:save_first`).
  - approved: `allow('save')`.
- `ask_every` mode: `allow` becomes `ask` as for any action, so every note asks there (the user said every step).
- `observeOnly` lets `save` through.
- `isReadOnly` does not include `save`.

### Main process

- `Task` gains `notesSaved: number` and `notesApproved: boolean`. `onRequest` passes them to `evaluate`; it skips `takeDesktop` for `save`.
- After `allow`/approval, `onRequest` calls `writeNote(...)`. On success it sets `task.notesApproved = true`, `task.notesSaved += 1`, records the item as `running`, and returns `{decision:'allow', reason:'', detail: name}`.
- `onResult` for a `save` item adds a chat message with `note: { taskId, name, bytes }` (new optional field on `ChatMessage`, stored with the message JSON; check `store.ts` schema when implementing). The activity item's `summary` is `saved <name> (<n> bytes)`.
- IPC `openNote(sessionId, taskId, name)` and `revealNote(...)`: schema-validated strings; main rebuilds the path with `noteLeaf` under the helper's notes dir, checks the file exists, then calls `shell.openPath` or `shell.showItemInFolder`. `.md` and `.txt` only.
- Off-record tasks: `save` is denied in `onRequest` with the reason "Notes aren't saved from incognito tasks." (rule `note_off_record`; context field `offRecord`).

### ghost-hands

- `server.py`: `save_note(title: str, text: str, format: str = "md")`. `Actuator.save_note` checks types, non-empty, UTF-8 size ≤ 64 KiB, format, then `_decide({"kind":"save", ...}, preview=text)`. On allow it reports `bridge.result(rid, True, ...)` using the `detail` name returned by the decision. `Decision` gains `detail`. It never calls `open()`; `test_no_disk.py` is extended to prove it.
- `GHOST_TOOLS` gets `save_note`; the brief gets the sentence from Requirement 4.3.

### UI

- `Chat.tsx`: `NoteRow` below the message (like attachment chips): file icon, name, size, "Open" and "Reveal in Finder" buttons calling the new IPC.
- Approval cards: reuse `ApprovalPreview` for the note text; the title says "Save a note “Build brief” (2.1 KB)?".

### Decision D43

"Agents write one kind of file. Before: the agent CLI's tools were read-only and agents wrote nothing. Now: `save_note` lets an agent hand the user a Markdown or text file, written by Klip's main process into that task's own folder after a policy decision (ask the first time in a task). The CLI's own write tools stay off (D2). Two-way."

## Data Models

```ts
// Action (shared/protocol.ts)
{ kind: 'save'; app: null; name: string; format: 'md' | 'txt'; bytes: number }   // bytes 1..65536

// OutboundMessage action.decision
{ detail?: string }   // final file name on allow

// ChatMessage
{ note?: { taskId: string; name: string; bytes: number } }

// Task / PolicyContext
{ notesSaved: number; notesApproved: boolean; offRecord: boolean }
limits: { maxNotesPerTask: 5, maxNoteBytes: 65536 }
```
The note text travels in the `preview` field from `approval-preview`, is held in memory for the write and the card, and is dropped afterwards.

## Error Handling

- A failed write answers `deny` with "Couldn't save: …". No half-written file is left: the open `wx` descriptor is removed on error.
- Over the size cap or the per-task count denies with `limit_note_size` or `limit_notes`.
- An off-record task denies with `note_off_record`: "Notes aren't saved from incognito tasks."
- A hostile title (`../../x`, `/etc/passwd`, NUL, a symlink at the target or on the task folder) is sanitized or refused and never writes outside the task folder.
- Bad types, empty text, oversize text or an unknown format are refused in ghost-hands without a bridge request.

## Testing Strategy

- Property (fast-check, `notes.test.ts`): for any title string and format, `sanitizeNoteName` returns a leaf with only allowed characters, no leading dot, length ≤ `MAX_NOTE_NAME_CHARS` (60), correct extension; `noteLeaf(dir, anyName)` is `null` or starts with `dir + '/'` and has no `..` segment; `uniqueNoteName` never returns a name in `existing`.
- Node test (`main/notes.test.ts`, temp dir): a write with hostile titles (`../../x`, `/etc/passwd`, `a\0b`, a symlink at the target, a symlinked task folder) leaves the directory tree outside the task folder unchanged and never overwrites.
- Policy property: first note asks in `ask_risky`, allows in `run_free`; after approval allows; over cap denies; no lease needed; `desktopBusy` doesn't deny a save; off-record denies.
- Python: `save_note` sends the right request and preview, makes no file, refuses oversize and bad formats without a request.

## Out of Scope

- Agents writing any other kind of file.
- Editing or deleting notes from the agent.
- Formats other than Markdown and plain text.
