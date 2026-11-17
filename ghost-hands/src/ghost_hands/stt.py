"""On-device speech to text with faster-whisper (CTranslate2, int8, CPU).

The model is looked up in the local cache first. Only the first use downloads it
(about 140 MB for base.en, from Hugging Face); after that nothing leaves the Mac.
"""

from __future__ import annotations

import threading
from array import array
from typing import Callable


HOTWORDS = "Hey Klip"


class WhisperTranscriber:
    def __init__(self, model: str = "base.en") -> None:
        self.model_name = model
        self._model = None
        # One request at a time: the model is not re-entrant and a second copy costs memory.
        self._lock = threading.Lock()

    def prepare(self, note: Callable[[str], None]) -> None:
        with self._lock:
            if self._model is not None:
                return
            from faster_whisper import WhisperModel

            kwargs = {"device": "cpu", "compute_type": "int8", "cpu_threads": 4}
            try:
                self._model = WhisperModel(self.model_name, local_files_only=True, **kwargs)
            except Exception:  # noqa: BLE001 - not cached yet
                note("Getting voice ready. This downloads about 140 MB, once.")
                self._model = WhisperModel(self.model_name, **kwargs)
                note("")

    def transcribe(self, samples: array) -> str:
        import numpy as np

        self.prepare(lambda _text: None)
        audio = np.frombuffer(samples.tobytes(), dtype=np.float32)
        with self._lock:
            segments, _info = self._model.transcribe(
                audio,
                language=self.model_name.endswith(".en") and "en" or None,
                beam_size=1,
                vad_filter=True,
                condition_on_previous_text=False,
                without_timestamps=True,
                # The app's name is a made-up word: bias the model toward spelling it "Klip".
                hotwords=HOTWORDS,
            )
            return " ".join(s.text.strip() for s in segments).strip()

    def unload(self) -> None:
        with self._lock:
            self._model = None
