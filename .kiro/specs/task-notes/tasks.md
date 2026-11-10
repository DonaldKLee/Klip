# Implementation Plan

Depends on `approval-preview` (the `preview` field). Do not commit.

- [x] 1. Pure logic
  - [x] 1.1 `shared/notes.ts` (`sanitizeNoteName`, `uniqueNoteName`, `noteLeaf`, caps) with property tests
    - _Requirements: 1.3, 1.4, 1.5, 1.6_
- [x] 2. Protocol and policy
  - [x] 2.1 `save` action, `detail` on the decision, `describeAction`, preview allowed for `save`
    - _Requirements: 1.1, 2.7_
  - [x] 2.2 Policy rules, context fields, limits; property tests; `FACTS`, README and site numbers
    - _Requirements: 2.1 to 2.6_
- [x] 3. Main process
  - [x] 3.1 `main/notes.ts` (`writeNote`) with the hostile-input temp-dir test
    - _Requirements: 1.2, 1.3, 1.7_
  - [x] 3.2 Controller wiring: skip the lease, write on allow, task counters, off-record refusal, chat message `note`
    - _Requirements: 1.8, 2.6, 3.3, 4.2_
  - [x] 3.3 IPC `openNote` and `revealNote` with schema
    - _Requirements: 3.2_
- [x] 4. ghost-hands
  - [x] 4.1 `Actuator.save_note`, server tool, `Decision.detail`, tests (including no-disk)
    - _Requirements: 1.1, 1.2_
  - [x] 4.2 `GHOST_TOOLS` and brief text
    - _Requirements: 4.3_
- [x] 5. UI
  - [x] 5.1 `NoteRow` in `Chat.tsx`; note card title and preview
    - _Requirements: 2.7, 3.1_
- [x] 6. Docs: D43 in the HLD; README sentence
  - _Requirements: 4.1_
- [x] 7. Checkpoint: typecheck, `npm test`, `uv run pytest` pass
