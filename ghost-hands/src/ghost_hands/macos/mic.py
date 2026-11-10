"""Microphone capture. The only place that opens the real microphone (tests use a fake)."""

from __future__ import annotations

from array import array
from typing import Callable

SAMPLE_RATE = 16_000
FRAME = 480  # 30 ms


class SoundDeviceMic:
    """16 kHz mono float32 frames from the default input, through PortAudio."""

    def __init__(self) -> None:
        self._stream = None

    def start(self, on_frame: Callable[[array], None]) -> None:
        import sounddevice as sd  # imported here so the base install doesn't need it

        def callback(indata, frames, time_info, status) -> None:  # noqa: ARG001
            # indata is a (frames, 1) float32 numpy array; hand on a plain array of the same samples.
            on_frame(array("f", indata[:, 0].tobytes()))

        self.stop()
        self._stream = sd.InputStream(samplerate=SAMPLE_RATE, channels=1, dtype="float32", blocksize=FRAME, callback=callback)
        self._stream.start()

    def stop(self) -> None:
        stream, self._stream = self._stream, None
        if stream is not None:
            stream.stop()
            stream.close()
