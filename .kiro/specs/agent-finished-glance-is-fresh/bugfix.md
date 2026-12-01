# agent-finished-glance-is-fresh: bugfix requirements

## Introduction

When the user's agent CLI finishes, Klip offers "{agent} finished. Want ideas for what's next?" with one choice, "Look at my screen". Tapping it runs a glance: a fresh incognito task that takes a screenshot and answers. The task itself already starts a new CLI conversation (`OffRecordChats.fresh` drops the old backend and folder), so the glance's answer is not built from old context.

The defect is in what the user sees. The ghost's normal, saved chat stays on screen, and the fresh glance is tucked into a small collapsed "Incognito" section below it. The user reads the ghost's old reply from an earlier chat as if it were the answer to "what's next?", and never notices the fresh answer under the fold. A glance also only looks: it can describe next steps but cannot offer to carry one out, even when the user would want it to.

Reported: "Claude Code is done, want me to look at your screen for what's next. I click yes, then it shows a chat bubble of its previous response from a long time ago. It should start a new session, look at the screen, suggest what to do next, then ask if it should take over."

## Glossary

- **Glance**: a look-only task started from a tapped offer. Enforced look-only by the policy engine (`observeOnly`), so it never clicks, types or opens an app.
- **Off-the-record (incognito) chat**: the separate, memory-only thread a tapped offer runs in, with its own CLI conversation (`OffRecordChats`). Kept apart from the ghost's saved chat and forgotten when the lid closes.
- **Normal chat**: the ghost's saved `session.messages`, shown in the panel by default.
- **Take-over offer**: the existing `[[needs-remote-control]]` mechanism (`shared/remote-offer.ts`). The agent ends a reply with the marker; Klip strips it and shows one button that turns on Remote control and runs the task. The policy engine and approvals are untouched (D61).

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN the user taps "Look at my screen" on the agent-finished offer, THEN the panel keeps showing the ghost's normal saved chat (`session.messages`), which may hold replies from an unrelated earlier chat.

1.2 WHEN the fresh glance runs off the record, THEN its messages appear only inside a collapsed `<details>` labelled "Incognito", below the normal chat, so the fresh answer is easy to miss and the old reply reads as the current one.

1.3 WHEN a glance answers, THEN it can only describe next steps. There is no path for it to offer to take over, because the take-over offer (`offerRemote`) is applied only to the normal chat, never to an off-the-record glance.

### Expected Behavior (Correct)

2.1 WHEN the user taps "Look at my screen" on the agent-finished offer, THEN the panel SHALL present the glance as its own fresh view, not mixed under the ghost's saved chat. No reply from an earlier chat SHALL be visible in that view.

2.2 THE fresh glance SHALL continue to run as it does today: a new incognito CLI conversation (`OffRecordChats.fresh`), nothing carried over, forgotten when the lid closes.

2.3 WHEN the glance has looked, THEN its reply SHALL suggest what to do next, and WHEN a sensible next step needs clicking, typing, scrolling or opening an app, THEN the reply SHALL end with the take-over marker so Klip shows one "Turn on Remote control and do it" button.

2.4 WHEN the user taps that button, THEN Klip SHALL turn on Remote control and run the suggested step under the usual policy and approvals (D61). The policy engine SHALL NOT be weakened: the glance stays look-only; the button is the user's own click that turns acting on.

### Unchanged Behavior (Regression Prevention)

3.1 Routine and action runs (`runOf` is truthy) SHALL CONTINUE TO take the whole chat screen as `RoutineRun`.

3.2 A glance started another way (the quick bar's "About my screen", the explain-error starter) SHALL CONTINUE TO work, and SHALL get the same fresh-view presentation when it runs off the record.

3.3 The normal chat and its saved history SHALL be untouched by a glance: nothing from the glance is written to `session.messages` or the store.

3.4 The incognito privacy promise SHALL hold: a glance's messages stay in memory only and are wiped on lid close and on "Wipe now".

3.5 A glance SHALL stay look-only in the policy engine. The take-over button, not the glance, is what enables acting.
