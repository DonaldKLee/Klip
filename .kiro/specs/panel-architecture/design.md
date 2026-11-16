# panel-architecture: design

## Track A: component tests

### Setup

Vitest already runs the suite (`vitest --run`). Add a second project or a per-file environment so only renderer component tests get a DOM:

```ts
// vitest.config.ts (or the test block of electron.vite.config.ts; check which exists)
export default defineConfig({
  test: {
    environmentMatchGlobs: [['src/renderer/**/*.test.tsx', 'happy-dom']],
    setupFiles: ['src/renderer/test/setup.ts'],
  },
})
```

Check the Vitest version's current way to do this (`environmentMatchGlobs` has been replaced by `projects` in newer versions; `package.json` pins `vitest ^5`). Read its docs before writing the config.

Dev dependencies to ask for: one DOM (`happy-dom` is smaller and faster; `jsdom` is more complete) and `@testing-library/react`. If the answer is no to the second, `react-dom/client` plus `act` is enough for these tests and needs nothing new.

### Helpers

`app/src/renderer/test/fixture.ts`:

```ts
import type { AppSnapshot, SessionView } from '@shared/ipc'

/** A complete, quiet snapshot: one agent, set up, idle, empty chat. `satisfies` makes a new required field a compile error here. */
export const baseSnapshot = { /* every field */ } satisfies AppSnapshot

export function snapshot(over: DeepPartial<AppSnapshot> = {}): AppSnapshot
export function session(over: Partial<SessionView> = {}): SessionView
export function withApproval(s: SessionView, over?: Partial<ApprovalRequest>): SessionView
export function running(s: SessionView, steps?: SessionView['steps']): SessionView
```

`app/src/renderer/test/kirogo.ts`:

```ts
/** A fake of the preload API. Every method records its calls and resolves. Built from the keys of the real type, so a new method is a compile error until it is added. */
export function fakeKirogo(): { api: Window['kirogo']; calls: Record<string, unknown[][]>; pushSnapshot(s: AppSnapshot): void }
```

`dev-capture.ts` already builds states for screenshots. Where it constructs a state a test also needs, move that construction into a shared helper both use, so the screenshots and the tests can't drift apart.

### What a test looks like

```tsx
it('keeps focus in the composer when a card appears mid-sentence', async () => {
  const k = fakeKirogo()
  const s = session()
  render(<Chat snap={snapshot({ sessions: [s] })} session={s} onOpenSettings={noop} />)
  await type(input(), 'half a sent')
  rerender(withApproval(s))
  expect(document.activeElement).toBe(input())
  expect(k.calls.resolveApproval).toBeUndefined()
})
```

Keep tests to behavior a user could observe: focus, text, roles, disabled states, calls to `window.kirogo`. No snapshot-file tests of markup.

## Track B: snapshot cost

### Measure

`controller.ts` already has `this.meter?.build(ms)` and `this.meter?.send(kind, payload)`. Find how the meter is turned on (a debug setting or an environment variable), run the three cases, and fill in the table in the `snapshot-performance` spec. Decide from the numbers (Requirement 3.3).

### Panel projection

Today `project(snap, 'panel')` returns the snapshot as is. Change it to keep full messages for the selected agent only:

```ts
export function project(snap: AppSnapshot, kind: WindowKind): AppSnapshot {
  if (kind === 'panel') {
    const keep = (s: SessionView) => s.id === snap.selectedId || s.approval !== null
    return { ...snap, sessions: snap.sessions.map((s) => (keep(s) ? s : tail(s))) }
  }
  // overlay, quickbar: unchanged
}

/** Only what a tab needs from an agent that isn't on screen: its last message. */
const tail = (s: SessionView): SessionView => (s.messages.length <= 1 ? s : { ...s, messages: s.messages.slice(-1) })
```

Before doing this, list every place the panel reads `messages` of an agent that is not selected. From reading `Panel.tsx` and `Chat.tsx`: the tabs read `unread`, `approval` and `ghost.status`, not messages; `Chat` reads only the selected agent. Search the rest of `renderer/panel` (`Profile`, `RoutineRun`, `Settings`) and `renderer/shared` to confirm before trimming. Anything that needs more gets its own small field on `SessionView` instead of the whole list.

Selecting another agent: `selectGhost` changes `selectedId` in main, which emits; the next snapshot carries that agent's full messages. To meet Requirement 4.3, make that emit urgent (`this.emit(true)`), so it is not held behind the 60 ms throttle.

If the numbers still call for it after this, the next step is a streaming patch channel: main sends `{ sessionId, messageId, text }` for the streaming message between full snapshots, and `useSnapshot` applies it to its state. Design that only if needed; the projection above is far simpler and may be enough.

Properties to add in `shared/project.test.ts` (fast-check), next to the existing ones:

- The panel projection of any snapshot has the same `sessions` length and ids, in the same order.
- The selected agent's messages are identical (same array reference or deep equal).
- Every agent with an approval keeps its full messages.
- Projecting twice equals projecting once.
- No field other than `messages` differs for any session.

### Message rows

Extract the row from the `session.messages.map` in `Chat.tsx` into a memoized component:

```tsx
const MessageRow = memo(function MessageRow(props: {
  m: ChatMessage
  firstOfRun: boolean
  /** Only the newest retry and offer rows get the buttons. */
  isRetry: boolean
  isOffer: boolean
  taskRunning: boolean
  reading: boolean
  sessionId: string
  name: string
  look: LookId
}) { … })
```

- Pass primitives and the message object, not `snap` or `session`. `snap` is a new object on every send, which would defeat `memo`.
- Callbacks (`remoteAndContinue`, `retryLast`) are invoked inside the row from `sessionId`, or passed through `useCallback` with stable deps.
- The controller copies the messages array on append; check that it keeps the same object for messages that did not change. If each snapshot arrives through IPC, every object is new after structured clone, so reference equality never holds. In that case give `memo` a comparator on the fields that can change: `m.id`, `m.text`, `m.streaming`, `m.retry`, `m.offerRemote`, and the other props.
- Verify with the React profiler, not by reading the code.

## Track C: stylesheets

### File layout

```
app/src/renderer/panel/styles/
  index.css          ← @import list, in the order the rules appear in panel.css today
  shell.css          ← .panel, header, sidebar, sidenav, switcher, ghosttab, who, outnote
  chat.css           ← chat list, messages, working, steplist, plan, jump, notes
  composer.css       ← composer, menus, attach, mic, hints, queued
  approval.css       ← approval card, countdown
  setup.css          ← setup, steps, cmd, clis
  empty.css          ← empty state, practice, cando, examples, tipline
  routines.css       ← Routines list, run box, RoutineRun, editors
  settings.css       ← settings index and pages, usage bars
  proactive.css      ← Assistant pages, habits, recipes
  profile.css        ← profile, new agent gallery, model picker
  wardrobe.css       ← Style view
  misc.css           ← shortcuts sheet, skeletons, anything left; aim to empty it over time
```

The names follow the views in `Panel.tsx`. Adjust after reading where the section comments in `panel.css` fall; the file already has an order, so follow its seams.

### How to move without changing anything

1. Before: capture every view in light and dark, wide and narrow, with the dev capture helpers (`app/src/main/dev-capture.ts`). Also dump computed styles for a fixed list of selectors per view with a small script run in the dev tools, to JSON.
2. Cut `panel.css` at its section boundaries into the files above, in order. Do not edit a rule.
3. `index.css` imports them in the original order. `panel` entry imports `index.css` where it imported `panel.css`.
4. After: capture and dump again, and diff. The JSON must be identical. Any image difference is a bug in the move.
5. Only then start Requirement 7, one file per change.

A rule that appears in two views (found by the duplicate check below) goes to the file of the first view that uses it, with a comment naming the others. Do not merge duplicates during the move.

### Token test

`app/src/main/css-tokens.test.ts` (it sits with `ui-words.test.ts` and `docs-facts.test.ts`, which are the same kind of repo check):

```ts
// For every .css under src/renderer except styles/tokens.css and styles/ghost.css:
// strip comments, then fail on /#[0-9a-fA-F]{3,8}\b/ and on rgb()/hsl() with literal numbers
// that are not inside a var() fallback. Allow-list file for cases that must stay, each with a reason.
```

Start it with the current offenders in the allow-list, then remove them from the list as each is fixed, so the test passes from day one and only ever tightens.

### Focus rings

For each `outline: none`: find the selector, check for a `:focus-visible` rule on it, and add one if missing:

```css
.thing:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }
```

Inputs that draw their own focus state (a border color change) keep `outline: none` only if the border change meets 3:1 contrast against the unfocused state. Record each decision in the change description.

## Track D: the controller

### What it holds today (from its imports and method groups)

Task lifecycle and prompts; the desktop lease and Esc; approvals and `onRequest`; crew jobs; setup and permissions polling; usage polling and moods; chats and messages; ghost roster (create, close, reorder, dock, hide); routine and action file runs; proactive wiring; voice and dictation wiring; MCP connections; snapshot build and send; shortcuts and menu bar.

### Target modules

| New file in `app/src/main` | Takes | Size guess |
|---|---|---|
| `task-runner.ts` | `startTask`, the turn loop, queue of next steps, retry, the token ledger calls | 500 |
| `action-gate.ts` | `onRequest`, `onResult`, `record`, the context passed to `evaluate`, note saving | 300 |
| `crew-jobs.ts` | delegate, wait, job list, the 90-second lease wait | 250 |
| `roster.ts` | create, close, reorder, dock, hide, looks, templates | 300 |
| `setup-watch.ts` | backend checks, permissions polling, ghost-hands start, practice | 250 |
| `usage-watch.ts` | usage polling per CLI, spend history | 150 |
| `snapshot-builder.ts` | `snapshot()`, `send()`, the throttle, the meter | 200 |
| `history.ts` | from spec 01 | 100 |

`lease.ts` already exists with tests; `backend-reliability-and-ci` task 8.1 (use it from `controller.ts`) is open. Do that first: it is the smallest extraction and proves the method.

`Controller` stays as the object the IPC layer calls. It owns the sessions map and wires the modules together. Shared state the modules need (sessions, the store, the windows) is passed in; a module that needs to cause a snapshot gets an `emit` callback.

### Order of work

1. Characterization tests (Requirement 8). Budget most of the time here.
2. `lease.ts` wiring (already specified elsewhere).
3. `snapshot-builder.ts`: pure-ish, few callers.
4. `usage-watch.ts` and `setup-watch.ts`: timers and polling, little shared state.
5. `roster.ts`.
6. `crew-jobs.ts`.
7. `action-gate.ts`: the safety path. Move it last among the big ones, when the tests are strongest. The `evaluate` call and its context object move as one block, unedited.
8. `task-runner.ts`: the most tangled. Stop before this if the earlier steps got the file under about 1,500 lines and this one looks risky.

One extraction per change. Each change: tests pass before, move, tests pass after, typecheck, `npx knip` shows no new unused exports.

### The test harness

```ts
// app/src/main/test/harness.ts
export function makeController(over?: Partial<Deps>): {
  c: Controller
  backend: FakeBackend      // emits text, tool calls, errors on demand; records prompts
  bridge: FakeBridge        // sends action.request / action.result as ghost-hands would; records decisions
  windows: FakeWindows      // records snapshots sent per window kind
  clock: FakeClock          // advance(ms) drives every timer
  lastSnapshot(): AppSnapshot
}
```

`Controller`'s constructor may create its collaborators itself today. The first change of this track may need to let them be passed in. Keep that change mechanical: optional constructor arguments that default to the real ones.

The backends already have a replay helper (`backends/replay.ts`) and recorded fixtures. Use them for the fake backend where a realistic stream matters.

## Error handling

Not applicable: no behavior changes. Any behavior difference found while writing characterization tests is recorded as a finding, not fixed in the same change.

## Security check

- Track B changes what data reaches the panel, only by removing some. It must never drop an approval: the projection keeps full data for any agent with an approval, and a test proves it.
- Track D moves the code between the bridge and the policy engine. Requirement 9.4 pins the `evaluate` call. Run the `policy-auditor` agent on the `action-gate.ts` change.
- The CSS test and component tests add no runtime code.

## Measures

| Track | Measure | Now | Target |
|---|---|---|---|
| A | Renderer component test files | 0 | at least 6 (approval, chat, composer, setup, panel shell, receipt) |
| A | `docs/21` round 1 and 3 bugs with a regression test | 0 of 24 | every one that a render check can express |
| B | Panel bytes per second while streaming in a 300-message chat | not measured | measured, then down by at least 5 times (the target in `docs/13` section 22) |
| B | Message rows committed per streaming update | all | 1 |
| C | Lines in the largest panel stylesheet | 6,003 | under 800 |
| C | Hex colors outside `tokens.css` and `ghost.css` | 27 | 0 |
| C | `outline: none` without a visible replacement | to be counted | 0 |
| D | Lines in `controller.ts` | 2,835 | under 1,200, or stopped early with the reason written down |
| D | Tests that drive `Controller` | 0 | the nine flows in Requirement 8.2 |
