# Requirements Document

## Introduction

Agents get only `Read`, `Glob` and `Grep` plus ghost-hands: no shell, no file writes (HLD D2). A Klip can study something but cannot hand the user a file. This spec adds `save_note`, which writes one Markdown or plain-text file into the current task's own folder and nowhere else.

This changes a documented property ("agents never write files"), so it needs a numbered decision (D43) in `docs/02-high-level-design.md`. The write happens in Klip's main process, behind the policy engine, not in the agent CLI and not in ghost-hands. The agent CLI's own tools stay read-only (D2).

## Glossary

- **Task folder**: `<userData>/workspace/<helper id>/notes/<task id>/`. One per task, created on first save, mode 0700.
- **Note**: a Markdown (`.md`) or plain-text (`.txt`) file written by `save_note`.

## Requirements

### Requirement 1: Writing a note

**User Story:** As a user, I want Klip to leave me a file with what it found, so that I keep the result after the chat is gone.

#### Acceptance Criteria

1. THE `save_note` tool SHALL take a title, the text, and a format (`md` or `txt`), and SHALL write one file in the current task's folder.
2. THE write SHALL be done by the main process after an `allow` decision for that request id. ghost-hands SHALL NOT touch the file system.
3. THE System SHALL never write outside the task folder: not through `..`, absolute paths, separators, NUL, symlinks, or a name that collides with an existing file.
4. THE file name SHALL be derived from the title: letters, digits, space, dot, dash and underscore only, no leading dot, at most 60 characters before the extension, extension forced to the chosen format, and a numeric suffix if the name exists.
5. THE text SHALL be at most 64 KiB (UTF-8 bytes). A larger note is refused with a message naming the cap.
6. A task SHALL save at most 5 notes.
7. THE file SHALL be created with mode 0600, exclusively (it fails rather than overwrites).
8. Notes SHALL NOT be saved from off-the-record tasks, and the tool SHALL return an error in that case.

### Requirement 2: Policy

**User Story:** As a user, I want to approve the first file a task writes, and not be asked again for that task, so that saving several notes does not bury me in prompts.

#### Acceptance Criteria

1. THE policy SHALL ask for the first note in each task (rule `save_first`), whatever the approval mode, except that Full access allows it.
2. WHEN the user approved the first note, THE policy SHALL allow later notes in the same task (rule `save`).
3. WHEN the first note was declined or expired, THE next note SHALL ask again.
4. THE policy SHALL deny a note over the size cap, over the count cap, or with no task running (`no_task`).
5. A look-only task SHALL be allowed to save notes, because a note touches nothing on the desktop.
6. A note SHALL NOT need the desktop lease and SHALL NOT take it.
7. THE approval card SHALL show the file name, the format and the size, and the first lines of the note (Requirement 4 of `approval-preview` applies: plain text, truncated, "Show all").

### Requirement 3: The chat shows the file

**User Story:** As a user, I want to open the saved file from the chat, so that I do not hunt for it in Finder.

#### Acceptance Criteria

1. WHEN a note is saved, THE chat SHALL show a file row with the name, size, "Open" and "Reveal in Finder".
2. "Open" and "Reveal in Finder" SHALL work only for files inside the task folder tree. The main process SHALL rebuild the path from the helper id, task id and file name, and SHALL NOT trust a path sent by a renderer.
3. THE row SHALL survive a restart (saved with the chat message).

### Requirement 4: Docs and trust

**User Story:** As a user, I want the docs and audit log to match what agents can write, so that I can trust the claim that notes are the only files.

#### Acceptance Criteria

1. THE HLD SHALL record D43 in the same change. The README's "what agents can do" text SHALL say that notes are the only files an agent writes.
2. THE audit log SHALL record the file name and byte count, never the text.
3. THE agent brief SHALL tell the agent that `save_note` is the only way to give the user a file.
