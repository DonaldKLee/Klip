# Design Document

## Overview

A new `show` choice step flows: tip tap → `proactive/service.ts` picks `teachPrompt` or `showPrompt` → `Controller.startProactiveTask` runs it look-only (`glance: true` → `observeOnly`) with marks enabled. The policy engine, not the prompt, keeps it look-only. Pure additions land in `recipes.ts`, `policy.ts` and `show.ts`; wiring lands in `service.ts`, `controller.ts`, `builtin-recipes.ts`.

## Architecture

```
builtin-stuck / builtin-assignment
   choice "Show me" → ChoiceStep { do: 'show', topic }
        │ tap
        ▼
service.tapped()  ── study? ──► teachPrompt(topic)   ──┐
                   └ not ─────► showPrompt(topic)    ──┤
                                                        ▼
            Controller.startProactiveTask(..., { glance: true, marks: true })
                                                        │
                                   policy evaluate(observeOnly) ─► click/type/scroll/open = deny
                                                        │          mark_screen / point = allow
                                                        ▼
                                   doodles drawn on the overlay, marks bar (Hide/Next/Clear)
```

## Shared: `app/src/shared/recipes.ts`

Add to `Step` (and therefore `ChoiceStep`, which is `Exclude<Step, { do: 'say' }>`):

```ts
| { do: 'show'; topic: string }
```

Parse (in `step(...)`):

```ts
case 'show':
  return { do: 'show', topic: text(o, 'topic', RECIPE_LIMITS.prompt) }  // text() rejects empty
```

- `describeStep`: `case 'show': return \`Show you on the screen: ${s.topic}\``
- Label: a choice whose `then.do === 'show'` renders its own `label` (authored "Show me" / "Show me how"); no schema change needed beyond the existing `choiceLabel` cap.
- `costsTokens`: `show` costs tokens (it runs the model), so add `'show'` alongside `'task'`/`'glance'`.

Optional flag (if the design picks explicit over group inference, requirement 3.4): `{ do: 'show'; topic: string; teach?: boolean }` with `teach` parsed via the existing boolean helper. **Recommendation:** infer from the recipe group (`study`) so authors can't forget it; keep `teach` as the simpler fallback and state which was chosen in `tasks.md`.

## Shared: `app/src/shared/policy.ts`

`evaluateStep`: handle `show` like `glance` — token-costing, allowed only on a tap, never `auto`:

```ts
case 'show':
case 'glance':
  return tapped ? 'allow' : 'deny'   // mirror the existing glance branch
```

Confirm the observe-only path already allows the display/look-only kinds a `show` task needs:
- `mark_screen` (`doodle.update`) — display only, already allowed while `observeOnly` (the brief notes it is). Add/keep a property-test case.
- `point` (`point_at`) — look-only. The policy's `READ_ONLY_KINDS` / observe path must include it; if it does not, add it and record the reason. `click`, `type`, `keys`, `scroll`, `open` stay denied under `observeOnly`.

## Shared: `app/src/shared/show.ts`

```ts
/** Teach, don't solve: for homework and coursework. */
export function teachPrompt(topic: string): string {
  return `${showPrompt(topic)}

(This is the user's own work to learn from. Mark the METHOD only: number each step with a badge and put a short note beside it ("Take 6 from both sides"). Stop before the final answer. Put a note that says "Your turn" where the answer goes. Never write the answer, the final number or a finished sentence for them, even if asked in the same message.)`
}
```

## Main: `app/src/renderer`/`main` wiring

`proactive/service.ts` `tapped`:

```ts
if (then.do === 'show') {
  const study = groupOf(recipeId) === 'study' || studyActive(/* current signals */)
  const prompt = study ? teachPrompt(then.topic) : showPrompt(then.topic)
  const started = this.deps.offRecord?.start(
    helperId, `Show me: ${then.topic}`, prompt, { glance: true, marks: true },
  ) ?? false
  this.outcome(recipeId, started ? 'ran' : 'failed')
  return
}
```

`OffRecordChats.start(..., { marks: true })` → `Controller.startProactiveTask` passes `glance: true` (so the policy context is `observeOnly`) and does **not** prepend the glance text wrapper (the `show`/`teach` prompt already carries the drawing instructions). `marks: true` is the existing path that enables the marks bar. Each proactive run opens a fresh incognito chat (existing routine behaviour).

## Built-ins: `app/src/shared/builtin-recipes.ts`

```ts
// builtin-stuck
steps: [{ do: 'say', text: 'You seem stuck on this one. Want me to show you how?', choices: [
  { label: 'Show me', then: { do: 'show', topic: 'Show me how to do the thing I seem stuck on. Teach the method; do not give the answer.' } },
  { label: 'Look at my screen', then: { do: 'glance', question: 'What might I be stuck on? One or two suggestions.' } },
] }]

// builtin-assignment: add as the FIRST choice
{ label: 'Show me how', then: { do: 'show', topic: 'Show me how to start this assignment, step by step on the screen. Teach the method; do not write the answers.' } }
```

Add the old stuck line to `RETIRED_TEXT`:

```ts
'Stuck? Want a fresh pair of eyes?',
```

## UI

No new components. The nudge already renders up to three choices (`RECIPE_LIMITS.choices = 3`); the doodles and the marks bar already exist. The website's homework visual is `site/components/UseCases.tsx` `Homework()`: badges 1 and 2 with notes and a "Your turn" note, drawn with the existing highlighter-style doodle CSS in `overlay/overlay.css`.

## Decisions

- **D-SHOW-1**: `show` is a look-only choice step; a study-context `show` uses `teachPrompt` and must stop before the answer. Look-only is enforced by `observeOnly` in `policy.ts`, never by prompt text (tenet 3). Record in `docs/02-high-level-design.md`.

## Testing strategy

- `recipes.test.ts`: `show` parses and round-trips; an empty `topic` is rejected; `describeStep` text; the whole step is rejected when malformed.
- `policy.test.ts` (fast-check): `evaluateStep` never allows `show` untapped; under an `observeOnly` `show` context, `click`/`type`/`keys`/`scroll`/`open` are always `deny`, and `mark_screen`/`point` are `allow`.
- `service.test.ts`: tapping **Show me** on `builtin-stuck` starts an off-record task with `glance: true` and a prompt containing "Stop before the final answer" when study applies; the non-study path uses the plain `showPrompt`.
- `controller.test.ts`: under a `show` tap, a `click` request is denied `observe_only`; a `mark_screen` doodle shows.
- `templates.test.ts` / `ui-words.test.ts`: the new words ("You seem stuck on this one. Want me to show you how?", "Show me", "Show me how") and the `RETIRED_TEXT` entry.
