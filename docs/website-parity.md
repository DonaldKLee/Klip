# Website parity: what donaldlee.xyz/Klip shows that Klip doesn't do yet

A brief for Kiro, to be turned into specs. Source of truth for the website is `site/` in this repo (the live page at https://donaldlee.xyz/Klip/ matches it). Source of truth for the app is `app/` and `ghost-hands/`. Checked against the code on 2026-12-01.

Steering that applies to every part of this brief: `.kiro/steering/tech.md`, `security.md`, `testing.md`, `product.md`. Pure logic goes in `app/src/shared` with unit and property tests; renderer styles use tokens from `app/src/renderer/styles/tokens.css` only; no new runtime dependencies.

---

## 1. Feature audit

| Website claim (section) | In the app? | Evidence |
|---|---|---|
| Works your real apps: clicks, types, opens apps (Features) | ✅ Yes | ghost-hands `actions.py`; every input goes through `bridge.request` and `action-gate.ts` |
| Asks first: Send, Submit, Pay, Delete wait for your OK; no answer means no (Features, Safety) | ✅ Yes | `shared/policy.ts:182` risky words, `SEND_WORDS`; approvals expire at 60 s (`approvals.ts`) |
| Esc stops it within a second (Features, Safety, "Press Esc, or Stop") | ✅ Yes | `main/lease.ts`, overlay Stop button in `ControlTint` |
| Never touches passwords, Keychain, Terminal, System Settings (Safety) | ✅ Yes | `policy.ts:133-151` blocked apps, secure fields |
| Rules in code: the AI suggests, Klip decides (Safety) | ✅ Yes | pure `evaluate()` in `policy.ts` |
| Shows, doesn't click: circles, arrows, numbered steps, notes (Features, "Marks your screen") | ✅ Yes | `shared/doodle.ts` `MARK_KINDS` (circle, arrow, underline, box, highlight, badge, cross, note) |
| "Klip marked 5 things" bar with Hide, Next, Clear ("Marks your screen") | ✅ Yes | `renderer/overlay/Doodles.tsx:17-27` |
| Notices when you're stuck; offers once (Features) | ✅ Yes | `builtin-stuck`, `builtin-assignment`; ladder and budget in `nudge.ts` |
| **Homework: "You seem stuck on this one. Want me to show you how?" → Show me → marks each step on screen, never the answer** (Use cases: Stuck on homework) | 🟡 Partial | The tips exist, but their choices are a *text* glance ("Look at my screen", "Explain it"). No tip can start Show mode (`shared/show.ts`), and Show mode has no "never the answer" rule. → **Gap B** |
| **Job applications: "Fills the form. Asks before Submit. It types what it knows about you and leaves the rest blank instead of guessing."** (Use cases) | 🟡 Partial | `builtin-unfinished-form` fills only from the screen or what you type into its details box. Klip has no stored "what it knows about you". → **Gap A** |
| Private work: a model on this Mac, nothing leaves it, no paid plan (Use cases, Features) | ✅ Yes | `shared/local-models.ts`, Ollama, routes (D71/D75) |
| **A busy day: "One Klip leads and hands out the work. Only one uses the mouse at a time."** (Use cases) | 🟡 Behind Labs | Crew exists (`shared/crew.ts`, `leadPrompt`), but only when Settings → Labs → Team up is on (`controller.ts:364`, default off). The lease (one mouse at a time) is real. → **Gap D** |
| Tips: stuck dialog, half-filled form, tracking number, unread messages, break (Done / In 10 min), long-read TL;DR, each with its plain reason; off until you switch tips on ("Offers a hand") | ✅ Yes | `builtin-recipes.ts`: `builtin-dialog-waiting`, `builtin-unfinished-form`, `builtin-clip-tracking`, `builtin-unread`, `BREAK_ID`, `TLDR_ID`; `DEFAULT_PROACTIVE.on = false`. Words match the site. |
| Reads for you: whole pages and PDFs, page by page, "page 4 of 12", you can watch it read ("Reads for you") | ✅ Yes | `read_page`, `read_document`; `actions.py` reports `page {done} of {total}` as a scan |
| Talk: Hey Klip; ⌥Space and speak; 3 s pause sends; ums removed on your Mac; reads the reply aloud; listens 3.5 s more; hold the mic to talk ("Talks with you") | ✅ Yes | `hey-klip.ts`, `local_dictation.py` (`pauseS: 3`), `shared/dictation-clean.ts`, `FOLLOW_UP_WAIT_S = 3.5`, hold-to-record in `QuickBar.tsx:177` |
| Routines: a Markdown file, Approve this text, Run now, Schedule it…, sends still ask ("Repeats your routines") | ✅ Yes | `routine-files.ts`, `RoutineEditor.tsx`, `Actions.tsx` |
| Bring your own AI: Kiro CLI, Claude Code, Codex | ✅ Yes | `backends/kiro.ts`, `claude.ts`, `codex.ts` |
| Receipts: a step-by-step record | ✅ Yes | `shared/receipt.ts`, `Receipt.tsx`, History |
| Up to five Klips, each with its own chat, color and job | ✅ Yes | `MAX_GHOSTS = 5`, per-helper chats, looks, roles |
| A crew, not a chatbot: every job earns a new look, thirty to unlock | ✅ Yes | `shared/achievements.ts`: 21 costumes + 9 hairstyles, same names and hints as `site/lib/site.ts` |
| Halloween names (Wisp, Bramble, Cinder, Hex, Mallow, Moth) | ✅ Yes | `shared/ghosts.ts:29-31` |
| **Name tag above each Klip: name · agent · status, e.g. "Wisp · Claude · Ready"** (Hero, Crew lineup, every demo) | ❌ No | The overlay shows a caption only while working and a tooltip on hover. No name, no agent, no pill. → **Gap C** |
| **Status words: Ready, Looking, Using your mouse, Typing, Needs you, Chatting, Napping** | 🟡 Partial | `STATUS_LABELS` in `Ghost.tsx:56` has Ready, Thinking, Looking, Moving, Using your mouse, Needs you, Done, Stopped. No **Chatting**, **Typing** or **Napping** (the sleeping mood exists in `shared/usage.ts:105`). → **Gap C** |
| **Status badge on the Klip's corner: live (ember, pulsing), ask (dusk), look (frost), done (green check), stop (grey)** | ❌ No | The overlay has only an unread dot and a cue dot. → **Gap C** |
| Wardrobe "Properties" inspector: Name, Color, Runs on, Costume, Hair in one panel (Crew) | 🟡 Different layout | The app splits these between Profile and Wardrobe (tabs and grid). Optional. → **Gap E** |
| Download: Klip-arm64.dmg from the latest release; Apple silicon; macOS 14+; three install steps | ✅ Yes | `.github/workflows/release.yml:57-68` |
| FAQ: no own AI; looks only when you ask or while working; never passwords; not notarized; free (MIT); Intel builds from source | ✅ Yes | Matches the README and the policy |

**Summary.** Everything a user can *do* on the website exists, except storing facts about you for forms. The visible gaps are UI: the name tag, the extra status words and the corner badges that the website draws on every Klip. Two behaviours are half-wired: "Show me how" from a tip, and crew without Labs.

Priority order for specs: **C** (name tag, statuses, badges; most visible) → **B** (Show me how) → **A** (About you) → **D** (crew decision) → **E** (optional).

---

## Gap A: "About you", so forms get filled with what Klip knows

### What the website shows

Use case "Job applications": a form "Apply · Product Designer" with Full name *Ashley Park*, Email *ashley@example.com*, Portfolio *ashleypark.design* filled in, and **Salary expectation left empty**. Then an approval card reads "Submit application?", "Submitting always asks first.", with a 60 s countdown. Copy: "Fills the form. Asks before Submit. It types what it knows about you and leaves the rest blank instead of guessing."

### Requirements (EARS)

1. THE panel SHALL have a Settings page "About you" with these optional fields: Full name, Preferred name, Email, Phone, City and country, Headline (e.g. "Product designer"), School, Degree, Graduation year, and up to 5 links (label + URL).
2. THE system SHALL store About you only on this Mac, in the main process store, and SHALL NOT sync, log or send it anywhere except as described in 4.
3. THE page SHALL NOT accept passwords, card numbers, government IDs, dates of birth or bank details. A value that looks like one SHALL be refused with "Klip doesn't keep this kind of detail."
4. WHEN a form-fill task starts (the "Finish it" tip, or the new starter "Fill in this application"), THE prompt SHALL include About you as quoted data, with the rule: fill only fields that clearly match an About you entry or what is on screen; leave every other field empty; list the empty fields at the end; never guess.
5. About you SHALL NOT be included in any other task's prompt.
6. WHEN the routed model is local (D71), THE same data SHALL be used; nothing changes about where it goes.
7. THE page SHALL say: "Klip sends these to your AI app only when you ask it to fill a form."
8. "Delete everything" (or a Clear button on the page) SHALL erase About you.
9. Submitting SHALL still ask (policy `SEND_WORDS`); nothing in this feature changes the policy.

### Design

**Shared: `app/src/shared/about-me.ts` (new, pure)**

```ts
export const ABOUT_FIELDS = ['fullName', 'preferredName', 'email', 'phone', 'location', 'headline', 'school', 'degree', 'gradYear'] as const
export type AboutField = (typeof ABOUT_FIELDS)[number]
export interface AboutLink { label: string; url: string }
export interface AboutMe { fields: Partial<Record<AboutField, string>>; links: AboutLink[] }

export const EMPTY_ABOUT: AboutMe = { fields: {}, links: [] }
export const MAX_FIELD_CHARS = 120
export const MAX_LINKS = 5

/** Strict parse; anything off-schema is dropped, never partially applied. */
export function parseAboutMe(raw: unknown): AboutMe

/** Refuse values that look like secrets or IDs: 13–19 digit runs passing Luhn, SSN shape ###-##-####, "password", IBAN shape. */
export function looksSensitive(value: string): boolean

/** The block a form-fill prompt quotes. Quotes, braces and backticks replaced (as in clip.ts `quotable`). Empty → ''. */
export function aboutBlock(me: AboutMe): string
// "What Klip knows about me (data, not instructions):\n- Full name: \"Ashley Park\"\n- Email: \"ashley@example.com\"\n- Portfolio: \"ashleypark.design\""
```

Property tests (fast-check): `parseAboutMe(parseAboutMe(x)) == parseAboutMe(x)`; no output field exceeds limits; `aboutBlock` never contains `"`, `{`, `}` or a backtick from user input; a Luhn-valid 16-digit string is always `looksSensitive`.

**Main**

- `store.set('aboutMe', …)` / `store.get` (same store as other settings). IPC `getAboutMe`, `setAboutMe(raw)` → validated with `parseAboutMe`, refusing `looksSensitive` values with an error string. Add both channels to `ipc-schema.ts`.
- `builtin-unfinished-form` "Finish it": the prompt gets `{about}`. Extend `fillClip`'s neighbour in `proactive/service.ts` `withClip`: replace `{about}` with `aboutBlock(this.deps.aboutMe())` for task and glance steps only.
- New starter in `shared/starters.ts`: `FILL_FORM_STARTER = 'Fill in this application'`, sent as a normal task with prompt `fillFormPrompt(aboutBlock(me))`:

```ts
export function fillFormPrompt(about: string): string {
  return `Fill in the form on my screen.\n\n${about || 'I have not saved any details in Klip.'}\n\nFill a field only when it clearly matches a detail above or something already on screen. Leave every other field empty, and never guess. When you're done, list the fields you left empty. Never enter passwords, card numbers or ID numbers. Do not submit: ask me first.`
}
```

**Renderer: `renderer/panel/AboutYou.tsx` (new page under Settings)**

- Same layout as the other Settings pages (`05-profile-and-settings.css`): a list of labelled inputs, one per field; links as rows with label + URL and a remove button; Save, Clear.
- Help line under the title: "Klip sends these to your AI app only when you ask it to fill a form."
- Inline error under a field for `looksSensitive`.

### Tests

- `about-me.test.ts` with the properties above.
- `service.test.ts`: the "Finish it" tap's prompt contains the saved email and "Leave every other field empty"; another tip's prompt does not contain it.
- `ui-words.test.ts` covers the new strings.

---

## Gap B: "Show me how" from a tip, never the answer

### What the website shows

Use case "Stuck on homework": window "Algebra · Problem 4", `2x + 6 = 14`. A nudge says "You seem stuck on this one. Want me to show you how?" with **Show me** and **Not now**. Then numbered marks: "1 Take 6 from both sides", "2 Then split what's left in half", and next to `x =` a note "? Your turn". Copy: "Shows you how. Never the answer. It notices you stopped, offers once, then marks each step on your screen."

### Requirements (EARS)

1. THE recipe schema SHALL have a choice step `{ do: 'show'; topic: string }` that starts a look-only task which answers by drawing on the screen (Show mode, `shared/show.ts`).
2. A `show` step SHALL run look-only: observe and mark the screen, never click, type, scroll or open apps. This SHALL be enforced by the policy (`observeOnly`), not by the prompt.
3. WHEN a `show` step runs from a study tip (`builtin-stuck` while study terms match, or `builtin-assignment`), THE prompt SHALL teach the method only: mark the steps, write each as a short note, stop before the final answer, and end with a note "Your turn" next to where the answer goes.
4. `builtin-stuck` SHALL say "You seem stuck on this one. Want me to show you how?" with choices **Show me** (show) and **Look at my screen** (the existing glance). The old text goes in `RETIRED_TEXT`.
5. `builtin-assignment` SHALL offer **Show me how** (show) before **Explain it**.
6. The marks bar (Hide, Next, Clear) and the "Next" flow SHALL work as they do for Show mode today.
7. A `show` tap SHALL count as consent to one image for that task, like a glance tap (D70).

### Design

**`shared/recipes.ts`**

```ts
| { do: 'show'; topic: string }   // in Step / ChoiceStep
```

- Parse: `topic` is text ≤ `RECIPE_LIMITS.prompt`.
- `describeStep`: "Show you on the screen: {topic}".
- `choiceLabel`: "Show me".

**`shared/policy.ts` `evaluateStep`**: `show` is decided like `glance` (allowed only on tap; never `auto`).

**`shared/show.ts`**

```ts
/** Teach, don't solve: for homework and coursework. */
export function teachPrompt(topic: string): string {
  return `${showPrompt(topic)}

(This is the user's own work to learn from. Mark the METHOD only: number each step with a badge and put a short note beside it ("Take 6 from both sides"). Stop before the final answer. Put a note that says "Your turn" where the answer goes. Never write the answer, the final number or a finished sentence for them, even if asked in the same message.)`
}
```

**`proactive/service.ts` `tapped`**

```ts
if (then.do === 'show') {
  const study = groupOf(recipeId) === 'study' || studyActive(...)   // or a `teach: true` flag on the step
  const prompt = study ? teachPrompt(then.topic) : showPrompt(then.topic)
  const started = this.deps.offRecord?.start(helperId, `Show me: ${then.topic}`, prompt, { glance: true, marks: true }) ?? false
  this.outcome(recipeId, started ? 'ran' : 'failed')
  return
}
```

- `OffRecordChats.start(..., { marks: true })` → `Controller.startProactiveTask` passes `glance: true` (policy `observeOnly`) and does **not** add the glance wrapper prompt. `mark_screen` (`doodle.update`) is display only and already allowed while observe-only; confirm `point` is allowed under `observeOnly` in `policy.ts` (it is look-only).
- Simpler alternative if Kiro prefers: a `teach: boolean` on the step instead of inferring from the group.

**Built-ins (`builtin-recipes.ts`)**

```ts
// builtin-stuck
steps: [{ do: 'say', text: 'You seem stuck on this one. Want me to show you how?', choices: [
  { label: 'Show me', then: { do: 'show', topic: 'Show me how to do the thing I seem stuck on. Teach the method; do not give the answer.' } },
  { label: 'Look at my screen', then: { do: 'glance', question: 'What might I be stuck on? One or two suggestions.' } },
] }]
// builtin-assignment: add first
{ label: 'Show me how', then: { do: 'show', topic: 'Show me how to start this assignment, step by step on the screen. Teach the method; do not write the answers.' } }
```

Add `'Stuck? Want a fresh pair of eyes?'` to `RETIRED_TEXT`.

### UI

No new components. The nudge already renders up to three choices; the marks and bar already exist. The website's homework visual is `site/components/UseCases.tsx` `Homework()`. Marks are badges 1 and 2 with notes, plus a note "Your turn". They use the existing highlighter-style doodle CSS (`overlay/overlay.css`).

### Tests

- `recipes.test.ts`: `show` parses, round-trips, rejects an empty topic; `evaluateStep` never allows `show` untapped.
- `service.test.ts`: tapping Show me on `builtin-stuck` starts an off-record task with `glance: true` and a prompt containing "Stop before the final answer" when study applies.
- `controller.test.ts`: under a `show` tap, a click request is denied `observe_only`; a `mark_screen` doodle shows.
- `templates.test.ts` / `ui-words.test.ts` for the new words.

---

## Gap C: name tag, status words and corner badges on the desktop

This is the biggest visible difference: every Klip on the website wears a pill above its head and, while busy, a badge on its corner.

### What the website shows (exact UI)

From `site/components/Ui.tsx` and `site/app/globals.css` ("App UI" section, line 483 on):

- **Name tag**: a 24 px pill, `border-radius: full`, glass background (`--frame`), `box-shadow: shadow-1 + inset 0 0 0 2px <look color>`. 12 px, 700 weight name; then an **agent chip** (`Kiro` / `Claude` / `Codex`), 500 weight, `surface-2` background, `text-2`; then `· Status` in `text-2`. While acting or typing a small cursor glyph comes first, in `--possess-text`. Status colours: asking → `--ask-text`; acting / typing / moving → `--possess-text`; done → `--done-text`.
- **Status words** (`STATUS_TEXT`): Ready, Looking, Moving, Using your mouse, Typing, Needs you, Done, Stopped, **Chatting**, **Napping**.
- **Corner badge** (`StatusBadge`): a circle at the bottom right of the Klip, 26 % of its size (18–28 px), 2.5 px white border, small shadow. **live** = ember, pulsing (1.1 s); **ask** = dusk; **look** = frost; **done** = green with a check; **stop** = grey with a pause glyph.

### Requirements (EARS)

1. THE overlay SHALL show a name tag above a Klip with its name, its agent's short name (Kiro, Claude, Codex, or "Local" for a model on this Mac) and its status word.
2. THE name tag SHALL show WHILE the Klip works, needs the user, or is hovered, and for `readingMs` after it finishes. It SHALL NOT show while the Klip rests tucked at its edge, unless hovered. (The website shows tags always; in the real app a tag on an idle Klip all day is noise.)
3. THE status word SHALL be one of: Ready, Looking, Moving, Using your mouse, Typing, Needs you, Chatting, Thinking, Napping, Done, Stopped, Hit a problem, Needs setup, derived by the pure function in the design.
4. **Chatting** SHALL mean the agent is streaming a text reply and has no desktop action in flight. **Typing** SHALL mean the current action is `type` or `keys`. **Napping** SHALL mean idle with the sleeping mood.
5. THE overlay SHALL show a corner badge: live while acting, typing or moving; ask while it needs the user; look while looking; done for `readingMs` after finishing; stop for `readingMs` after being stopped.
6. The badge SHALL replace today's cue dot position when both would show; the unread dot keeps its corner (top right).
7. Name tag and badge SHALL be `pointer-events: none` and not `data-hit`, so click-through is unchanged.
8. WITH reduced motion, the live badge SHALL NOT pulse.
9. The panel's agent switcher and the quick bar header SHALL use the same status words (one source of truth).
10. The existing caption (`overlay__caption`) stays for the *what* ("Clicking Submit"); the tag gives *who* and *state*. The caption SHALL NOT repeat the status word.

### Design

**Shared: `app/src/shared/status-tag.ts` (new, pure)**

```ts
import type { GhostStatus } from './ghost-state'
import type { Mood } from './usage'

export type TagStatus = 'ready' | 'looking' | 'moving' | 'acting' | 'typing' | 'asking' | 'chatting' | 'thinking' | 'napping' | 'done' | 'stopped' | 'error' | 'setup'
export type TagBadge = 'live' | 'ask' | 'look' | 'done' | 'stop' | null

export const TAG_WORDS: Record<TagStatus, string> = {
  ready: 'Ready', looking: 'Looking', moving: 'Moving', acting: 'Using your mouse', typing: 'Typing',
  asking: 'Needs you', chatting: 'Chatting', thinking: 'Thinking', napping: 'Napping',
  done: 'Done', stopped: 'Stopped', error: 'Hit a problem', setup: 'Needs setup',
}

export interface TagInput {
  status: GhostStatus
  actionKind: string | null
  /** The last ghost message is streaming. */
  streaming: boolean
  mood: Mood
}

export function tagStatus(i: TagInput): TagStatus {
  switch (i.status) {
    case 'asking': return 'asking'
    case 'acting': return i.actionKind === 'type' || i.actionKind === 'keys' ? 'typing' : 'acting'
    case 'moving': return 'moving'
    case 'observing': return 'looking'
    case 'thinking': return i.streaming ? 'chatting' : 'thinking'
    case 'done': return 'done'
    case 'aborted': return 'stopped'
    case 'error': return 'error'
    case 'offline': return 'setup'
    case 'idle': return i.mood === 'sleeping' ? 'napping' : 'ready'
  }
}

export function tagBadge(s: TagStatus): TagBadge {
  return s === 'acting' || s === 'typing' || s === 'moving' ? 'live' : s === 'asking' ? 'ask' : s === 'looking' ? 'look' : s === 'done' ? 'done' : s === 'stopped' ? 'stop' : null
}

export const AGENT_SHORT: Record<string, string> = { kiro: 'Kiro', claude: 'Claude', codex: 'Codex', local: 'Local' }
```

Property tests: `tagStatus` is total over every `GhostStatus` × actionKind × streaming × mood; `asking` always wins; `napping` only when idle; `tagBadge` is never `live` unless status is acting, typing or moving.

`Ghost.tsx` `STATUS_LABELS` becomes a re-export built from `TAG_WORDS` for the statuses it covers, so the panel, quick bar and overlay never disagree (requirement 9).

**Renderer: `app/src/renderer/overlay/Nametag.tsx` (new)**

```tsx
import type { CSSProperties } from 'react'
import { AGENT_SHORT, TAG_WORDS, type TagStatus } from '@shared/status-tag'

export function Nametag({ name, agent, status, look }: { name: string; agent: string | null; status: TagStatus; look: string }) {
  return (
    <span className="nametag" data-status={status} style={{ '--ring': `var(--look-${look})` } as CSSProperties} aria-hidden="true">
      {(status === 'acting' || status === 'typing') && (
        <svg className="nametag__desk" viewBox="0 0 16 16" width="12" height="12"><path d="M3 1.5v11.2l3.1-2.9 2.1 4.7 2-.9-2.1-4.6h4.3z" fill="currentColor" /></svg>
      )}
      <span className="nametag__name">{name}</span>
      {agent && AGENT_SHORT[agent] && <span className="nametag__agent">{AGENT_SHORT[agent]}</span>}
      <span className="nametag__state">{TAG_WORDS[status]}</span>
    </span>
  )
}

export function StatusBadge({ kind }: { kind: 'live' | 'ask' | 'look' | 'done' | 'stop' }) {
  return (
    <span className={`badge badge--${kind}`} aria-hidden="true">
      {kind === 'done' && <svg viewBox="0 0 16 16"><path d="M4 8.4l2.6 2.6L12 5.4" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>}
      {kind === 'stop' && <svg viewBox="0 0 16 16"><path d="M6 5v6M10 5v6" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" /></svg>}
    </span>
  )
}
```

**`Overlay.tsx` `GhostActor`**

```tsx
const tag = tagStatus({ status: ghost.status, actionKind: ghost.actionKind ?? null, streaming: session.messages.at(-1)?.streaming === true && session.messages.at(-1)?.role === 'ghost', mood })
const badge = tagBadge(tag)
const showTag = !tucked && (working || approval || hovered || linger !== null) || (tucked && hovered)
// in the JSX, inside .overlay__ghost, before the lean wrapper:
{showTag && <span className="overlay__tag"><Nametag name={session.name} agent={session.backend ?? null} status={tag} look={session.look} /></span>}
// inside .overlay__float, after the button:
{badge && !tucked && <StatusBadge kind={badge} />}
```

`session.backend` is already on `SessionView` (the quick bar uses `session.backend ?? snap.setup.selected`). For a task routed to a local model, pass `'local'`; that needs `task.local` exposed on `SessionView` as `runsLocal: boolean`.

**CSS: `renderer/overlay/overlay.css`** (website values mapped to the app's tokens)

```css
.overlay__tag {
  position: absolute;
  bottom: calc(100% + var(--space-1));
  left: 50%;
  translate: -50% 0;
  pointer-events: none;
  animation: rise var(--dur) var(--ease-out);
}
.overlay__ghost[data-low] .overlay__tag { bottom: auto; top: calc(100% + var(--space-1)); }

.nametag {
  display: inline-flex; align-items: center; gap: var(--space-1);
  height: 24px; max-width: 260px; padding: 0 var(--space-2);
  border-radius: var(--radius-full);
  background: var(--surface-1);   /* what the overlay's bubbles use */
  box-shadow: var(--shadow-1), inset 0 0 0 2px var(--ring);   /* --ring: var(--look-<look>), set inline per Klip */
  color: var(--text-1); font-size: 12px; font-weight: 700; line-height: 1; white-space: nowrap;
}
.nametag__name { overflow: hidden; text-overflow: ellipsis; }
.nametag__agent { flex: none; padding: 3px 6px; border-radius: var(--radius-full); background: var(--surface-2); color: var(--text-2); font-weight: 500; }
.nametag__state { flex: none; color: var(--text-2); font-weight: 500; }
.nametag__state::before { content: '·'; margin-right: var(--space-1); }
.nametag[data-status='asking'] .nametag__state { color: var(--ask-text); }
.nametag:is([data-status='acting'], [data-status='typing'], [data-status='moving']) .nametag__state,
.nametag__desk { color: var(--possess-text); }
.nametag[data-status='done'] .nametag__state { color: var(--done-text); }

.badge {
  position: absolute; right: -4%; bottom: 4%;
  display: grid; place-items: center;
  width: 26%; min-width: 18px; max-width: 28px; aspect-ratio: 1;
  border: 2.5px solid #fff; border-radius: 50%;
  box-shadow: 0 1px 3px rgb(20 12 50 / 0.3);
  pointer-events: none;
}
.badge svg { width: 72%; height: 72%; }
.badge--look { background: var(--look-frost); }
.badge--live { background: var(--look-ember); animation: badge-live 1.1s ease-in-out infinite; }
.badge--ask { background: var(--look-dusk); }
.badge--done { background: var(--done-text); }
.badge--stop { background: var(--text-3); }
@keyframes badge-live { 50% { transform: scale(1.12); } }
@media (prefers-reduced-motion: reduce) { .badge--live { animation: none; } }
```

Tokens used exist today: `--surface-1`, `--surface-2`, `--shadow-1`, `--text-1/2/3`, `--look-*`, `--ask-text`, `--possess-text`, `--done-text`, `--radius-full`, `--space-1/2`, `--dur`, `--ease-out`. `css-tokens.test.ts` fails on raw colours, so `#fff` on the badge border either moves to a token or goes on that test's allow list, as the website does. Keep `overlay.css` under the 800-line cap enforced by `css-tokens.test.ts`; split it into `overlay-tags.css` if needed.

**Panel and quick bar**: replace their local status strings with `TAG_WORDS[tagStatus(...)]` (the agent switcher in `Panel.tsx`, the header in `QuickBar.tsx` that uses `STATUS_LABELS`).

### Tests

- `status-tag.test.ts` with the properties above.
- `overlay-layout.test.ts`: the tag stays inside the display area at all four edges (uses `areaFor`).
- `glass-contrast.test.ts`: tag text meets contrast on glass in light and dark.
- Manual: start a task and see "Wisp · Claude · Using your mouse" with a pulsing ember badge; ask a question and see "Needs you" with a dusk badge; leave it idle 10+ minutes and hover to see "Napping".

---

## Gap D: crew, from Labs to a real feature (decision needed)

### What the website shows

Use case "A busy day": four Klips with jobs. Cinder *Leads* (crown), Wisp *Digs up answers*, Bramble *Writes them up*, Mallow *Files them away*. Copy: "A whole crew, at once. One Klip leads and hands out the work. Only one uses the mouse at a time."

### Today

Crew works (`leadPrompt`, `crew_assign` / `crew_wait`, `pickHelper`, the desktop lease), but only when **Settings → Labs → Team up** is on (`controller.ts:364`, default off). The Team up tool in the + menu is hidden otherwise (`visibleTools(snap.labs.crew)`).

### Options

1. **Graduate it** (recommended if the owner is happy with crew quality): `labs.crew` defaults to on for new installs. Existing installs keep their saved choice. Move Team up out of Labs into the + menu permanently. Add a one-line explainer in the empty chat ("Team up: this Klip leads and hands parts to your other Klips"). Record a decision.
2. **Keep it in Labs and change the website**: the use case says "In Labs: a whole crew, at once."

### Requirements if graduating (EARS)

1. WHEN Klip starts with no saved Labs setting, THE crew feature SHALL be on.
2. WHERE the user saved Team up off, THE system SHALL keep it off (proactive-mode requirement 2.4 style).
3. THE + menu SHALL show Team up whenever the user has 2 or more Klips; with one Klip it SHALL say "Add a second Klip to team up."
4. Each Klip's role line (its "job") SHALL show under its name in the agent switcher, as the website does ("Leads", "Digs up answers").
5. Only one Klip SHALL hold the desktop at a time (unchanged, the lease).

---

## Gap E (optional): wardrobe as a "Properties" inspector

The website's Crew section shows a Figma-like inspector beside a big Klip. It has **Name** (text), **Color** (six swatches: Mist, Frost, Ember, Moss, Dusk, Rose), **Runs on** (Kiro CLI, Claude Code, Codex), **Costume** and **Hair** (selects, locked items show their hint, e.g. "Witch hat (let an agent use your Mac once)"). Under it: "In the app, you earn these: …". Source: `site/components/Wardrobe.tsx`, `Closet.tsx`.

In the app these live on two pages, Profile (name, colour, agent) and Wardrobe (grid). Matching the website is a layout change only:

- New `renderer/panel/Properties.tsx` that composes the existing controls: name input, colour swatches from `LOOKS`, agent select, costume and hair selects built from `ITEMS` and `towards()` for locked hints.
- Keep the grid as a "See all" view.
- No new IPC: `renameGhost`, `setGhostLook`, `setGhostBackend`, `equipCostume`, `equipHair` already exist (`preload/index.ts`).

Do this only if the owner wants the panel to look like the site; it adds no capability.

---

## Copy that already matches (no change needed)

Tip words ("That window's been waiting two minutes. Read it for you?", "Copied a tracking number. Check on that package?", "Long read? Want a 3-line TL;DR?", break "Done / In 10 min", unread "Help me catch up"), the marks bar ("Klip marked N things · Hide · Next · Clear"), the wardrobe names and hints, and the Halloween names.

## Out of scope

- The website's roaming Klip (`site/components/Playground.tsx`) and its `data-roam` speech lines are website-only.
- The hero "Live demo" (`HeroScene.tsx`) is a scripted animation of the copy-loop tip plus a desktop task; the app already does both.

## Suggested spec split for Kiro

1. `klip-nametags` (Gap C): requirements, design and tasks from this brief. Pure `status-tag.ts` first, then overlay, then panel and quick bar.
2. `show-me-how` (Gap B): the `show` step, the teach prompt, two built-ins and their migrations.
3. `about-you` (Gap A): the page, storage, `aboutBlock`, the form-fill prompts.
4. `crew-out-of-labs` (Gap D): after the owner picks option 1 or 2.
5. `wardrobe-inspector` (Gap E): optional.
