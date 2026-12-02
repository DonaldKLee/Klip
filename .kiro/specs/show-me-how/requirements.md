# Requirements Document

## Introduction

The website's "Stuck on homework" use case shows a nudge — "You seem stuck on this one. Want me to show you how?" — with **Show me** and **Not now**, then numbered marks that teach the method ("1 Take 6 from both sides", "2 Then split what's left in half") and a note "? Your turn" where the answer goes. The copy: "Shows you how. Never the answer."

The app has Show mode (`shared/show.ts`, `showPrompt`) and the study tips `builtin-stuck` and `builtin-assignment`, but a tip's choices are only a *text* glance ("Look at my screen", "Explain it"). No tip can start Show mode, and Show mode has no "never the answer" rule.

This spec adds a `show` choice step to the recipe schema, enforces look-only for it in the policy engine (not the prompt), adds a teach-only prompt that stops before the answer, and rewires the two study tips to offer "Show me".

Source of truth for the website: `site/components/UseCases.tsx` `Homework()`. App: `app/src/shared/recipes.ts`, `policy.ts`, `show.ts`, `builtin-recipes.ts`, `proactive/service.ts`, `main/controller.ts`.

Steering: `.kiro/steering/tech.md`, `security.md`, `testing.md`, `product.md`. Pure logic in `app/src/shared` with unit and property tests. Look-only enforcement lives in `policy.ts` (tenet 3, security rule 1). No new runtime dependencies.

## Glossary

- **Show mode**: Klip answers by drawing on the screen (doodles, D79) instead of listing steps. Display only, no desktop input.
- **Teach prompt**: a Show-mode prompt for homework/coursework that marks the method only and stops before the answer.
- **Glance**: the existing look-only "look at my screen and answer in text" choice.
- **Study tip**: `builtin-stuck` while study terms match, and `builtin-assignment`.

## Requirements

### Requirement 1: A `show` choice step

**User Story:** As a user, I want a tip to offer "Show me", so that Klip draws the steps on my screen instead of telling me to go look.

#### Acceptance Criteria

1. THE recipe schema SHALL add a step `{ do: 'show'; topic: string }` usable as a `ChoiceStep` (`then`).
2. `topic` SHALL be text parsed with the existing `text(...)` helper, capped at `RECIPE_LIMITS.prompt`, and SHALL be rejected when empty.
3. `describeStep` SHALL render a `show` step as "Show you on the screen: {topic}".
4. `choiceLabel`/label handling SHALL render the choice as "Show me".
5. A malformed `show` step SHALL be rejected whole (never partially applied), as the bridge/recipe schema already does.

### Requirement 2: Look-only, enforced by the policy

**User Story:** As a user, I want Show mode to be unable to click or type, so that it can only teach, not do.

#### Acceptance Criteria

1. `evaluateStep` SHALL decide a `show` step like `glance`: allowed only on a user tap, never `auto`.
2. A `show` task SHALL run with `observeOnly` so the policy engine denies `click`, `type`, `keys`, `scroll` and `open`. This SHALL be enforced in `policy.ts`, not in the prompt.
3. `mark_screen` (`doodle.update`) and `point` (`point_at`) SHALL remain allowed under `observeOnly` (display only / look-only); confirm and test this.
4. A `show` tap SHALL count as consent to one image for that task, like a glance tap (D70).

### Requirement 3: Teach, don't solve

**User Story:** As a student, I want Klip to show me the method and stop before the answer, so that I learn instead of copying.

#### Acceptance Criteria

1. THE module `show.ts` SHALL add `teachPrompt(topic)` that extends `showPrompt` with: mark the method only; number each step with a badge and a short note beside it; stop before the final answer; put a "Your turn" note where the answer goes; never write the answer, the final number or a finished sentence, even if asked in the same message.
2. WHEN a `show` step runs from a study tip (`builtin-stuck` while study terms match, or `builtin-assignment`), THE prompt SHALL be `teachPrompt(topic)`.
3. WHEN a `show` step runs from a non-study context, THE prompt SHALL be the plain `showPrompt(topic)`.
4. Whether a context is "study" SHALL be decided by the recipe group (`study`) or a `teach: boolean` flag on the step — implementer's choice, stated in the design.

### Requirement 4: The two study tips offer Show me

**User Story:** As a user, I want the stuck and assignment tips to lead with "Show me", matching the website.

#### Acceptance Criteria

1. `builtin-stuck` SHALL say "You seem stuck on this one. Want me to show you how?" with choices **Show me** (a `show` step whose topic teaches the method, not the answer) and **Look at my screen** (the existing glance).
2. `builtin-assignment` SHALL offer **Show me how** (a `show` step) before **Explain it**.
3. The previous `builtin-stuck` text SHALL be added to `RETIRED_TEXT` (e.g. "Stuck? Want a fresh pair of eyes?") so migrations keep working.
4. The marks bar (Hide, Next, Clear) and the Next flow SHALL work for these `show` tasks exactly as they do for Show mode today — no change required, confirmed by test.

## Out of scope

- New doodle kinds or marks bar changes: the badge/arrow/note kinds and the bar already exist.
- Changing what counts as a "study" term; `studyActive` / the study group is reused as-is.
