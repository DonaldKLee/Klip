"""Send doodle marks to a running dev Klip through the real bridge (dev only).

Run the dev app with KIROGO_CAPTURE_BRIDGE=<file>, then from ghost-hands/:
    PYTHONPATH=src uv run python scripts/live_doodle_send.py <file>

The page layout is fixed (no screen is read), so this checks the real bridge, the app's protocol check,
controller, chat line and overlay, with a password field among the targets. It then re-sends the same set
moved down 20 points, as the watcher does after a scroll: the overlay should move and the chat should not
get a second line.
"""

import json
import os
import sys
import time

from ghost_hands.bridge import ENV_SOCKET, ENV_TOKEN_FILE, BridgeClient
from ghost_hands.core import marks
from ghost_hands.core.coords import DisplayGeometry, ImageGeometry, Rect
from ghost_hands.core.snapshot import Element, Snapshot, TextHit


def el(i: int, label: str, x: float, y: float, w: float = 150, h: float = 34, role: str = "AXButton", secure: bool = False) -> Element:
    r = Rect(x, y, w, h)
    return Element(f"e{i}", role, label, "", secure, True, r, r)


def main(bridge_file: str) -> None:
    info = json.load(open(bridge_file))
    os.environ[ENV_SOCKET] = info["socketPath"]
    os.environ[ENV_TOKEN_FILE] = info["tokenFile"]
    bridge = BridgeClient.from_env()
    bridge.ensure_connected()
    display = DisplayGeometry(1512, 982, 0, 0, 2.0)
    els = [
        el(1, "Pricing", 220, 140),
        el(2, "Account settings", 600, 140, 180),
        el(3, "Pay invoice", 220, 420, 140),
        el(4, "Password", 600, 420, role="AXTextField", secure=True),
    ]
    snap = Snapshot("s1", display, ImageGeometry(1512, 982), None, {e.id: e for e in els})

    def find(needle: str, limit: int) -> list[TextHit]:
        return [TextHit(Rect(220, 300, 190, 20), True)] if needle == "the total due" else []

    built = marks.build(
        snap,
        [
            {"kind": "badge", "element": "e1", "n": 1},
            {"kind": "arrow", "element": "e1", "to_element": "e2"},
            {"kind": "badge", "element": "e2", "n": 2},
            {"kind": "circle", "element": "e2"},
            {"kind": "highlight", "text_match": "the total due"},
            {"kind": "box", "element": "e4"},
            {"kind": "note", "element": "e3", "text": "Solve for $x$:\n\n$$x = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}$$"},
        ],
        1,
        find,
    )
    assert not isinstance(built, tuple)
    bridge.doodle(built.message)
    print("sent", len(built.message["marks"]), "marks; not placed:", built.unplaced)
    time.sleep(2)
    moved = json.loads(json.dumps(built.message))
    for m in moved["marks"]:
        m["rect"]["y"] += 20
    bridge.doodle(moved)
    print("re-sent the same set, moved down 20 points")
    time.sleep(40)


if __name__ == "__main__":
    main(sys.argv[1])
