"""Error codes returned to the agent. The codes are part of the tool contract."""

from __future__ import annotations

from enum import StrEnum


class ErrorCode(StrEnum):
    BRIDGE_UNAVAILABLE = "BRIDGE_UNAVAILABLE"
    POLICY_DENIED = "POLICY_DENIED"
    ABORTED = "ABORTED"
    STALE_SNAPSHOT = "STALE_SNAPSHOT"
    UNKNOWN_SNAPSHOT = "UNKNOWN_SNAPSHOT"
    UNKNOWN_ELEMENT = "UNKNOWN_ELEMENT"
    OUT_OF_BOUNDS = "OUT_OF_BOUNDS"
    SECURE_FIELD = "SECURE_FIELD"
    TERMINAL = "TERMINAL"
    INVALID_ARGUMENT = "INVALID_ARGUMENT"
    PERMISSION_MISSING = "PERMISSION_MISSING"
    APP_NOT_FOUND = "APP_NOT_FOUND"
    ACTION_FAILED = "ACTION_FAILED"
    CAPTURE_FAILED = "CAPTURE_FAILED"
    CREW_REFUSED = "CREW_REFUSED"
    RECIPE_REFUSED = "RECIPE_REFUSED"
    NOT_A_BROWSER = "NOT_A_BROWSER"
    NO_DOCUMENT = "NO_DOCUMENT"


class ToolError(Exception):
    """An expected failure that is reported to the agent as `CODE: message`."""

    def __init__(self, code: ErrorCode, message: str) -> None:
        super().__init__(f"{code}: {message}")
        self.code = code
        self.message = message
