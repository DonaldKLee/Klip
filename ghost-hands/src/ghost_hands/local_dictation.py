"""Klip's default voice-in engine: the microphone and a small speech model, both on this Mac.

Run as `python -m ghost_hands --dictate`. Same stdio protocol as the Apple engine in
dictation.py, plus an optional endpoint so Klip can listen for a short answer hands-free:

  stdin  (one JSON object per line):
    {"cmd": "start"}                                  listen until "stop"
    {"cmd": "start", "endpoint": true, "waitS": 8, "maxS": 15, "pauseS": 3}
                                                      stop on a pause (pauseS long); give up if no one speaks
    {"cmd": "stop"} | {"cmd": "cancel"}
  stdout (one JSON object per line):
    {"type": "state", "state": "idle" | "listening" | "finishing"}
    {"type": "note", "text": "..."}                   something to show while waiting
    {"type": "partial", "text": "..."}                the transcript so far
    {"type": "final", "text": "..."}                  the utterance is done ("" if nothing was said)
    {"type": "level", "value": 0.0 .. 1.0}           microphone level, about 15 per second
    {"type": "error", "code": "...", "message": "..."}

Light by design: int8 on the CPU, the model loads when someone first talks, and the whole
process exits after a few idle minutes so it takes no memory while Klip is quiet. Audio is
kept in memory only, never written to disk. This takes no input actions, so it needs no
bridge decision (security rule 1 is untouched).
"""

from __future__ import annotations

import json
import math
import os
import sys
import threading
import time
from array import array
from typing import Callable, Protocol

from .core.endpoint import EndpointConfig, Endpointer, Event

SAMPLE_RATE = 16_000
FRAME = 480  # 30 ms
LEVEL_INTERVAL_S = 1 / 15
PARTIAL_INTERVAL_S = 1.6
PRE_ROLL_S = 0.3
# Exactly-silent audio this long means macOS is feeding zeros (microphone blocked).
DEAD_MIC_S = 1.5
IDLE_EXIT_S = 180.0
DEFAULT_MODEL = "base.en"


class Mic(Protocol):
    def start(self, on_frame: Callable[[array], None]) -> None: ...
    def stop(self) -> None: ...


class Transcriber(Protocol):
    def prepare(self, note: Callable[[str], None]) -> None: ...
    def transcribe(self, samples: array) -> str: ...
    def unload(self) -> None: ...


def rms_of(frame: array) -> float:
    if not frame:
        return 0.0
    total = 0.0
    for v in frame:
        total += v * v
    return math.sqrt(total / len(frame))


def meter_of(rms: float) -> float:
    """Loudness mapped to 0..1 on a decibel scale, for a lively meter."""
    db = 20 * math.log10(rms) if rms > 0 else -80.0
    return max(0.0, min(1.0, (db + 55) / 45))


class LocalDictation:
    def __init__(self, mic: Mic, stt: Transcriber, emit: Callable[[dict], None], clock: Callable[[], float] = time.monotonic) -> None:
        self.mic, self.stt, self.emit, self.clock = mic, stt, emit, clock
        self.lock = threading.RLock()
        self.listening = False
        self.generation = 0
        self.buffer = array("f")
        self.endpointer: Endpointer | None = None
        self.speech_from = 0  # sample index where the utterance starts (with pre-roll)
        self.last_level = 0.0
        self.last_partial = 0.0
        self.partial_busy = False
        self.heard_sound = False
        self.dead = False
        self.last_active = clock()

    # ---- commands -------------------------------------------------------------

    def start(self, endpoint: bool = False, wait_s: float = 8.0, max_s: float = 30.0, pause_s: float | None = None) -> None:
        with self.lock:
            if self.listening:
                return
            self.generation += 1
            self.buffer = array("f")
            self.speech_from = 0
            self.heard_sound = False
            self.dead = False
            self.last_partial = self.clock()
            # A longer pause for dictating a message (3 s), so a breath between sentences doesn't send it.
            config = EndpointConfig(wait_s=wait_s, max_s=max_s, **({"hangover_s": pause_s} if pause_s is not None else {}))
            self.endpointer = Endpointer(config) if endpoint else None
            self.listening = True
            self.last_active = self.clock()
            gen = self.generation
        try:
            self.mic.start(self._on_frame)
        except Exception as err:  # noqa: BLE001 - any capture failure is shown to the user
            with self.lock:
                self.listening = False
            self.emit({"type": "error", "code": "microphone", "message": f"The microphone didn't start: {err}"})
            return
        self.emit({"type": "state", "state": "listening"})
        # Load the model while the person talks, so the answer is ready when they stop.
        threading.Thread(target=self._prepare, args=(gen,), name="stt-prepare", daemon=True).start()

    def stop(self) -> None:
        """Stop listening and deliver what was said."""
        with self.lock:
            if not self.listening:
                return
            self.listening = False
            gen = self.generation
        self._stop_mic()
        self._finish_async(gen)

    def cancel(self) -> None:
        with self.lock:
            self.generation += 1
            self.listening = False
            self.buffer = array("f")
        self._stop_mic()
        self.emit({"type": "state", "state": "idle"})

    # ---- audio ----------------------------------------------------------------

    def _on_frame(self, frame: array) -> None:
        now = self.clock()
        event = Event.NONE
        with self.lock:
            if not self.listening:
                return
            self.buffer.extend(frame)
            rms = rms_of(frame)
            if rms > 0.0:
                self.heard_sound = True
            ep = self.endpointer
            if not self.heard_sound and len(self.buffer) >= DEAD_MIC_S * SAMPLE_RATE:
                event = Event.GAVE_UP
                self.dead = True
            elif ep is not None:
                event = ep.feed(rms)
                if event is Event.STARTED:
                    self.speech_from = max(0, len(self.buffer) - len(frame) - int(PRE_ROLL_S * SAMPLE_RATE))
            gen = self.generation
            started = ep.started if ep is not None else True
            due_partial = started and not self.partial_busy and now - self.last_partial >= PARTIAL_INTERVAL_S and event is Event.NONE
            if due_partial:
                self.partial_busy = True
                self.last_partial = now
            if now - self.last_level >= LEVEL_INTERVAL_S:
                self.last_level = now
                level = round(meter_of(rms), 3)
            else:
                level = None
        if level is not None:
            self.emit({"type": "level", "value": level})
        if due_partial:
            threading.Thread(target=self._partial, args=(gen,), name="stt-partial", daemon=True).start()
        if event in (Event.ENDED, Event.MAX_LENGTH):
            with self.lock:
                if not self.listening:
                    return
                self.listening = False
            threading.Thread(target=self._after_endpoint, args=(gen,), name="stt-finish", daemon=True).start()
        elif event is Event.GAVE_UP:
            with self.lock:
                if not self.listening:
                    return
                self.listening = False
                dead = self.dead
                self.dead = False
            threading.Thread(target=self._give_up, args=(gen, dead), name="stt-giveup", daemon=True).start()

    def _stop_mic(self) -> None:
        try:
            self.mic.stop()
        except Exception:  # noqa: BLE001
            pass

    def _after_endpoint(self, gen: int) -> None:
        self._stop_mic()
        self._finish(gen)

    def _give_up(self, gen: int, dead: bool) -> None:
        self._stop_mic()
        if dead:
            self.emit({"type": "error", "code": "silent", "message": "Klip can't hear the microphone. Allow it in System Settings, Privacy & Security, Microphone, then try again."})
            return
        # Nobody spoke: an empty final tells the caller there was no answer.
        self.emit({"type": "final", "text": ""})
        self.emit({"type": "state", "state": "idle"})

    # ---- transcription --------------------------------------------------------

    def _prepare(self, gen: int) -> None:
        try:
            self.stt.prepare(lambda text: self.emit({"type": "note", "text": text}))
        except Exception as err:  # noqa: BLE001
            with self.lock:
                if gen != self.generation:
                    return
                self.listening = False
            self._stop_mic()
            self.emit({"type": "error", "code": "engine", "message": f"Voice isn't ready: {err}"})

    def _utterance(self) -> array:
        with self.lock:
            return array("f", self.buffer[self.speech_from :])

    def _partial(self, gen: int) -> None:
        try:
            text = self.stt.transcribe(self._utterance())
            with self.lock:
                current = gen == self.generation and self.listening
            if current and text:
                self.emit({"type": "partial", "text": text})
        except Exception:  # noqa: BLE001 - a missed partial is not an error; the final still comes
            pass
        finally:
            self.partial_busy = False

    def _finish_async(self, gen: int) -> None:
        threading.Thread(target=self._finish, args=(gen,), name="stt-finish", daemon=True).start()

    def _finish(self, gen: int) -> None:
        self.emit({"type": "state", "state": "finishing"})
        # A partial may still be running; the model handles one request at a time.
        deadline = self.clock() + 10
        while self.partial_busy and self.clock() < deadline:
            time.sleep(0.02)
        samples = self._utterance()
        try:
            text = self.stt.transcribe(samples).strip() if len(samples) >= 0.2 * SAMPLE_RATE else ""
        except Exception as err:  # noqa: BLE001
            with self.lock:
                if gen != self.generation:
                    return
            self.emit({"type": "error", "code": "engine", "message": f"Voice couldn't read that: {err}"})
            return
        with self.lock:
            if gen != self.generation:
                return
            self.buffer = array("f")
            self.last_active = self.clock()
        self.emit({"type": "final", "text": text})
        self.emit({"type": "state", "state": "idle"})


def _describe_usage() -> None:
    # Command-line tools have no Info.plist of their own; macOS needs this string
    # before it shows the microphone prompt for a process like this one.
    try:
        from Foundation import NSBundle

        info = NSBundle.mainBundle().infoDictionary()
        info["NSMicrophoneUsageDescription"] = "Klip turns your voice into a message for your ghost, on this Mac."
    except Exception:  # noqa: BLE001
        pass


def main() -> None:
    _describe_usage()
    # Nothing about use is reported anywhere; the model download is the only network call.
    os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")

    def emit(obj: dict) -> None:
        sys.stdout.write(json.dumps(obj, ensure_ascii=False) + "\n")
        sys.stdout.flush()

    try:
        from .macos.mic import SoundDeviceMic
        from .stt import WhisperTranscriber
    except ImportError as err:
        emit({"type": "error", "code": "engine", "message": f"Voice isn't installed: {err}"})
        return

    engine = LocalDictation(SoundDeviceMic(), WhisperTranscriber(os.environ.get("KLIP_STT_MODEL", DEFAULT_MODEL)), emit)

    def idle_watch() -> None:
        # Free the model's memory by leaving when nobody has talked for a while.
        # Klip starts the helper again on the next use.
        while True:
            time.sleep(15)
            with engine.lock:
                quiet = not engine.listening and engine.clock() - engine.last_active > IDLE_EXIT_S
            if quiet:
                os._exit(0)

    threading.Thread(target=idle_watch, name="stt-idle", daemon=True).start()
    emit({"type": "state", "state": "idle"})
    for line in sys.stdin:
        try:
            msg = json.loads(line)
            cmd = msg.get("cmd")
        except (ValueError, AttributeError):
            continue
        if cmd == "start":
            wait_s = msg.get("waitS")
            max_s = msg.get("maxS")
            pause_s = msg.get("pauseS")
            engine.start(
                endpoint=msg.get("endpoint") is True,
                wait_s=float(wait_s) if isinstance(wait_s, (int, float)) and 1 <= wait_s <= 60 else 8.0,
                max_s=float(max_s) if isinstance(max_s, (int, float)) and 1 <= max_s <= 120 else 30.0,
                pause_s=float(pause_s) if isinstance(pause_s, (int, float)) and not isinstance(pause_s, bool) and 0.5 <= pause_s <= 10 else None,
            )
        elif cmd == "stop":
            engine.stop()
        elif cmd == "cancel":
            engine.cancel()
    engine.cancel()
