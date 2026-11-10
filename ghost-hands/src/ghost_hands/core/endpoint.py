"""Deciding when someone has finished talking. Pure: it sees one loudness number per frame.

The microphone gives a stream of short frames. `Endpointer` turns their loudness into three
events: speech started, speech ended (a pause long enough to mean "I'm done"), and gave up
(nobody said anything). It adapts to the room: the first quarter second sets the noise
floor, and quiet frames keep following it, so a fan does not count as speech and a soft
voice on a quiet Mac still does. Mic levels differ a lot between Macs, so there is no
fixed loudness bar beyond a tiny minimum.

No audio, no clock and no macOS here, so it is property-tested (tests/test_endpoint.py).
"""

from __future__ import annotations

from dataclasses import dataclass
from enum import Enum


class Event(Enum):
    NONE = "none"
    STARTED = "started"  # the first voiced frame of an utterance
    ENDED = "ended"  # a pause after speech: the utterance is complete
    GAVE_UP = "gave_up"  # waited too long for anyone to speak
    MAX_LENGTH = "max_length"  # kept talking past the cap; cut it here


# A room louder than this is someone already talking, not background noise.
MAX_FLOOR = 0.02


@dataclass(frozen=True)
class EndpointConfig:
    frame_s: float = 0.03
    # Speech must beat the noise floor by this factor, and a tiny absolute minimum.
    ratio: float = 3.0
    min_rms: float = 0.0015
    # The room is measured for this long before speech can start.
    calibrate_s: float = 0.24
    # A pause this long after speech ends the utterance.
    hangover_s: float = 1.3
    # Speech shorter than this is a cough or a click, not words.
    min_speech_s: float = 0.15
    # No speech for this long: give up. 0 disables.
    wait_s: float = 8.0
    # An utterance is cut at this length. 0 disables.
    max_s: float = 30.0


class Endpointer:
    def __init__(self, config: EndpointConfig | None = None) -> None:
        self.config = config or EndpointConfig()
        self.floor = 0.0
        self._calibration: list[float] = []
        self._elapsed = 0.0
        self._voiced = 0.0
        self._silence = 0.0
        self._started = False
        self._done = False

    @property
    def started(self) -> bool:
        return self._started

    @property
    def done(self) -> bool:
        return self._done

    @property
    def threshold(self) -> float:
        return max(self.config.min_rms, self.floor * self.config.ratio)

    def feed(self, rms: float) -> Event:
        """Take one frame's loudness (0..1). Once an end event is returned, later frames return NONE."""
        if self._done:
            return Event.NONE
        c = self.config
        rms = rms if rms == rms and 0.0 <= rms <= 1.0 else (1.0 if rms == rms and rms > 1.0 else 0.0)
        self._elapsed += c.frame_s

        # Exact zeros are the microphone warming up, not the room: they don't calibrate.
        if len(self._calibration) * c.frame_s < c.calibrate_s and not self._started:
            if rms > 0.0:
                self._calibration.append(rms)
                # The quieter half of the frames: a word said early doesn't raise the floor.
                quiet = sorted(self._calibration)[: max(1, len(self._calibration) // 2)]
                self.floor = min(MAX_FLOOR, sum(quiet) / len(quiet))
            if c.wait_s and self._elapsed >= c.wait_s:
                self._done = True
                return Event.GAVE_UP
            return Event.NONE

        # Once someone is talking, a lower bar keeps them "talking" through quiet syllables,
        # but it stays above the room's own noise so a pause is still heard as a pause.
        bar = max(c.min_rms, self.floor * 1.8) if self._started else self.threshold
        voiced = rms >= bar
        if not voiced and not self._started:
            # Follow the room's noise, quickly down and slowly up, only before anyone speaks.
            self.floor = min(MAX_FLOOR, self.floor + (rms - self.floor) * (0.02 if rms > self.floor else 0.2))

        if not self._started:
            if voiced:
                self._voiced += c.frame_s
                if self._voiced >= c.min_speech_s:
                    self._started = True
                    self._silence = 0.0
                    return Event.STARTED
            else:
                self._voiced = 0.0
            if c.wait_s and self._elapsed >= c.wait_s:
                self._done = True
                return Event.GAVE_UP
            return Event.NONE

        if voiced:
            self._silence = 0.0
        else:
            self._silence += c.frame_s
            if self._silence >= c.hangover_s:
                self._done = True
                return Event.ENDED
        if c.max_s and self._elapsed >= c.max_s:
            self._done = True
            return Event.MAX_LENGTH
        return Event.NONE
