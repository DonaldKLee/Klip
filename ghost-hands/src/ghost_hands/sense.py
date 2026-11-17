"""Proactive mode's sensor helper. Run as `python -m ghost_hands --sense`.

Klip's main process drives it over stdio:
  stdin  (one JSON object per line): {"cmd": "config", "watch": [bundle ids], "exclude_pids": [pids], "calendar": bool, "clipboard": bool,
                                      "scroll": bool, "domain": bool, "browsers": [bundle ids], "dock": [Dock names]}
                                     {"cmd": "stop"}   (closing stdin stops it too)
  stdout (one JSON object per line, at most 4 KB): {"type": "hello", "v": 1}, then a
         sample every 2 seconds (see core/sensing.py).

Facts only: which app is in front, the front window title for watched apps, whether
it's full screen, whether it is a dialog or sheet (structure only), seconds since the last key press, how many times anything was copied (a
counter, not the clipboard), the lid state, whether the mic or a camera is in use, and (only if the user turned it on) calendar event times.
Only when main turned them on (the pact that names them): seconds since the last scroll, and the
bare domain of the front tab of a watched browser (never its path, query or page text). The clipboard's text is read only if main turned clipboard nudges on, only right after a copy,
never a concealed copy, and only a short match (tracking number, date, address, error line)
leaves (core/clipboard.py). No keystroke
values, page text or screenshots are read, and nothing is written to disk.
"""

from __future__ import annotations

import json
import sys
import threading
import time
from typing import Callable, TextIO

from .core.clipboard import classify_clip
from .core.sensing import build_sample, clean_dock
from .macos.interface import Sensors

INTERVAL_S = 2.0
# Energy (docs/23-energy.md): sample less often while nobody is using the Mac. Main's STALE_MS
# (20 s) is above the slowest interval, so a quiet Mac is never mistaken for an unknown one.
IDLE_AFTER_S = 60.0
IDLE_INTERVAL_S = 6.0
IDLE_INTERVAL_BATTERY_S = 10.0
AWAY_AFTER_S = 300.0
AWAY_INTERVAL_S = 15.0
# Between samples a cheap idle-time check (no app is asked anything) wakes it early on any input.
SLICE_S = 2.0
# The lid and the mic and camera change rarely; asking every 2 s cost a process launch (ioreg)
# and a walk over every camera. Sleep and screen lock still wipe at once (Electron powerMonitor).
LID_EVERY_S = 15.0
MEDIA_EVERY_S = 6.0
# Dock badges (D83): a cheap AX read of the Dock, but they change slowly.
DOCK_EVERY_S = 10.0
MAX_LINE = 4096
EVENTS_EVERY_S = 30.0
EVENTS_WITHIN_S = 30 * 60


def next_interval(input_idle_s: float, battery: bool) -> float:
    """Seconds until the next sample: every 2 s while the user is active, less often while idle."""
    if input_idle_s >= AWAY_AFTER_S:
        return AWAY_INTERVAL_S
    if input_idle_s >= IDLE_AFTER_S:
        return IDLE_INTERVAL_BATTERY_S if battery else IDLE_INTERVAL_S
    return INTERVAL_S


class SenseLoop:
    def __init__(self, sensors: Sensors, out: TextIO, clock: Callable[[], float] = time.time) -> None:
        self.sensors = sensors
        self.out = out
        self.clock = clock
        self.watch: set[str] = set()
        self.exclude: set[int] = set()
        self.calendar = False
        # Clipboard nudges: off until main turns them on. Nothing is read while this is False.
        self.clipboard = False
        self._copies: int | None = None
        self._events: list | None = None
        self._events_at = float("-inf")
        self.battery = False
        self._lid: bool | None = None
        self._lid_at = float("-inf")
        self._media: tuple[bool | None, bool | None] = (None, None)
        self._media_at = float("-inf")
        # Off until main turns them on (proactive pact v2). Nothing is asked while they are False.
        self.scroll = False
        self.domain = False
        self.browsers: set[str] = set()
        # Dock names whose badge may be read (D83). Empty: the Dock is never asked.
        self.dock: set[str] = set()
        self._dock: dict[str, str] | None = None
        self._dock_at = float("-inf")
        self.stopped = threading.Event()

    def configure(self, msg: dict) -> None:
        watch = msg.get("watch")
        pids = msg.get("exclude_pids")
        if isinstance(watch, list):
            self.watch = {w for w in watch if isinstance(w, str) and 0 < len(w) <= 256}
        if isinstance(pids, list):
            self.exclude = {p for p in pids if isinstance(p, int) and not isinstance(p, bool) and p > 0}
        if isinstance(msg.get("clipboard"), bool):
            self.clipboard = msg["clipboard"]
            self._copies = None  # a copy made before it was turned on is never looked at
        if isinstance(msg.get("scroll"), bool):
            self.scroll = msg["scroll"]
        if isinstance(msg.get("domain"), bool):
            self.domain = msg["domain"]
        dock = msg.get("dock")
        if isinstance(dock, list):
            self.dock = {d for d in dock if isinstance(d, str) and 0 < len(d) <= 64}
            self._dock, self._dock_at = None, float("-inf")
        browsers = msg.get("browsers")
        if isinstance(browsers, list):
            self.browsers = {b for b in browsers if isinstance(b, str) and 0 < len(b) <= 256}
        if isinstance(msg.get("battery"), bool):
            self.battery = msg["battery"]
        if isinstance(msg.get("calendar"), bool):
            self.calendar = msg["calendar"]
            self._events_at = float("-inf")
            if self.calendar and self.sensors.calendar_access() == "not_determined":
                self.sensors.request_calendar()

    def emit(self, obj: dict) -> None:
        line = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
        if len(line) > MAX_LINE:
            obj = {**obj, "title": None}
            line = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
        self.out.write(line + "\n")
        self.out.flush()

    def tick(self) -> dict:
        perms = self.sensors.permissions()
        ax = perms.get("accessibility") is True
        app = self.sensors.frontmost(self.exclude)
        title = None
        full = False
        dialog = None
        url = None
        if app is not None and ax:
            if app.bundle_id in self.watch:
                title = self.sensors.window_title(app)
                # The same watch list that allows the title, and only for a browser.
                if self.domain and app.bundle_id in self.browsers:
                    url = self.sensors.page_url(app)
            full = self.sensors.is_full_screen(app)
            dialog = self.sensors.dialog_open(app)
        now = self.clock()
        events = None
        if self.calendar:
            if now - self._events_at >= EVENTS_EVERY_S:
                self._events = self.sensors.events(EVENTS_WITHIN_S)
                self._events_at = now
            events = self._events
        copies = self.sensors.copies()
        clip = None
        if self.clipboard:
            # Look only at a copy made since the last sample, and only if it was not already there when turned on.
            if copies is not None and self._copies is not None and copies > self._copies:
                clip = classify_clip(self.sensors.clipboard_text())
            self._copies = copies
        if now - self._lid_at >= LID_EVERY_S or now < self._lid_at:
            self._lid = self.sensors.lid_closed()
            self._lid_at = now
        if now - self._media_at >= MEDIA_EVERY_S or now < self._media_at:
            self._media = (self.sensors.mic_in_use(), self.sensors.camera_in_use())
            self._media_at = now
        mic, camera = self._media
        scroll = self.sensors.seconds_since_scroll() if self.scroll else None
        # Badges change slowly: ask the Dock at most every DOCK_EVERY_S, and only for the names main sent.
        if self.dock and ax and (now - self._dock_at >= DOCK_EVERY_S or now < self._dock_at):
            self._dock = clean_dock(self.sensors.dock_badges(self.dock), self.dock)
            self._dock_at = now
        dock = self._dock if self.dock else None
        # build_sample keeps only the host; the address itself goes no further than this line.
        sample = build_sample(int(now * 1000), app, title, full, self.sensors.seconds_since_key(), self._lid, ax, mic, camera, events, copies, dialog, clip, scroll, url, dock)
        self.emit(sample)
        return sample

    def input_idle(self) -> float:
        """Seconds since any key, click or pointer move. Cheap: asks no app anything."""
        try:
            return float(self.sensors.seconds_since_input())
        except Exception:
            return 0.0

    def wait_next(self) -> None:
        """Sleep until the next sample is due, or until the user does anything."""
        interval = next_interval(self.input_idle(), self.battery)
        waited = 0.0
        while waited < interval and not self.stopped.is_set():
            step = min(SLICE_S, interval - waited)
            if self.stopped.wait(step):
                return
            waited += step
            if waited < interval and self.input_idle() < step + 0.5:
                return


def _read_commands(loop: SenseLoop, stdin: TextIO) -> None:
    for line in stdin:
        try:
            msg = json.loads(line)
        except ValueError:
            continue
        if not isinstance(msg, dict):
            continue
        if msg.get("cmd") == "config":
            loop.configure(msg)
        elif msg.get("cmd") == "stop":
            break
    loop.stopped.set()


def main() -> None:
    from .macos.sensors import QuartzSensors

    loop = SenseLoop(QuartzSensors(), sys.stdout)
    threading.Thread(target=_read_commands, args=(loop, sys.stdin), daemon=True).start()
    loop.emit({"type": "hello", "v": 1})
    while not loop.stopped.is_set():
        try:
            loop.tick()
        except Exception:  # A failed reading skips one sample; main treats silence as stale.
            pass
        loop.wait_next()


if __name__ == "__main__":
    main()
