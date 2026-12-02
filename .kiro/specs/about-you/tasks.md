# Implementation Plan

- [x] 1. Pure `about-me.ts`
  - [x] 1.1 `ABOUT_FIELDS`, types, `EMPTY_ABOUT`, limits, `parseAboutMe`, `looksSensitive`, `aboutBlock` (reuses `clip.ts` `quotable`)
    - _Requirements: 5.1, 5.2, 5.3_
  - [x] 1.2 `about-me.test.ts` (fast-check): idempotent parse, limits, neutralised block, Luhn/SSN/password/IBAN sensitivity
    - _Requirements: 5.2, 5.3, 5.4, 3.3_

- [x] 2. Storage and IPC
  - [x] 2.1 Controller `aboutMe()`/`setAboutMe()` over the settings store (`store.get`/`set('aboutMe')`, default `EMPTY_ABOUT`)
    - _Requirements: 2.1, 2.4_
  - [x] 2.2 `ipc-schema.ts` + `channels.ts` + preload + `ipc.ts`: `getAboutMe`, `setAboutMe` (validate + refuse `looksSensitive` with field-scoped error)
    - _Requirements: 3.1, 3.2, 1.4_

- [x] 3. Form-fill prompts
  - [x] 3.1 `starters.ts`: `FILL_FORM_STARTER`, `fillFormPrompt`, `isFillFormStarter`
    - _Requirements: 4.1_
  - [x] 3.2 `service.ts` `withClip`: `{about}` → `aboutBlock(deps.aboutMe())` for the `builtin-unfinished-form` recipe only; new `deps.aboutMe()` wired from the controller
    - _Requirements: 4.1, 4.2, 2.3_
  - [x] 3.3 `service.test.ts`: form-fill prompt carries the email + "Leave the rest blank"; a copy-loop tip does not
    - _Requirements: 4.1, 4.2_

- [x] 4. Settings page
  - [x] 4.1 `renderer/panel/AboutYou.tsx` drill-in page under Settings → About you; a field per `ABOUT_FIELDS`; up to 5 link rows with Remove; Save/Clear; help line; inline sensitivity error
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.4_
  - [x] 4.2 `AboutYou.test.tsx`: help line renders, a Luhn card in the phone field is refused inline, a clean email saves through `setAboutMe`
    - _Requirements: 1.3, 3.2_
  - [ ] 4.3 "Fill in this application" starter button (renderer) sending `fillFormPrompt(await getAboutMe())` — the starter + prompt are built (`shared/starters.ts`); only the renderer button is unplaced
    - _Requirements: 4.1_

- [x] 5. Docs and checkpoint
  - [x] 5.1 Record D89 in `docs/02-high-level-design.md`
    - _Requirements: 2.1, 4.3_
  - [x] 5.2 Checkpoint: `npm run typecheck`, `npm test`

Note: storage, validation, IPC, the Settings page, and the security-critical prompt-injection path are built and tested. Remaining: the standalone "Fill in this application" starter button (the "Finish it" tip already pulls About you in).
