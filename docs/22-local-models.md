# Design: Local models (Ollama)

Status: **phase 1 built** (policy, Ollama client, Settings page, install and prepare, launch settings for Claude Code and Codex, routing at task start). **Checked:** Claude Code and Codex both send their requests to the address Klip gives them, with no cloud key or login (tested against a stand-in server). **Not yet run end to end with a real task on a local model.** HLD decision: D71. Builds on text-first looks (D70), proactive mode (`docs/09`, `docs/10`), habit memory (`docs/20`) and the agent CLIs (D1, D2).

## 1. Why

Today anything an agent sees goes to the company behind the AI app (`docs/02` tenet 5, D70). Text-first and the image approval shrink that, but they cannot reach zero: the text of a screen, a page or a document still leaves. A model that runs on the Mac can reach zero. Not every task needs a cloud model, and the most private ones (what Klip noticed, how someone uses their Mac, what is on their screen) should not need one.

So: **local models are optional, safer and more private when present, and the background jobs about the person use one by default. When the user explicitly asks Klip to look at their screen, they have chosen to share it, so that uses their AI app.**

## 2. What "local" means here

A model served by [Ollama](https://ollama.com) on this Mac, at `127.0.0.1`. Klip talks to it only on the loopback address. It does not accept a remote address: a model on another machine, or one with a cloud suffix, is not local and is not treated as local. Nothing about a local run is sent anywhere except by the model's own code on this Mac; Ollama itself fetches a model from its library only when the user installs one.

## 3. Two ways Klip uses a local model

| | Through the agent CLI | Direct (Klip asks Ollama) |
|---|---|---|
| What | A full agent run: tools, Remote control, the whole task loop | One question, one answer, no tools |
| How | Claude Code pointed at Ollama's Anthropic-compatible API, or Codex in its local-provider mode, with Klip's own MCP server as before | A request to `127.0.0.1:11434` from Klip's main process |
| Used for | Tapped offers, About my screen, Break this down, Remote control if the user chooses | Wording and ranking offers, classifying a screen from its tags, summarising habits, describing an image so text can go instead |
| Phase | 1 (built) | 2: built for summarize, classify and word (D75); not yet used by a feature |

The agent CLI path is the one that matters first, because every existing feature already runs through it, and the policy engine, approvals, text-first looks, scan and limits all stay exactly as they are.

## 4. What gets a local model: four kinds of work

Work is sorted by how private it is, by Klip's code from how the task was started, never by the model.

| Kind | What it is | Default |
|---|---|---|
| **Habits** | Learning how someone uses their Mac; the habit file (`docs/20`) | Local when installed |
| **Offers** | A tapped offer from what Klip noticed: a stuck dialog, an unfinished form, a copied tracking number, a copy-paste loop | Local when installed |
| **Looking** | About my screen, Break this down, Hey Klip's look: the agent reads the screen or a page and answers | **My AI app**: the user asked for it, so we assume they are fine sharing it (D70 still asks before an image) |
| **Everything else** | Normal chat, and Remote control driving apps | The agent's own AI app |

Each kind has one switch with three values:

- **Local when installed** (the default for Habits and Offers: they run in the background, so slow is fine, and they are about the person, not about a task they asked for). Runs on the local model if there is one. If there is none, it runs on the AI app as today, and says so (section 6).
- **Local only.** Never leaves this Mac. If there is no local model, the offer is not made and the task does not start, with the reason.
- **My AI app.** Uses the cloud model. For Habits and Offers this shows a warning when it is chosen from Settings: "This sends what Klip noticed to {company}. A local model keeps it on your Mac. Use my AI app anyway / Keep it local."

**Looking and Everything else** default to the AI app. Looking is explicit: the user pressed the button or said the words, and waiting on a slow, weaker model for something they are watching is the wrong trade. Driving a desktop over many steps is where small local models are weakest. Either can be switched to a local model with no warning, because that is the safer direction.

## 5. Settings → Local models

A page of its own, in the App group, after Voice.

1. **Status line.** One of:
   - *Ollama isn't installed.* "Install Ollama" (underlined link to ollama.com/download).
   - *Ollama is installed but not running.* "Open Ollama".
   - *Running, no model.* "Get a local model" button.
   - *Ready: gemma4:12b* with its capabilities in words: "Can use tools. Can read images."
2. **Get a local model** button. Shows the model, its size and "Downloads about 7.7 GB from Ollama's library. This is the only time Klip asks Ollama to go online." **Download** starts `pull` with a progress bar and a Cancel. It runs only after this click.
3. **Which model.** A list of installed models with a badge for what each can do (tools, images, context size). One is chosen for Klip. A model without tools cannot be chosen for a task that uses tools; it is listed with the reason.
4. **Make it ready for Klip.** A model's default memory window is often too small for an agent. A button creates a copy, `klip-<name>`, with a 32,768-token window, which is a few kilobytes on disk and shares the weights. It is done once, shown as a step, and the original is untouched.
5. **The four switches** from section 4, each with a one-line reason.
6. **Fine print** (always visible, not a tooltip):
   > A local model runs on your Mac, so what it reads never leaves. Habits and offers use one when you have it: they run in the background, so it doesn't matter if they are slow, and they are about you, not about a task you asked for. When you ask Klip to look at your screen, it uses your AI app, because you chose to share it. Local models are smaller, so they are slower and make more mistakes on long tasks. Klip never sends anything to Ollama except from this Mac.

Where else it shows up (small, never blocking):

- **Settings → Privacy** ("Sent to your AI app") ends with an underlined "Get a local model, so it never leaves your Mac" link when none is installed, and says "Running on {model}, on this Mac" when one is in use.
- **Settings → Assistant** shows the same underlined link under the status line when none is installed.
- **A run on a local model** starts with one line in its chat: "Running on {model}, a model on this Mac. Nothing in this task leaves it." **A private kind that fell back to the AI app** starts with one line saying why, with "Settings → Local models". The badge on the run screen and a line under the reply are phase 2.
- **The first-use Remote control notice** (D56) will add "Nothing leaves this Mac while a local model is on" (phase 2).

### 5.1 Local as an agent's AI app

An agent's profile has **Local** next to Kiro, Claude Code and Codex. Picking it sets the agent to run every task on the local model, with no cloud fallback (all four kinds become Local only for that agent). Klip carries the request through the first installed CLI that can point at Ollama (Claude Code, else Codex; Kiro can't), so a cloud sign-in problem with that CLI does not stop a Local agent; it only needs to be installed. With no model ready, the task is not sent and the chat says why. Picking any other AI app turns Local off. The note under the picker says which model it runs on, and the page links to Settings → Local models.

**Local as the default.** Settings → AI app lists **Local** under the installed apps. Picked there, every agent set to Default runs as above; an agent with its own pick keeps it. Picking another app there turns it off. Stored as `localDefault`.

## 6. When there is no local model

Never a dead end and never a nag. Each private kind falls back to the AI app exactly as today, and Klip says so once per run in one line with the underlined link. It never says more than that and never repeats within a run. "Local only" is the one setting that turns something off, and the user chose it.

## 7. Routing, in code

`shared/local-models.ts` (pure, tested):

- `kindOf(task)` from how Klip started it: a tapped offer is Offers; Glance, Break this down and Hey Klip's look are Looking; the rest is Work. A habit job is Habits. `warnsOnCloud(kind)` is true for the kinds that default to local.
- `resolveRoute(kind, prefs, available)` returns `{ where: 'local' | 'agent' | 'blocked', model, notice }`. `blocked` only for Local only with nothing installed.
- `suitability(model, need)` says whether a model can do a job: tools for agent runs, images for looks that need one, a window of at least 32,768 tokens for an agent run.
- `warningFor(kind, route)` is the text shown when a private kind is set to the AI app.
- `delegation(job, prefs, available)` (used from phase 3): which model a delegated job runs on. Classifying a screen from tags, summarising and wording are local-capable; planning and acting stay on the agent's model unless the user chose otherwise.

The routing happens in Klip's main process where a task starts, from facts Klip holds. The model has no say in it, and a file or a page cannot change it (rule 6). Policy, approvals, text-first looks, scans, limits and the 60-second expiry are the same for a local run.

### 7.1 Launch settings (phase 1)

- **Claude Code.** The same arguments as today, plus in the child's environment: `ANTHROPIC_BASE_URL=http://127.0.0.1:11434`, `ANTHROPIC_AUTH_TOKEN=ollama`, an empty `ANTHROPIC_API_KEY`, the model set for the opus, sonnet and haiku roles (so background calls use the local model too), and the switches that stop non-essential traffic to Anthropic. The user's own Anthropic login is not used for that run.
- **Codex.** The same arguments as today, plus a provider given on the command line (Klip already passes `--ignore-user-config`, so the user's own config is not read): base URL `http://127.0.0.1:11434/v1`, the Responses wire format, and `-m <model>`.
- **Kiro CLI** has no local option and is never offered one.
- A local run does not need the image approval of D70: nothing leaves. A task that asks for an image is allowed, and the model must be able to read images or the image is withheld with the reason.

### 7.2 The Ollama client (phase 1)

`main/ollama.ts`. Loopback only: any base URL whose host is not `127.0.0.1`, `::1` or `localhost` is refused, as is a redirect to another host. Requests have timeouts and size caps and every response is checked field by field before use. It does `GET /api/tags` (installed models), `POST /api/show` (capabilities and window), `POST /api/pull` (install, streamed progress), `POST /api/create` (the 32,768-token copy) and nothing else: Klip never removes a model.

## 8. Privacy and safety

1. **Loopback only.** The client refuses anything else, in code and in a test.
2. **Install is a click.** Nothing is downloaded unless the user presses Download; the card says the size and where it comes from.
3. **No telemetry.** Klip sends nothing to Ollama but model names, prompts and images for a local run, all on loopback.
4. **A local model is still untrusted.** Its output is data (rule 6). It cannot change the route, the policy or an approval. A small model is more easily fooled by text on a page, so Remote control on a local model keeps every approval.
5. **No silent downgrade.** Klip never moves a task from local to the AI app without saying so, and never moves a "Local only" task at all.
6. **A claim of "local" must be true.** The badge shows only when the route resolved to a model reached at a loopback address.
7. **What a local model costs.** Slower, less capable, uses memory (a 12B model is about 8 GB). Klip says so in the fine print and does not hide it.

## 9. Testing

- **Property (fast-check):** the route for a private kind is never `agent` when the switch is Local only; `blocked` exactly when Local only and nothing suitable; a non-loopback host is always refused; `resolveRoute` never returns a model that fails `suitability`.
- **Client:** a fake `fetch` for every endpoint, including malformed, oversized, slow and redirected replies.
- **Launch settings:** the Claude Code environment and the Codex arguments are pure and checked, including that no secret is in argv and the Anthropic key is empty.
- **Manual (not yet done):** one Remote control task, one About my screen and one tapped offer on `gemma4:12b`, watching `ollama ps` and a network monitor for any outbound connection.

## 10. Phases

1. **Built.** Policy, client, Settings page, install and prepare, launch settings, routing at task start for Offers, Looking and Work, the start-of-run line, and the underlined links (Settings → Privacy and Assistant). An offer is not made when Offers is on Local only and nothing local can run it.
2. **Next.** The run-screen badge, the Remote control notice line, and direct calls (section 3): local wording and ranking of offers; local summaries for habit memory; **local eyes**: when a cloud agent asks for an image and the user prefers, Klip describes the window with the local vision model and sends the text instead of the image.
3. **Later.** Delegation between models inside Team up (`delegation` in section 7), per-agent model choice, and LM Studio or llama.cpp as other loopback servers.

## 11. Open questions

1. **Which model to recommend.** `gemma4:12b` is what this Mac has: tools, images, a 262,144-token window, about 7.7 GB. A smaller one for 8 GB Macs is not chosen yet. The recommendation is one constant and easy to change.
2. **Looking defaults to the AI app** (decided): it is an explicit request, the user is watching, and a local model answers more slowly and more weakly. Switching Looking to local is one tap and shows no warning.
3. **Codex on Ollama** needs the Responses wire format. It is in the launch settings but has not been run here.
