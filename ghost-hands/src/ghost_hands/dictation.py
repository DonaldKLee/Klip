"""Voice dictation for KiroGo, transcribed on this Mac with Apple's Speech framework.

Run as `python -m ghost_hands --dictate`. KiroGo's main process drives it over stdio:

  stdin  (one JSON object per line): {"cmd": "start"} | {"cmd": "stop"} | {"cmd": "cancel"}
  stdout (one JSON object per line):
    {"type": "state", "state": "idle" | "listening" | "finishing"}
    {"type": "partial", "text": "..."}         the transcript so far
    {"type": "final", "text": "..."}           the utterance is done
    {"type": "level", "value": 0.0 .. 1.0}     microphone level, about 15 per second
    {"type": "error", "code": "...", "message": "..."}

Audio never leaves the Mac when on-device recognition is available, and nothing is
written to disk. This takes no input actions, so it needs no bridge decision.
"""

from __future__ import annotations

import json
import math
import sys
import threading
import time

import AVFoundation as AV
import Speech
from Foundation import NSBundle
from PyObjCTools import AppHelper

# SFSpeechRecognizerAuthorizationStatus and AVAuthorizationStatus share these values.
NOT_DETERMINED, DENIED, RESTRICTED, AUTHORIZED = 0, 1, 2, 3
LEVEL_INTERVAL_S = 1 / 15
# After stop, wait this long for the recognizer's final result, then use the last partial.
FINAL_GRACE_S = 1.5
USAGE = "KiroGo turns your voice into a message for your ghost, on this Mac."


def emit(obj: dict) -> None:
    sys.stdout.write(json.dumps(obj, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def on_main(fn) -> None:
    AppHelper.callAfter(fn)


def level_of(buffer) -> float:
    """RMS of the first channel, mapped to 0..1 on a decibel scale for a lively meter."""
    try:
        n = int(buffer.frameLength())
        data = buffer.floatChannelData()
        if not n or data is None:
            return 0.0
        ch = data[0]
        step = max(1, n // 256)
        total = count = 0.0
        for i in range(0, n, step):
            v = ch[i]
            total += v * v
            count += 1
        rms = math.sqrt(total / count) if count else 0.0
        db = 20 * math.log10(rms) if rms > 0 else -80.0
        return max(0.0, min(1.0, (db + 55) / 45))
    except Exception:
        return 0.0


class Dictation:
    def __init__(self) -> None:
        self.recognizer = Speech.SFSpeechRecognizer.alloc().init()
        self.engine = None
        self.request = None
        self.task = None
        self.text = ""
        self.listening = False
        self.finished = False
        self.last_level = 0.0
        self.generation = 0

    # ---- permissions ------------------------------------------------------------

    def _with_permissions(self, then) -> None:
        mic = AV.AVCaptureDevice.authorizationStatusForMediaType_(AV.AVMediaTypeAudio)
        if mic in (DENIED, RESTRICTED):
            emit({"type": "error", "code": "microphone", "message": "KiroGo can't use the microphone. Allow it in System Settings, Privacy & Security, Microphone."})
            return
        if mic == NOT_DETERMINED:
            AV.AVCaptureDevice.requestAccessForMediaType_completionHandler_(AV.AVMediaTypeAudio, lambda ok: on_main(lambda: self._with_permissions(then)))
            return
        speech = Speech.SFSpeechRecognizer.authorizationStatus()
        if speech in (DENIED, RESTRICTED):
            emit({"type": "error", "code": "speech", "message": "KiroGo can't use speech recognition. Allow it in System Settings, Privacy & Security, Speech Recognition."})
            return
        if speech == NOT_DETERMINED:
            Speech.SFSpeechRecognizer.requestAuthorization_(lambda status: on_main(lambda: self._with_permissions(then)))
            return
        then()

    # ---- commands ---------------------------------------------------------------

    def start(self) -> None:
        if self.listening:
            return
        if self.recognizer is None or not self.recognizer.isAvailable():
            emit({"type": "error", "code": "unavailable", "message": "Speech recognition isn't available right now. Check your language in System Settings, Keyboard, Dictation."})
            return
        self._with_permissions(self._begin)

    def _begin(self) -> None:
        if self.listening:
            return
        self.generation += 1
        gen = self.generation
        self.text = ""
        self.finished = False
        request = Speech.SFSpeechAudioBufferRecognitionRequest.alloc().init()
        request.setShouldReportPartialResults_(True)
        if self.recognizer.supportsOnDeviceRecognition():
            request.setRequiresOnDeviceRecognition_(True)
        if hasattr(request, "setAddsPunctuation_"):
            request.setAddsPunctuation_(True)
        engine = AV.AVAudioEngine.alloc().init()
        node = engine.inputNode()
        fmt = node.outputFormatForBus_(0)

        def tap(buffer, when) -> None:
            request.appendAudioPCMBuffer_(buffer)
            now = time.monotonic()
            if now - self.last_level >= LEVEL_INTERVAL_S:
                self.last_level = now
                emit({"type": "level", "value": round(level_of(buffer), 3)})

        node.installTapOnBus_bufferSize_format_block_(0, 1024, fmt, tap)
        engine.prepare()
        ok, err = engine.startAndReturnError_(None)
        if not ok:
            node.removeTapOnBus_(0)
            emit({"type": "error", "code": "microphone", "message": f"The microphone didn't start: {err.localizedDescription() if err else 'unknown error'}"})
            return

        def handler(result, error) -> None:
            def apply() -> None:
                if gen != self.generation or self.finished:
                    return
                if result is not None:
                    self.text = str(result.bestTranscription().formattedString())
                    emit({"type": "partial", "text": self.text})
                    if result.isFinal():
                        self._finish()
                        return
                if error is not None:
                    self._finish()

            on_main(apply)

        self.engine, self.request = engine, request
        self.task = self.recognizer.recognitionTaskWithRequest_resultHandler_(request, handler)
        self.listening = True
        emit({"type": "state", "state": "listening"})

    def stop(self) -> None:
        """Stop listening and deliver the final transcript."""
        if not self.listening:
            return
        self._stop_audio()
        if self.request is not None:
            self.request.endAudio()
        emit({"type": "state", "state": "finishing"})
        gen = self.generation

        def fallback() -> None:
            time.sleep(FINAL_GRACE_S)
            on_main(lambda: self._finish() if gen == self.generation else None)

        threading.Thread(target=fallback, daemon=True).start()

    def cancel(self) -> None:
        self.generation += 1
        self._stop_audio()
        if self.task is not None:
            self.task.cancel()
        self.task = self.request = None
        self.finished = True
        emit({"type": "state", "state": "idle"})

    def _stop_audio(self) -> None:
        self.listening = False
        if self.engine is not None:
            self.engine.stop()
            self.engine.inputNode().removeTapOnBus_(0)
            self.engine = None

    def _finish(self) -> None:
        if self.finished:
            return
        self.finished = True
        self._stop_audio()
        if self.task is not None:
            self.task.finish()
        self.task = self.request = None
        emit({"type": "final", "text": self.text.strip()})
        emit({"type": "state", "state": "idle"})


def _describe_usage() -> None:
    # Command-line tools have no Info.plist of their own; macOS needs these strings
    # before it will show the microphone and speech recognition prompts.
    try:
        info = NSBundle.mainBundle().infoDictionary()
        info["NSMicrophoneUsageDescription"] = USAGE
        info["NSSpeechRecognitionUsageDescription"] = USAGE
    except Exception:
        pass


def main() -> None:
    _describe_usage()
    dictation = Dictation()
    commands = {"start": dictation.start, "stop": dictation.stop, "cancel": dictation.cancel}

    def read_stdin() -> None:
        for line in sys.stdin:
            try:
                cmd = json.loads(line).get("cmd")
            except (ValueError, AttributeError):
                continue
            fn = commands.get(cmd)
            if fn is not None:
                on_main(fn)
        on_main(AppHelper.stopEventLoop)

    threading.Thread(target=read_stdin, name="dictation-stdin", daemon=True).start()
    emit({"type": "state", "state": "idle"})
    AppHelper.runConsoleEventLoop(installInterrupt=True)
