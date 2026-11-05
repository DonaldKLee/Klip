"""Proactive mode's sensor helper. Run as `python -m ghost_hands --sense`.

Klip's main process drives it over stdio:
  stdin  (one JSON object per line): {"cmd": "config", "watch": [bundle ids], "exclude_pids": [pids], "calendar": bool}
                                     {"cmd": "stop"}   (closing stdin stops it too)
  stdout (one JSON object per line, at most 4 KB): {"type": "hello", "v": 1}, then a
         sample every 2 seconds (see core/sensing.py).

Facts only: which app is in front, the front window title for watched apps, whether
it's full screen, seconds since the last key press, how many times anything was copied (a
counter, never the clipboard), the lid state, whether the mic or a camera is in use, and (only if the user turned it on) calendar event times. No keystroke
values, page text or screenshots are read, and nothing is written to disk.
"""

from __future__ import annotations

import json
import sys
import threading
import time
from typing import Callable, TextIO

from .core.sensing import build_sample
from .macos.interface import Sensors

INTERVAL_S = 2.0
MAX_LINE = 4096
EVENTS_EVERY_S = 30.0
EVENTS_WITHIN_S = 30 * 60


class SenseLoop:
    def __init__(self, sensors: Sensors, out: TextIO, clock: Callable[[], float] = time.time) -> None:
        self.sensors = sensors
        self.out = out
        self.clock = clock
        self.watch: set[str] = set()
        self.exclude: set[int] = set()
        self.calendar = False
        self._events: list | None = None
        self._events_at = float("-inf")
        self.stopped = threading.Event()

    def configure(self, msg: dict) -> None:
        watch = msg.get("watch")
        pids = msg.get("exclude_pids")
        if isinstance(watch, list):
            self.watch = {w for w in watch if isinstance(w, str) and 0 < len(w) <= 256}
        if isinstance(pids, list):
            self.exclude = {p for p in pids if isinstance(p, int) and not isinstance(p, bool) and p > 0}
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
        if app is not None and ax:
            if app.bundle_id in self.watch:
                title = self.sensors.window_title(app)
            full = self.sensors.is_full_screen(app)
        now = self.clock()
        events = None
        if self.calendar:
            if now - self._events_at >= EVENTS_EVERY_S:
                self._events = self.sensors.events(EVENTS_WITHIN_S)
                self._events_at = now
            events = self._events
        sample = build_sample(int(now * 1000), app, title, full, self.sensors.seconds_since_key(), self.sensors.lid_closed(), ax, self.sensors.mic_in_use(), self.sensors.camera_in_use(), events, self.sensors.copies())
        self.emit(sample)
        return sample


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
        loop.stopped.wait(INTERVAL_S)


if __name__ == "__main__":
    main()
