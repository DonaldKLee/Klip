# error-nudge-names-the-error: design

## Overview

Klip decides *which* error it is looking at before it says anything, using a small fixed classifier, and says only that. If it can't tell, it stays quiet. The prompts stop presupposing an error.

## Root cause

- `builtin-explain-error` triggers on `contains: 'error'`, a substring test on the title (`titleEdges`). That is a guess; the bubble words state it as a fact.
- `builtin-clip-error`'s words don't depend on what was copied.
- `EXPLAIN_ERROR_QUESTION` and the tip's glance question begin "There is an error on my screen."
- The glance prompt wrapper in `controller.ts` and `proactive/service.ts` has no rule about unquoted claims.

## Bug condition

```
isBugCondition(trigger, text) :=
  trigger ∈ {title-error, clip-error} ∧ bubbleShown ∧ errorKindOf(text) = null
  ∨ prompt presupposes an error
```

## Fix

### Shared: `app/src/shared/error-kind.ts` (new, pure)

```ts
export interface ErrorKind { id: string; words: string }
/** The specific error the text shows, from Klip's fixed list, or null when it can't tell. */
export function errorKindOf(text: string | null): ErrorKind | null
```

Checked in order; first match wins:

| id | matches (case-insensitive, word bounded) | words |
|---|---|---|
| `http_<code>` | `404`, `403`, `401`, `500`, `502`, `503`, `504` next to "error", "not found", "forbidden", "unauthorized", "bad gateway", "unavailable", "timeout" or "http", or the phrase alone ("404 not found") | "a page not found (404) error", "an access denied (403) error", "a sign-in required (401) error", "a server error (500)", "a bad gateway (502) error", "a service unavailable (503) error", "a gateway timeout (504)" |
| `connection` | `ERR_CONNECTION_*`, `ERR_NAME_NOT_RESOLVED`, `ERR_INTERNET_DISCONNECTED`, "can't be reached", "can’t be reached", "unable to connect" | "a connection error" |
| `<ExceptionName>` | one of a fixed list: TypeError, ReferenceError, SyntaxError, RangeError, KeyError, ValueError, AttributeError, IndexError, ImportError, ModuleNotFoundError, NameError, ZeroDivisionError, FileNotFoundError, PermissionError, NullPointerException, IllegalArgumentException, ClassNotFoundException, Traceback, Segmentation fault | "a TypeError" … ("a Python traceback", "a segmentation fault") |
| `<errno>` | ENOENT, EACCES, ECONNREFUSED, EADDRINUSE, ETIMEDOUT | "an ENOENT error (file not found)", "an EACCES error (permission denied)", "an ECONNREFUSED error (connection refused)", "an EADDRINUSE error (port in use)", "an ETIMEDOUT error (timed out)" |
| `build_failed` | "build failed", "tests failed", "failing checks", "compilation failed", "pipeline failed" | "a failed build or test run" |

Anything else, including the bare word "error", is null. The `words` come only from this table, so the bubble never carries screen content (13.4); this is the same rule as `{app}` and `{site}` (D83, D84).

Property tests (fast-check): for any text without a table entry, `errorKindOf` is null; for any table phrase embedded in arbitrary text, it returns that entry; the output's `words` is always one of the table's strings.

### Shared: `recipes.ts`

- `SayVars.error?: string`, and `renderSay` replaces `{error}`.

### Main: `proactive/service.ts` `runRecipe`

- When the say text contains `{error}`: compute the kind from the event (`clip` → `e.text`; `title` → `this.last?.title`). If null, return before showing anything and record no outcome (2.2). Else pass `error: kind.words` in `vars`.

### Built-ins: `builtin-recipes.ts`

- `builtin-explain-error`: "This page shows {error}. Want it explained?"
- `builtin-clip-error`: "You copied {error}. Want it explained?"
- Add both old texts to `RETIRED_TEXT`, so stored copies take the new words, conditions and cooldown while keeping their switch.

### Prompts

- `EXPLAIN_ERROR_QUESTION` (and the tip's glance question, kept identical): "Find the error message on my screen and quote its exact words first. Then say in plain words what it means and the one next step I should take. If you can't read a specific error message, say you don't see one. Don't guess."
- Glance wrapper (both places): add "Don't say there's an error or a problem unless you can quote it from the screen."

## Correctness properties

- **Fix checking (P1)**: a title trigger on "Error handling in JavaScript – MDN" shows no bubble; on "404 Not Found" it shows one naming the 404.
- **Fix checking (P2)**: no built-in error bubble text contains anything outside the `ERROR_KINDS` words and the fixed template.
- **Preservation (P3)**: a user routine with `contains: 'error'` and plain text still fires on the substring.

## Manual check

1. Turn "Explain this error" on. Open an MDN article about errors. No bubble.
2. Open `http://localhost:1/` (connection refused). The bubble says "This page shows a connection error."
3. Tap Explain it on a page with no error in view. The answer says it doesn't see one.
