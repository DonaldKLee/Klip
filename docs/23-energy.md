# Energy: Klip should cost almost nothing while you aren't using it

Status: **built, not measured on a Mac.** HLD decision: D72. Typecheck clean; 1167 app tests and 311 ghost-hands tests pass. The sandbox I built it in can't run Electron, so no battery or CPU number was taken before or after: the savings below are from reading the code, not from a measurement.

## 1. Where the power went

Habit memory and proactive mode are not the main cost. Habit memory writes a line when something happens and does nothing between events. What ran all day, with nothing happening:

| Cost | Why it hurts | Was |
|---|---|---|
| The overlay | A full-screen transparent window with several looping animations (float, breathe, tail swish, blink, dangling feet, mood motion) and a `requestAnimationFrame` loop that never stopped. macOS recomposites the whole window every frame. | 60+ frames a second, always |
| Windows that never sleep | `backgroundThrottling: false` on every window, including the hidden panel and quick bar. | Hidden windows kept full-speed timers |
| The sensor helper (proactive mode) | A Python process sampling every 2 s: a window-list scan, up to three accessibility queries on the front app, an `ioreg` process launch for the lid, and a walk over every camera and the default microphone. | ~0.5 wakeups a second, plus a process launch every 2 s |
| Small timers | Agent signals polled every 2 s on top of a file watcher; eye-follow repainted on every mouse move anywhere. | Wakes for nothing |

## 2. What changed

**Calm overlay** (`shared/calm.ts`, pure, property tested). After 20 s with nothing happening (5 s on battery) every looping animation pauses where it is and the agents only blink, once every 4 to 9 s. Anything real ends it at once: a task, an approval, a tip or bubble, a drag, a hover, the microphone, Pause. Reduced motion: no blinking at all. This does not touch tenet 1: a *working* agent is never calm, and its motion is still driven by real events.

**The frame loop stops at rest.** `requestAnimationFrame` runs only while something moves (a trip, a drag, a scan, the lean settling) and restarts on the next destination. A resting agent costs no frames. Transforms are written only when they change.

**Throttling on.** The panel and quick bar throttle when hidden. Only the overlay stays unthrottled, because it shows every action as it happens.

**A lazier sensor** (`ghost_hands/sense.py`). Samples every 2 s while you use the Mac, every 6 s after a minute with no input (10 s on battery), every 15 s after five minutes. A cheap idle-time check wakes it early on any key, click or pointer move. The lid is read every 15 s and the microphone and cameras every 6 s, not every sample (sleep and screen lock still wipe at once through the OS events). The focused window is asked of the app once per sample, not three times. The freshness limit in main goes from 10 s to 20 s (`STALE_MS`) so a slow sample is never mistaken for an unknown one.

**On battery,** main tells the overlay and the sensor (`AppSnapshot.onBattery`, `config.battery`, from Electron's power events).

**Small ones.** Agent signals poll every 15 s (the folder watcher is the fast path). The eyes follow the pointer only within 480 px of an agent, and skip repaint when the value didn't change.

## 3. What it does not change

- Nothing a person can see while using Klip: an agent that is working, asking, or nudging looks exactly as before.
- No new permission, network call, setting or dependency. Privacy and policy are untouched (the sensor reads the same facts, less often).
- Habit memory's logging and offers (they cost nothing between events).
- A nudge that depends on a state change (stuck window, meeting starting) can now arrive up to 15 s later while you are idle. While you are active it is as fast as before.

## 4. Tests

`shared/calm.test.ts` (fast-check): never calm while busy, touching or speaking; calm only after the quiet time and stays calm; sooner on battery; the blink gap is always in range. `tests/test_sense.py` (Hypothesis): the interval never slows while the user is more active, stays between 2 and 15 s and under main's 20 s limit; the lid and media are read on their own slower clock; a clock that goes back reads again; battery comes from config and a bad value is ignored.

## 5. Not verified

- **No measurement.** Before and after, run Activity Monitor (Energy tab) with only Klip open, or `sudo powermetrics --samplers tasks -i 5000 -n 6 | grep -i klip`, over a few minutes of leaving the Mac alone.
- **Not seen on screen:** that calm looks right (agents still, a blink now and then), that it ends the moment you hover, and that hidden-window throttling doesn't make the panel stale when opened.
- The overlay window itself (full screen, transparent) still exists and is composited; the biggest remaining saving would be to hide it entirely while every agent is tucked and calm. Not done: it risks the hover and click targets.

## 6. Left out

- A "Low power" switch. Calm and the battery rules need no setting; add one only if the numbers say they aren't enough.
- Sampling the screen on events (NSWorkspace notifications) instead of by timer. A larger change to the sensor.
