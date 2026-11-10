"""Parsing and formatting of key combos such as "cmd+shift+4".

Canonical form: lowercase, modifiers in the fixed order cmd, ctrl, alt, shift, joined by
"+", followed by exactly one non-modifier key.
"""

from __future__ import annotations

import string
from dataclasses import dataclass

from .errors import ErrorCode, ToolError

MODIFIER_ORDER = ("cmd", "ctrl", "alt", "shift")

MODIFIER_ALIASES = {
    "cmd": "cmd",
    "command": "cmd",
    "meta": "cmd",
    "super": "cmd",
    "ctrl": "ctrl",
    "control": "ctrl",
    "alt": "alt",
    "option": "alt",
    "opt": "alt",
    "shift": "shift",
}

# macOS virtual key codes (Carbon kVK_* constants) for the US layout.
KEY_CODES: dict[str, int] = {
    "a": 0, "s": 1, "d": 2, "f": 3, "h": 4, "g": 5, "z": 6, "x": 7, "c": 8, "v": 9,
    "b": 11, "q": 12, "w": 13, "e": 14, "r": 15, "y": 16, "t": 17, "1": 18, "2": 19,
    "3": 20, "4": 21, "6": 22, "5": 23, "=": 24, "9": 25, "7": 26, "-": 27, "8": 28,
    "0": 29, "]": 30, "o": 31, "u": 32, "[": 33, "i": 34, "p": 35, "return": 36,
    "l": 37, "j": 38, "'": 39, "k": 40, ";": 41, "\\": 42, ",": 43, "/": 44, "n": 45,
    "m": 46, ".": 47, "tab": 48, "space": 49, "`": 50, "delete": 51, "escape": 53,
    "f17": 64, "f18": 79, "f19": 80, "f20": 90, "f5": 96, "f6": 97, "f7": 98, "f3": 99,
    "f8": 100, "f9": 101, "f11": 103, "f13": 105, "f16": 106, "f14": 107, "f10": 109,
    "f12": 111, "f15": 113, "home": 115, "pageup": 116, "forwarddelete": 117, "f4": 118,
    "end": 119, "f2": 120, "pagedown": 121, "f1": 122, "left": 123, "right": 124,
    "down": 125, "up": 126,
}

KEY_ALIASES = {
    "enter": "return",
    "esc": "escape",
    "backspace": "delete",
    "del": "forwarddelete",
    "spacebar": "space",
    "arrowleft": "left",
    "arrowright": "right",
    "arrowup": "up",
    "arrowdown": "down",
    "pgup": "pageup",
    "pgdn": "pagedown",
}

assert all(k in KEY_CODES for k in string.ascii_lowercase + string.digits)

# Every character that can end a line. `type_char` presses Return for "\n" only; the rest go out
# as Unicode strings, which many apps also treat as Return. The policy engine asks before text
# that can submit a form (`hasNewline`), so it has to hear about all of them (security rule 1).
LINE_BREAKS = frozenset("\n\r\v\f\x1c\x1d\x1e\x85\u2028\u2029")


def has_line_break(text: str) -> bool:
    return any(ch in LINE_BREAKS for ch in text)


@dataclass(frozen=True)
class KeyCombo:
    modifiers: frozenset[str]
    key: str

    def format(self) -> str:
        mods = [m for m in MODIFIER_ORDER if m in self.modifiers]
        return "+".join([*mods, self.key])

    @property
    def key_code(self) -> int:
        return KEY_CODES[self.key]


def parse_combo(text: str) -> KeyCombo:
    """Parse a combo. Raises INVALID_ARGUMENT for unknown keys or not exactly one main key."""
    if not isinstance(text, str) or not text.strip():
        raise ToolError(ErrorCode.INVALID_ARGUMENT, "key combo is empty")
    raw = text.strip().lower().replace(" ", "")
    # "+" itself is not a supported key; this keeps splitting unambiguous.
    parts = raw.split("+")
    if any(p == "" for p in parts):
        raise ToolError(ErrorCode.INVALID_ARGUMENT, f"malformed key combo {text!r}")

    modifiers: set[str] = set()
    keys: list[str] = []
    for part in parts:
        if part in MODIFIER_ALIASES:
            modifiers.add(MODIFIER_ALIASES[part])
            continue
        key = KEY_ALIASES.get(part, part)
        if key not in KEY_CODES:
            raise ToolError(ErrorCode.INVALID_ARGUMENT, f"unknown key {part!r} in {text!r}")
        keys.append(key)

    if len(keys) != 1:
        raise ToolError(
            ErrorCode.INVALID_ARGUMENT,
            f"{text!r} must contain exactly one non-modifier key, found {len(keys)}",
        )
    return KeyCombo(modifiers=frozenset(modifiers), key=keys[0])
