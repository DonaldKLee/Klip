"""Pure parts of proactive sensing: building a sample from sensor facts.

A window title is read only for apps on the watch list, stripped of control characters
and cut to 256 characters. It is sent to Klip's main process, matched there in memory,
and never logged or stored. Nothing here keeps history: each sample replaces the last.

Only when main turned them on (the proactive pact that names them): seconds since the last
scroll, and the host of the front browser tab, cut to a bare lowercase domain by
`clean_domain`. Neither is written anywhere.
"""

from __future__ import annotations

import re
from typing import Any

from .clipboard import KINDS, MAX_SENT
from .snapshot import AppInfo

MAX_TITLE = 256
_CONTROL = re.compile(r"[\u0000-\u001f\u007f-\u009f\u2028\u2029]+")


def clean_title(title: str | None) -> str | None:
    if not isinstance(title, str):
        return None
    t = _CONTROL.sub(" ", title).strip()
    return t[:MAX_TITLE] if t else None


# AXSubrole values macOS gives a window that is a question put to the user, not a document.
DIALOG_SUBROLES = frozenset({"AXDialog", "AXSystemDialog"})


def is_dialog(subrole: object, modal: object, child_roles: object = ()) -> bool:
    """Whether the front window is a dialog, alert or sheet waiting on the user.

    Structure only: a window's subrole, whether it is modal, and the roles (not the text)
    of its direct children. No title, label or value is read."""
    if isinstance(subrole, str) and subrole in DIALOG_SUBROLES:
        return True
    if modal is True:
        return True
    return isinstance(child_roles, (list, tuple)) and any(r == "AXSheet" for r in child_roles)


MAX_DOMAIN = 253
_LABEL = re.compile(r"^(?!-)[a-z0-9-]{1,63}(?<!-)$")
# Names that only mean something on this Mac or this network: never sent.
_PRIVATE_SUFFIXES = ("localhost", "local", "internal", "lan", "home", "home.arpa", "localdomain", "intranet", "corp")


def clean_domain(raw: object) -> str | None:
    """The lowercase host of a web address, or None.

    Only the host leaves: no scheme, path, query, fragment, port or user info. Anything that
    is not an http(s) address (file://, about:, chrome://), an IP address, localhost, a
    single-label or private name (.local, .internal and the like) becomes None. A bare host
    is accepted too, so cleaning a cleaned domain gives the same domain."""
    if not isinstance(raw, str) or not raw or len(raw) > 4096:
        return None
    s = raw.strip()
    if "://" in s:
        scheme, _, rest = s.partition("://")
        if scheme.lower() not in ("http", "https"):
            return None
        host = re.split(r"[/?#\\]", rest, maxsplit=1)[0]
        host = host.rpartition("@")[2]
        if host.startswith("["):  # an IPv6 literal
            return None
        host = host.partition(":")[0]
    else:
        host = s
    host = host.lower().rstrip(".")
    if not host or len(host) > MAX_DOMAIN:
        return None
    try:
        host.encode("ascii")
    except UnicodeEncodeError:
        try:
            host = host.encode("idna").decode("ascii")
        except (UnicodeError, ValueError):
            return None
    if len(host) > MAX_DOMAIN:
        return None
    labels = host.split(".")
    if len(labels) < 2 or not all(_LABEL.match(label) for label in labels):
        return None
    if labels[-1].isdigit():  # 10.0.0.1, or a name that ends like one
        return None
    if any(host == p or host.endswith("." + p) for p in _PRIVATE_SUFFIXES):
        return None
    return host


def clean_idle(value: object) -> float | None:
    """Seconds since something happened, rounded and in range, or None when unknown."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    v = float(value)
    if v != v or v in (float("inf"), float("-inf")):
        return None
    return round(min(86_400.0, max(0.0, v)), 1)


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


def _clean_clip(clip: object) -> dict[str, str] | None:
    if not isinstance(clip, dict) or set(clip) != {"kind", "text"}:
        return None
    kind, text = clip["kind"], clip["text"]
    if kind not in KINDS or not isinstance(text, str) or not text or len(text) > MAX_SENT or _CONTROL.search(text):
        return None
    return {"kind": kind, "text": text}


MAX_DOCK = 12
_BADGE = re.compile(r"^\d{1,4}\+?$")


def clean_dock(badges: object, allowed: set[str]) -> dict[str, str] | None:
    """Only the named messaging apps, and only a numeric badge ("12", "99+"). Anything else is dropped."""
    if not isinstance(badges, dict) or not allowed:
        return None
    out: dict[str, str] = {}
    for name, badge in badges.items():
        if len(out) >= MAX_DOCK:
            break
        if isinstance(name, str) and name in allowed and isinstance(badge, str) and _BADGE.match(badge.strip()):
            out[name] = badge.strip()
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
    dialog: bool | None = None,
    clip: dict[str, Any] | None = None,
    scroll_idle_s: float | None = None,
    domain: str | None = None,
    dock: dict[str, str] | None = None,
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
        # Whether the front window is a dialog or sheet (structure only, never its text). None: unknown.
        "dialog": dialog if isinstance(dialog, bool) else None,
        # Only on the sample right after a copy that looked like a tracking number, date, address or error
        # (core/clipboard.py), and only when main asked for it. Never anything else from the clipboard.
        "clip": _clean_clip(clip),
        # Seconds since the last scroll-wheel or trackpad scroll (not where or how far). None: not asked for, or unknown.
        "scrollIdleS": clean_idle(scroll_idle_s),
        # The host of the front browser tab, only when main asked for it. Never a path or query.
        "domain": clean_domain(domain),
        # Messaging apps' Dock badges, by Dock name, only those main named (D83). A count, never content.
        "dock": dock if dock else None,
        "permissions": {"accessibility": bool(accessibility)},
    }
