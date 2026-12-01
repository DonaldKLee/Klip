# sent-image-preview: tasks

- [x] 1. ghost-hands
  - [x] 1.1 `core/thumbnail.py` with a Hypothesis property for size and dimensions
    - _Requirements: 1.2, 4.1_
  - [x] 1.2 `observe()` sends `action.image` for an allowed image look; failures never delay the result
    - _Requirements: 1.1, 4.2, 4.4_
- [x] 2. Bridge
  - [x] 2.1 `action.image` in `protocol.ts` with strict parsing and a property
    - _Requirements: 4.1_
- [x] 3. Main
  - [x] 3.1 `sent-images.ts`: memory only, 30 minutes, 20 at most, one expiry timer; fast-check property
    - _Requirements: 2.1, 2.2, 2.3_
  - [x] 3.2 `task.imageLooks`: accept only request IDs allowed as image looks, once; drop on delete chat, delete agent, clear history, wipe, Screen Recording lost; none off the record
    - _Requirements: 2.4, 2.5, 4.2_
  - [x] 3.3 `message.sentImage` in the snapshot; store v8 keeps only a flag
    - _Requirements: 3.1, 3.4_
- [x] 4. Renderer
  - [x] 4.1 `SentImage.tsx`, kept and gone states, fixed box, expand in place, alt text
    - _Requirements: 1.3, 1.4, 3.1, 3.2, 3.3_
  - [x] 4.2 CSP: already `img-src 'self' data: blob:` in the panel; no change needed
    - _Requirements: 4.3_
  - [x] 4.3 Chat line words, including off the record
    - _Requirements: 1.5, 2.5_
- [x] 5. Record D85 in `docs/02-high-level-design.md`
- [x] 6. Checkpoint: `npm run -s typecheck`, `npm test` in `app/`, `uv run --quiet pytest -q` in `ghost-hands/`
- [x] 7. Run the `policy-auditor` agent on the protocol and ghost-hands diff (results below)
- [ ] 8. Manual checks in `design.md` on a real Mac

## Policy audit (Nov 24, 2026)

Read-only audit of the whole uncommitted diff against `security.md`. **Rules 1 to 8 hold; no violation.** `policy.ts` is not in the diff.

| Finding | What was done |
|---|---|
| Auto glance (quick-bar-fresh-chat) let an image leave with no card, because a glance counted as the user's yes (D70) | Fixed: `PromptOptions.autoGlance` → `task.autoGlance`; `action-gate.ts` does not count it as consent, so the first image asks. Test: "a glance Klip chose from the wording still asks before the first image". |
| `_show_sent` could fail a look after its result was sent (e.g. Pillow's `DecompressionBombError`) | Fixed: catch-all in `_show_sent`. Test: `test_a_broken_thumbnail_never_fails_the_look`. |
| Rule 6 gaps: declined look, finished task | Tests added in `controller.test.ts`. |
| Rule 2 gap: `action.image` before hello | Tests added in `bridge-server.test.ts` (dropped, socket closed; after hello it carries the sender's own session). |
| A same-user process holding the session token and an allowed request ID could send its own JPEG first | Accepted for now: display only, once per allowed look, uuid4 IDs. Follow-up: ghost-hands hashes the JPEG it sent and main shows a copy only for that hash. |
| Each snapshot carries up to 20 copies (about 4 MB) to renderers | Not security. Follow-up: send an ID and fetch the copy on demand. |

Status (Nov 24, 2026): built. Typecheck passes; ghost-hands 402 tests pass; app 1,630 of 1,631 pass in a full run. The one failure is a 5-second timeout in a property test this spec doesn't touch (`habits.test.ts`); it passes on its own. Open: 8, the two audit follow-ups, and study frames (out of scope).
