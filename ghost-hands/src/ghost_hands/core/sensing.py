"""Pure parts of proactive sensing: building a sample from sensor facts.

A window title is read only for apps on the watch list, stripped of control characters
and cut to 256 characters. It is sent to Klip's main process, matched there in memory,
and never logged or stored. Nothing here keeps history: each sample replaces the last.
"""

from __future__ import annotations

import re
from typing import Any

from .snapshot import AppInfo

MAX_TITLE = 256
_CONTROL = re.compile(r"[\u0000-\u001f\u007f-\u009f\u2028\u2029]+")


def clean_title(title: str | None) -> str | None:
    if not isinstance(title, str):
        return None
    t = _CONTROL.sub(" ", title).strip()
    return t[:MAX_TITLE] if t else None


MAX_EVENTS = 5
VIDEO_HOSTS = ("zoom.us", "meet.google.com", "teams.microsoft.com", "teams.live.com", "webex.com", "whereby.com", "around.co")
_URL = re.compile(r"https://[^\s<>\"']{4,300}")


def meeting_link(*texts: str | None) -> str | None:
    """The first https link to a known video-call host in an event's URL, location or notes."""
    for t in texts:
        if not isinstance(t, str):
            continue
        for m in _URL.finditer(t):
            url = m.group(0).rstrip(".,);")
            host = url[8:].split("/", 1)[0].lower()
            if any(host == h or host.endswith("." + h) for h in VIDEO_HOSTS):
                return url
    return None


def clean_events(events: list[dict[str, Any]] | None) -> list[dict[str, Any]] | None:
    """Calendar events for main: times, whether there's a video link, and an https link.
    No title, attendees or notes ever leave this process."""
    if events is None:
        return None
    out = []
    for e in sorted(events, key=lambda x: x.get("startAt", 0))[:MAX_EVENTS]:
        link = e.get("link")
        link = link if isinstance(link, str) and link.startswith("https://") and len(link) <= 300 else None
        out.append({"startAt": int(e["startAt"]), "endAt": int(e["endAt"]), "hasVideoLink": link is not None, "link": link})
    return out


def build_sample(
    at_ms: int,
    app: AppInfo | None,
    title: str | None,
    full_screen: bool,
    key_idle_s: float,
    lid_closed: bool | None,
    accessibility: bool,
    mic: bool | None = None,
    camera: bool | None = None,
    events: list[dict[str, Any]] | None = None,
    copies: int | None = None,
) -> dict[str, Any]:
    return {
        "type": "sample",
        "v": 1,
        "at": int(at_ms),
        "app": {"name": app.name[:256], "bundleId": app.bundle_id[:256], "pid": int(app.pid)} if app else None,
        "title": clean_title(title),
        "fullScreen": bool(full_screen),
        "keyIdleS": round(min(86_400.0, max(0.0, float(key_idle_s))), 1),
        "lidClosed": lid_closed,
        # None means unknown (no reading, or calendar not allowed), never "false".
        "mic": mic,
        "camera": camera,
        "events": clean_events(events),
        # How many times anything was copied, so main can spot copy-and-switch loops. Never the content.
        "copies": copies if isinstance(copies, int) and not isinstance(copies, bool) and 0 <= copies < 2**53 else None,
        "permissions": {"accessibility": bool(accessibility)},
    }
