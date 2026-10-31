"""The actuator: every tool goes through here.

The order for each action is fixed:
  1. validate arguments and resolve the target (app, element, point)
  2. ask the bridge for a decision      -> deny or no bridge: stop, nothing happened
  3. report progress (the ghost glides to the target)
  4. execute, checking for abort and user mouse movement between every step
  5. report the result
No code path synthesizes input without an `allow` from step 2.
"""

from __future__ import annotations

import json
import math
import os
import time
from collections import deque
from dataclasses import dataclass
from typing import Any

from .bridge import Bridge, Decision
from .core.coords import fit_image, glide_duration, glide_path, image_to_point, point_to_image
from .core.errors import ErrorCode, ToolError
from .core.keys import parse_combo
from .core.snapshot import AppInfo, MAX_ELEMENTS, RawElement, SnapshotStore, build_elements
from .macos.interface import Desktop

# If the cursor is this far from where we last put it, the user moved the mouse.
USER_MOVE_THRESHOLD_PT = 6.0
TYPE_CHAR_DELAY_S = 0.012
MAX_TYPE_CHARS = 2000
MAX_SCROLL = 25
MAX_WAIT_S = 10.0
STEP_S = 1 / 60


@dataclass
class Observation:
    summary: dict[str, Any]
    jpeg: bytes | None


class Actuator:
    def __init__(self, desktop: Desktop, bridge: Bridge, sleep=time.sleep, exclude_pids: set[int] | None = None) -> None:
        self.desktop = desktop
        self.bridge = bridge
        self.snapshots = SnapshotStore()
        self._sleep = sleep
        self._exclude = exclude_pids if exclude_pids is not None else _pids_from_env()

    # ---- shared steps -----------------------------------------------------------

    def _decide(self, action: dict[str, Any]) -> str:
        rid, decision = self.bridge.request(action)
        self._raise_if_denied(decision)
        return rid

    def _raise_if_denied(self, decision: Decision) -> None:
        if not decision.allowed:
            if decision.reason == "aborted":
                self.bridge.check_abort()
            raise ToolError(ErrorCode.POLICY_DENIED, decision.reason or "KiroGo did not allow this action")

    def _check_user(self, expected) -> None:
        """Abort if the user pressed Stop or moved the mouse away from where we put it.

        `expected` is one point or a few recent points: the cursor position can lag one
        posted event behind, so being near any recent point counts as not moved."""
        self.bridge.check_abort()
        if expected is None:
            return
        points = [expected] if isinstance(expected, tuple) else list(expected)
        cursor = self.desktop.cursor()
        if min(math.dist(cursor, p) for p in points) > USER_MOVE_THRESHOLD_PT:
            self.bridge.report_abort("user_mouse")
            self.bridge.check_abort()

    def _glide(self, rid: str, target: tuple[float, float]) -> None:
        start = self.desktop.cursor()
        duration = glide_duration(start, target)
        self.bridge.progress(rid, "moving", {"from": _pt(start), "to": _pt(target), "durationMs": round(duration * 1000)})
        recent: deque = deque([start], maxlen=3)
        for point in glide_path(start, target, duration, STEP_S):
            self._check_user(recent)
            self.desktop.move_to(*point)
            recent.append(point)
            self._sleep(STEP_S)
        self._check_user(recent)

    def _run(self, rid: str, fn, summary: str) -> str:
        """Run the side effect, report the outcome, and convert unexpected errors."""
        try:
            fn()
        except ToolError as err:
            self.bridge.result(rid, False, err.message, err.code)
            raise
        except Exception as exc:  # macOS API failure: report it, never crash the server
            self.bridge.result(rid, False, str(exc), ErrorCode.ACTION_FAILED)
            raise ToolError(ErrorCode.ACTION_FAILED, str(exc)) from exc
        self.bridge.result(rid, True, summary)
        return summary

    def _require_permission(self, name: str) -> None:
        if not self.desktop.permissions().get(name, False):
            pretty = {"accessibility": "Accessibility", "screenRecording": "Screen Recording"}[name]
            raise ToolError(ErrorCode.PERMISSION_MISSING, f"macOS {pretty} permission is not granted to KiroGo")

    # ---- tools ------------------------------------------------------------------

    def observe(self, include_screenshot: bool = True) -> Observation:
        self.bridge.ensure_connected()
        self._require_permission("accessibility")
        if include_screenshot:
            self._require_permission("screenRecording")
        display = self.desktop.display()
        app = self.desktop.target_app(self._exclude)
        rid = self._decide({"kind": "observe", "app": app.to_dict() if app else None, "screenshot": include_screenshot})
        image = fit_image(display)
        jpeg = None
        raw: list[RawElement] = []

        def work() -> None:
            nonlocal jpeg, raw
            if include_screenshot:
                jpeg = self.desktop.capture_jpeg(image)
            if app is not None:
                raw = self.desktop.elements(app, limit=MAX_ELEMENTS * 4)

        self._run(rid, work, "observed the screen")
        elements = build_elements(raw, display, image)
        snap = self.snapshots.add(display, image, app, elements)
        summary = {
            "snapshot_id": snap.id,
            "app": app.name if app else None,
            "screenshot_size": [image.width_px, image.height_px],
            "coordinates": "All boxes and x/y values are pixels in this screenshot. box is [x, y, width, height].",
            "elements": [e.to_model() for e in elements],
        }
        return Observation(summary=summary, jpeg=jpeg)

    def click_element(self, snapshot_id: str, element_id: str, double: bool = False) -> str:
        self.bridge.ensure_connected()
        snap = self.snapshots.require(snapshot_id, self.desktop.display())
        element = snap.elements.get(element_id)
        if element is None:
            raise ToolError(ErrorCode.UNKNOWN_ELEMENT, f"{element_id} is not in snapshot {snapshot_id}")
        if not element.enabled:
            raise ToolError(ErrorCode.INVALID_ARGUMENT, f"{element_id} is disabled")
        target = element.frame_pt.center
        return self._click(target, snap.app, {"role": element.role, "label": element.label, "secure": element.secure}, double, "left", snap.id)

    def click_point(self, snapshot_id: str, x: float, y: float, double: bool = False, button: str = "left") -> str:
        self.bridge.ensure_connected()
        if button not in ("left", "right"):
            raise ToolError(ErrorCode.INVALID_ARGUMENT, "button must be 'left' or 'right'")
        snap = self.snapshots.require(snapshot_id, self.desktop.display())
        target = image_to_point(x, y, snap.display, snap.image)
        hit, hit_app = self.desktop.element_at(*target)
        target_info = {"role": hit.role, "label": hit.label, "secure": hit.secure} if hit else None
        return self._click(target, hit_app or snap.app, target_info, double, button, snap.id)

    def _click(self, target, app: AppInfo | None, target_info, double: bool, button: str, snapshot_id: str) -> str:
        self._require_permission("accessibility")
        action = {
            "kind": "click",
            "app": app.to_dict() if app else None,
            "target": target_info,
            "point": _pt(target),
            "button": button,
            "count": 2 if double else 1,
        }
        rid = self._decide(action)
        label = (target_info or {}).get("label") or "the point"
        desc = f"{'double-' if double else ''}{'right-' if button == 'right' else ''}clicked {label}"

        def work() -> None:
            self._glide(rid, target)
            self.bridge.progress(rid, "acting", {"at": _pt(target)})
            self.desktop.click(*target, button=button, count=2 if double else 1)

        result = self._run(rid, work, desc)
        self.snapshots.invalidate()  # the screen probably changed
        return result

    def type_text(self, text: str) -> str:
        self.bridge.ensure_connected()
        if not isinstance(text, str) or not text:
            raise ToolError(ErrorCode.INVALID_ARGUMENT, "text is empty")
        if len(text) > MAX_TYPE_CHARS:
            raise ToolError(ErrorCode.INVALID_ARGUMENT, f"text is longer than {MAX_TYPE_CHARS} characters")
        self._require_permission("accessibility")
        focused, app = self.desktop.focused_element()
        if focused is not None and focused.secure:
            raise ToolError(ErrorCode.SECURE_FIELD, "the focused field is a password field; KiroGo never types into it")
        target_info = {"role": focused.role, "label": focused.label, "secure": False} if focused else None
        rid = self._decide({"kind": "type", "app": app.to_dict() if app else None, "target": target_info, "textLength": len(text), "hasNewline": "\n" in text})

        def work() -> None:
            self.bridge.progress(rid, "acting", {"at": _pt(self.desktop.cursor())})
            anchor = self.desktop.cursor()
            for ch in text:
                self._check_user(anchor)
                # Re-check focus mid-typing: a page can move focus into a password field.
                now, _ = self.desktop.focused_element()
                if now is not None and now.secure:
                    raise ToolError(ErrorCode.SECURE_FIELD, "focus moved into a password field; stopped typing")
                self.desktop.type_char(ch)
                self._sleep(TYPE_CHAR_DELAY_S)

        return self._run(rid, work, f"typed {len(text)} characters")

    def press_keys(self, combo_text: str) -> str:
        self.bridge.ensure_connected()
        combo = parse_combo(combo_text)
        self._require_permission("accessibility")
        focused, app = self.desktop.focused_element()
        target_info = {"role": focused.role, "label": focused.label, "secure": focused.secure} if focused else None
        rid = self._decide({"kind": "keys", "app": app.to_dict() if app else None, "target": target_info, "keys": combo.format()})

        def work() -> None:
            self._check_user(None)
            self.bridge.progress(rid, "acting", {"at": _pt(self.desktop.cursor())})
            self.desktop.press(combo)

        result = self._run(rid, work, f"pressed {combo.format()}")
        self.snapshots.invalidate()
        return result

    def scroll(self, direction: str, amount: int = 3) -> str:
        self.bridge.ensure_connected()
        if direction not in ("up", "down", "left", "right"):
            raise ToolError(ErrorCode.INVALID_ARGUMENT, "direction must be up, down, left or right")
        if not isinstance(amount, int) or not 1 <= amount <= MAX_SCROLL:
            raise ToolError(ErrorCode.INVALID_ARGUMENT, f"amount must be an integer from 1 to {MAX_SCROLL}")
        self._require_permission("accessibility")
        cursor = self.desktop.cursor()
        hit, app = self.desktop.element_at(*cursor)
        rid = self._decide({"kind": "scroll", "app": app.to_dict() if app else None, "point": _pt(cursor), "direction": direction, "amount": amount})
        dx, dy = {"up": (0, amount), "down": (0, -amount), "left": (amount, 0), "right": (-amount, 0)}[direction]

        def work() -> None:
            self._check_user(cursor)
            self.bridge.progress(rid, "acting", {"at": _pt(cursor)})
            self.desktop.scroll(dx, dy)

        result = self._run(rid, work, f"scrolled {direction} by {amount}")
        self.snapshots.invalidate()
        return result

    def open_app(self, name: str) -> str:
        self.bridge.ensure_connected()
        if not isinstance(name, str) or not name.strip() or "/" in name:
            raise ToolError(ErrorCode.INVALID_ARGUMENT, "give an app name such as 'Finder' or 'Safari'")
        app = self.desktop.resolve_app(name.strip())
        if app is None:
            raise ToolError(ErrorCode.APP_NOT_FOUND, f"no installed app named {name!r}")
        rid = self._decide({"kind": "open_app", "app": app.to_dict()})
        opened: list[AppInfo] = []

        def work() -> None:
            self._check_user(None)
            opened.append(self.desktop.open_app(app))

        result = self._run(rid, work, f"opened {app.name}")
        self.snapshots.invalidate()
        return result

    def wait(self, seconds: float) -> str:
        self.bridge.ensure_connected()
        if not isinstance(seconds, (int, float)) or not 0 < seconds <= MAX_WAIT_S:
            raise ToolError(ErrorCode.INVALID_ARGUMENT, f"seconds must be between 0 and {MAX_WAIT_S}")
        rid = self._decide({"kind": "wait", "app": None, "seconds": seconds})

        def work() -> None:
            deadline = time.monotonic() + seconds
            while time.monotonic() < deadline:
                self._check_user(None)
                self._sleep(min(0.1, max(0.0, deadline - time.monotonic())))

        return self._run(rid, work, f"waited {seconds:g} s")


def _pt(p: tuple[float, float]) -> dict[str, float]:
    return {"x": round(p[0], 1), "y": round(p[1], 1)}


def _pids_from_env() -> set[int]:
    raw = os.environ.get("KIROGO_APP_PIDS", "")
    pids = set()
    for part in raw.split(","):
        part = part.strip()
        if part.isdigit():
            pids.add(int(part))
    return pids


def observation_text(obs: Observation) -> str:
    return json.dumps(obs.summary, ensure_ascii=False, separators=(",", ":"))


__all__ = ["Actuator", "Observation", "observation_text", "point_to_image"]
