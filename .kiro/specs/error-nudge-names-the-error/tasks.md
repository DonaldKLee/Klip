# error-nudge-names-the-error: tasks

- [x] 1. Write the bug condition exploration tests (fail before the fix)
  - Title "Error handling in JavaScript – MDN" with the routine on: no bubble
  - _Bugfix: 1.1, 2.1, 2.2_
- [x] 2. Write preservation tests (pass before and after)
  - A user routine on a title substring without `{error}` still fires
  - _Bugfix: 3.1, 3.3_
- [x] 3. Fix
  - [x] 3.1 `shared/error-kind.ts` with `errorKindOf`, and property tests
    - _Bugfix: 2.1, 2.3_
  - [x] 3.2 `{error}` in `SayVars` and `renderSay`
    - _Bugfix: 2.1_
  - [x] 3.3 `runRecipe`: resolve `{error}` from the clip or the title, and show nothing when it can't
    - _Bugfix: 2.1, 2.2, 2.3_
  - [x] 3.4 New words for both built-ins; retire the old ones
    - _Bugfix: 1.1, 1.2, 3.3_
  - [x] 3.5 `EXPLAIN_ERROR_QUESTION` and the tip question ask for a quote first; glance wrappers forbid unquoted error claims
    - _Bugfix: 1.3, 1.4, 2.4, 2.5_
- [x] 4. Checkpoint: `npm run -s typecheck` and `npm test` in `app/`

Status (Nov 24, 2026): built. `npm run -s typecheck` and `npm test` pass.

- `error-kind.test.ts`: the MDN-style titles are null; the output is always from `ERROR_WORDS` (property).
- `service.test.ts`: no bubble for an article about errors; the 404 bubble names the 404 and not the site; a copied TypeError is named; an unnamed copied line shows nothing; a stored copy of the old words migrates and keeps its switch.
- The glance prompt change can only be judged on a real answer: manual check 3.
