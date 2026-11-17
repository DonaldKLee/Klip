# Design: talk with Klip

Status: implemented. HLD decision: D47. Builds on dictation in `docs/04-crew-voice-glance.md` §2.

Klip already took dictation, but only into a text box, and the mic didn't work on a fresh Mac. This change fixes the mic and turns voice into a short conversation you can have while you keep working: Klip says when an agent finishes, needs your OK or has a tip, and you answer out loud.

## 1. Why the mic didn't work

Dictation ran Apple's Speech framework in a Python child process. A child process has no bundle of its own, so macOS sends the Speech Recognition prompt to Electron's (it has no `NSSpeechRecognitionUsageDescription` in development). The `requestAuthorization` callback then never returns. The helper sat in `starting` forever with no error. Reproduced: `{"cmd":"start"}` produced no output with Speech authorization `not determined`.

The fix removes the Speech Recognition permission entirely. Voice in now needs only the microphone, which Electron already asks for in Klip's name.

## 2. Engines (chosen to stay light)

| Part | Choice | Why | Cost |
|---|---|---|---|
| Speech to text | [faster-whisper](https://github.com/SYSTRAN/faster-whisper) `base.en`, int8, CPU, 4 threads | MIT. Accurate on short answers and fully offline after the first download. No Speech Recognition permission. | 140 MB model, once. About 300 MB of memory **only while voice is in use**: the helper exits after 3 idle minutes. Under 1 s to transcribe a short answer on Apple silicon. |
| Microphone | [sounddevice](https://python-sounddevice.readthedocs.io/) (PortAudio) | MIT. A 16 kHz mono stream with 30 ms frames, without pulling in PyAudio's build. | A few MB. |
| End of speech | `ghost_hands/core/endpoint.py`, energy-based, adaptive floor | Pure and property-tested. Calibrates on the room's first 250 ms, so it works on loud and very quiet mics alike. | Nothing. |
| Text to speech | macOS `say` | Already on every Mac. No model in memory, uses the voices the user installed, and stops instantly on `SIGTERM`. | Nothing. |

Considered and not used:
- Apple Speech framework: the permission bug above. Kept behind `KLIP_DICTATION_ENGINE=apple`.
- Vosk: lighter, but noticeably worse on names and punctuation.
- whisper.cpp: same model, but it needs a native build per Mac.
- Picovoice: not open source.
- Piper and Kokoro TTS: better voices, but another 60 to 300 MB model and a runtime always in memory. `say` with a Premium voice from Spoken Content is close enough.

The speech packages are an optional `voice` extra in `ghost-hands/pyproject.toml` (pinned versions). `uv run --extra voice` installs them the first time someone talks, so people who never turn voice on never download them.

## 3. What it does

Settings → Voice, **Talk with Klip** (off by default):

| Moment | Klip says | Then | Your answer |
|---|---|---|---|
| A task ends | A sentence or two of the reply (code, links and markdown left out, 260 characters at most) | Listens about 6 s (**Listen for my answer**) | Anything you say goes to that agent. A plain "no" counts only if the reply ended with a question. "Stop" ends it. |
| A tip appears | The tip's text, plus "Want a hand?" if it wasn't a question | Listens about 6 s | "Yes" taps its first real choice. "Yes, put them in the Q3 sheet" also fills the direction box. "No" or "not now" counts as Not now. |
| An approval card | "Pumpkin wants to click Submit in Safari. Yes or no?" | Listens up to 10 s, only with **Answer approvals by voice** on | A clear yes or no resolves the card. Anything unclear leaves it for a click. |
| Any time | | | Press ⌥⇧Space (push to talk, unchanged). It also interrupts Klip mid-sentence. |

**Talk by default with Option+Space** (Settings → Voice, off by default, needs Talk with Klip). Option+Space turns the microphone on and sends what you say when you pause. Klip reads the reply aloud, then the microphone comes on again for 3.5 seconds (`FOLLOW_UP_WAIT_S`) and turns off if nobody speaks; saying something sends it to the same agent and the loop repeats. Turning it on makes replies spoken and listened to even if **Read replies aloud** or **Listen for my answer** are off. ⌥⇧Space and ⌥Space swap: ⌥⇧Space opens the typing bar. Pressing the key while Klip speaks interrupts it, as push to talk always does. The microphone pill is shown whenever it is listening.

**Ending a message, tidying it, and hold to talk.** (1) When the mic was started by the shortcut (⌥⇧Space, or ⌥Space in voice-first mode), a **3 second pause** ends the message and sends it (`DICTATION_PAUSE_S` in `shared/dictation-clean.ts`, sent to ghost-hands as `pauseS`). Klip's own listening for an answer keeps its shorter pauses. (2) **Tidy what I say** (Settings → Voice, on by default): before a dictated message is shown and sent, `tidyTranscript` removes "um/uh/er", stutters ("the the") and comma-set fillers ("you know,", "I mean,"), and drops empty openers ("okay so"); then, if Ollama is running with a model, a local `tidy` job fixes grammar and punctuation (4 second limit). `acceptTidy` throws the model's answer away if it is empty, several lines, much longer or shorter, or a reply instead of a rewrite, and the plain-code version is used. The words never go to the AI app or the cloud for this. (3) **Hold to talk:** press and hold the mic button in the quick bar (or hold ⌘D) for 300 ms, speak, and let go to send; a short click or tap still toggles as before. A held mic has no pause timer. Not built: holding the global ⌥Space itself (macOS global shortcuts report presses but not releases).

One thing at a time, by priority: approval, then tip, then reply. A more important cue cuts off a less important one; the cut-off reply is still in the chat. Only the newest reply per agent is queued.

**Read aloud.** Every finished reply has a Read aloud button next to Copy (it shows on hover). It works with voice conversation off, uses the voice picked in Settings → Voice, says the reply as plain words (code, links and tables left out, up to 2,000 characters), and never listens afterwards. Pressing it again, the pill's Stop, Esc or Stop all ends it. The renderer sends only a session id and a message id; main looks the text up, so the renderer can't make Klip say something else. An approval or tip still cuts in over it when voice conversation is on. The same rules as above apply: text goes in on stdin, and nothing is stored.

## 4. Rules (enforced in code)

1. **Same doors as a click.** Every spoken answer calls `resolveApproval`, `proactive.choose`, `proactive.dismiss`, `proactive.submitDetails` or `sendPrompt`. The policy engine, the 60-second expiry (security rule 5) and look-only rules apply unchanged. Voice adds no new way to act.
2. **Approvals by voice are opt-in, strict and never firm.** Off by default. `parseAnswer(text, strict=true)` returns yes only for a yes phrase with at most three more words, none of them "no", "not", "don't", "never", "wait", "stop", "cancel" or "but". A `firm` ask (`editor_unknown_focus`, where Full access doesn't waive it either) is never answerable by voice. `ApprovalRequest.firm` carries this from the verdict.
3. **No typed text out loud.** Klip says actions with `describeAction`, which only has the length of typed text. The approval `preview` is never spoken (security rule 8).
4. **The mic is always visible.** A pill under the menu bar shows "Listening…", what was heard and a level ring, plus Stop. Listening turns itself off after the wait. Esc, Stop all, any abort and turning voice off all hush Klip at once (tenet 2).
5. **Nothing kept.** Audio stays in memory and is dropped after each answer. The voice watch keeps only the ids of approvals, tips and replies already spoken. No transcripts are stored beyond what is sent to an agent as a normal message.
6. **Untrusted text is only spoken.** Replies and tips are model output. Klip may read them aloud but never parses them as commands. `say` reads the text from stdin, so a reply starting with `-` can't become an option.
7. **Local.** The model download from Hugging Face is the only network call, on first use, with telemetry off.

## 5. Code

| File | Role |
|---|---|
| `ghost-hands/src/ghost_hands/core/endpoint.py` | Pure end-of-speech detection (Hypothesis-tested) |
| `ghost-hands/src/ghost_hands/local_dictation.py` | The engine: mic → buffer → partials → final. Same NDJSON protocol as before, plus `endpoint`, `waitS`, `maxS` on `start` and a `note` event. Mic and model are injected (fakes in `tests/test_local_dictation.py`). |
| `ghost-hands/src/ghost_hands/stt.py`, `macos/mic.py` | faster-whisper and sounddevice wrappers |
| `app/src/shared/voice.ts` | Settings, `parseAnswer`, `spokenSummary`, `approvalLine`, `voiceCues` (fast-check-tested) |
| `app/src/main/voice.ts` | `VoiceHost`: queue, priority, speak → listen → answer (tested with fakes) |
| `app/src/main/speak.ts` | `say` speaker and the voice list |
| `app/src/main/dictation.ts` | One helper, two owners: `ui` (push to talk) wins over `voice` |
| `app/src/renderer/panel/VoicePage.tsx`, overlay `VoicePill` | Settings and the on-screen indicator |

## 6. Properties

- Endpointer (Hypothesis): at most one end event, nothing after it; ended only after started; steady noise at any level is never speech; warm-up zeros don't set the floor.
- `parseAnswer` (fast-check): strict never says yes when any doubt word follows; anything starting with a no is never a yes; never throws.
- `spokenSummary`: never longer than the limit; never contains code fences, URLs or markdown marks.
- `voiceCues`: the first snapshot says nothing; the same snapshot twice says nothing new; a firm ask is never answerable.
