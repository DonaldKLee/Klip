"""The local voice engine, driven by a fake microphone and a fake transcriber.
Nothing here opens the real microphone or loads a model."""

import threading
import time
from array import array

from ghost_hands.local_dictation import FRAME, SAMPLE_RATE, LocalDictation

LOUD = 0.2
SECOND = SAMPLE_RATE // FRAME  # frames per second


class FakeMic:
    def __init__(self):
        self.on_frame = None
        self.started = 0
        self.stopped = 0
        self.fail = None

    def start(self, on_frame):
        if self.fail:
            raise RuntimeError(self.fail)
        self.on_frame = on_frame
        self.started += 1

    def stop(self):
        self.stopped += 1

    def push(self, level, frames=1):
        for _ in range(frames):
            self.on_frame(array("f", [level] * FRAME))


class FakeStt:
    def __init__(self, text="hello there"):
        self.text = text
        self.prepared = 0
        self.heard = []

    def prepare(self, note):
        self.prepared += 1

    def transcribe(self, samples):
        self.heard.append(len(samples))
        return self.text

    def unload(self):
        pass


def make(text="hello there"):
    events = []
    mic, stt = FakeMic(), FakeStt(text)
    engine = LocalDictation(mic, stt, events.append)
    return engine, mic, stt, events


def wait_for(events, kind, timeout=3.0):
    end = time.monotonic() + timeout
    while time.monotonic() < end:
        hit = [e for e in events if e.get("type") == kind]
        if hit:
            return hit[-1]
        time.sleep(0.01)
    raise AssertionError(f"no {kind} event; got {events}")


def test_push_to_talk_returns_the_transcript_on_stop():
    engine, mic, stt, events = make()
    engine.start()
    mic.push(LOUD, SECOND)
    engine.stop()
    assert wait_for(events, "final")["text"] == "hello there"
    assert events[-1] == {"type": "state", "state": "idle"}
    assert mic.stopped >= 1
    assert stt.prepared == 1


def test_endpoint_mode_finishes_on_a_pause():
    engine, mic, _, events = make("yes do it")
    engine.start(endpoint=True, wait_s=8, max_s=15)
    mic.push(0.0005, 5)
    mic.push(LOUD, SECOND)
    mic.push(0.0005, 2 * SECOND)  # a pause longer than the hangover
    assert wait_for(events, "final")["text"] == "yes do it"
    assert not engine.listening


def test_endpoint_mode_gives_up_with_an_empty_final_when_nobody_speaks():
    engine, mic, _, events = make()
    engine.start(endpoint=True, wait_s=2, max_s=15)
    mic.push(0.0005, 4 * SECOND)
    assert wait_for(events, "final")["text"] == ""
    assert not any(e.get("type") == "error" for e in events)


def test_a_blocked_microphone_is_reported_not_silent():
    engine, mic, _, events = make()
    engine.start(endpoint=True, wait_s=8)
    mic.push(0.0, 3 * SECOND)  # exact zeros: what macOS sends when access is denied
    err = wait_for(events, "error")
    assert err["code"] == "silent"
    assert not engine.listening


def test_mic_that_fails_to_open_is_an_error():
    engine, mic, _, events = make()
    mic.fail = "no input device"
    engine.start()
    assert wait_for(events, "error")["code"] == "microphone"
    assert not engine.listening


def test_cancel_drops_everything_and_never_sends_a_final():
    engine, mic, _, events = make()
    engine.start()
    mic.push(LOUD, SECOND)
    engine.cancel()
    time.sleep(0.1)
    assert not any(e.get("type") == "final" for e in events)
    assert events[-1] == {"type": "state", "state": "idle"}


def test_a_second_start_while_listening_is_ignored():
    engine, mic, _, _ = make()
    engine.start()
    engine.start()
    assert mic.started == 1


def test_audio_is_not_kept_after_the_final():
    engine, mic, _, events = make()
    engine.start()
    mic.push(LOUD, SECOND)
    engine.stop()
    wait_for(events, "final")
    assert len(engine.buffer) == 0


def test_model_load_failure_surfaces_as_an_engine_error():
    engine, mic, stt, events = make()

    def boom(note):
        raise RuntimeError("offline")

    stt.prepare = boom
    engine.start()
    assert wait_for(events, "error")["code"] == "engine"
    assert threading.active_count() >= 1
