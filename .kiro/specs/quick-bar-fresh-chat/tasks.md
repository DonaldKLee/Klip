# quick-bar-fresh-chat: tasks

- [x] 1. Write the bug condition exploration tests (fail before the fix)
  - `screen-intent.test.ts`: "how do I do this?" and "what did I do wrong?" are screen questions
  - _Bugfix: 1.3, 2.4_
- [x] 2. Write preservation tests (pass before and after)
  - Tasks that only mention "this" or "here" are not screen questions; property test over neutral text
  - _Bugfix: 2.5, 3.4_
- [x] 3. Fix
  - [x] 3.1 `shared/screen-intent.ts` with `asksAboutScreen`
    - _Bugfix: 2.4, 2.5_
  - [x] 3.2 `PromptOptions.fresh`; `sendPrompt` starts a new chat for a fresh send, or queues it to start one after the running task
    - _Bugfix: 1.2, 2.2, 3.1, 3.2, 3.3_
  - [x] 3.3 `openQuickBarFresh`: the dictation shortcut starts a new chat too
    - _Bugfix: 1.1, 2.1, 3.6_
  - [x] 3.4 `QuickBar.tsx`: send `fresh` on the first message of an open; auto glance for screen questions; the busy placeholder; `suggestScreen` uses the shared classifier
    - _Bugfix: 1.3, 2.3, 2.4, 3.4, 3.5_
- [x] 3.5 Policy audit fix: `autoGlance` does not count as consent to an image; the first image asks (D70)
    - _Bugfix: 2.4a_
- [x] 4. Checkpoint: `npm run -s typecheck` and `npm test` in `app/`

Status (Nov 24, 2026): built. `npm run -s typecheck` and `npm test` pass.

- `screen-intent.test.ts` covers the reported phrasings and the preservation cases, with two properties.
- The controller path (fresh send, queued fresh send) has no controller test yet; it needs the manual check in `design.md`.
