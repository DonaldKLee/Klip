"""Draw real marks on the real screen through the real pipeline (dev only).

1. Start the dev app with a bridge file:
     cd app && KIROGO_USER_DATA=/tmp/klip-dev KIROGO_CAPTURE_BRIDGE=/tmp/klip-bridge.json \
       KIROGO_CAPTURE_DIR=/tmp/klip-cap KIROGO_CAPTURE_SYSTEM=1 KIROGO_CAPTURE_DELAY=25000 npm run dev
2. From ghost-hands/:  PYTHONPATH=src uv run python scripts/live_doodle_check.py /tmp/klip-bridge.json [words]

Run it from a terminal with Accessibility access, with the app to mark in front. It reads that app (read-only), takes a snapshot, and calls mark_screen on the real bridge:
numbered badges and arrows on its first controls, a circle, a highlight on `words` if given, and a note with math.
The overlay draws them, and the dev capture saves the overlay and a system screenshot for a side by side check.
"""

import json
import os
import subprocess
import sys
import time

from ghost_hands.actions import Actuator
from ghost_hands.bridge import ENV_SOCKET, ENV_TOKEN_FILE, BridgeClient
from ghost_hands.core.coords import fit_image
from ghost_hands.core.snapshot import build_elements
from ghost_hands.macos.quartz import QuartzDesktop


def electron_pids() -> set[int]:
    out = subprocess.run(["pgrep", "-f", "Electron"], capture_output=True, text=True).stdout.split()
    return {int(p) for p in out if p.isdigit()}


def main(bridge_file: str, words: list[str]) -> None:
    info = json.load(open(bridge_file))
    os.environ[ENV_SOCKET] = info["socketPath"]
    os.environ[ENV_TOKEN_FILE] = info["tokenFile"]
    bridge = BridgeClient.from_env()
    exclude = electron_pids()
    desktop = QuartzDesktop()
    actuator = Actuator(desktop, bridge, exclude_pids=exclude)
    actuator.mark_watch = True
    app = desktop.target_app(exclude)
    if app is None:
        print("no target app")
        return
    display = desktop.display()
    elements = build_elements(desktop.elements(app, limit=600), display, fit_image(display))
    snap = actuator.snapshots.add(display, fit_image(display), app, elements)
    controls = [e for e in elements if e.role != "AXScrollArea" and e.label and not e.secure and 3 <= len(e.label) <= 40]
    # Controls with a unique label, so the marks can follow them.
    unique = [e for e in controls if sum(1 for o in controls if o.label == e.label) == 1][:4]
    print(f"target: {app.name}, {len(elements)} elements, {len(unique)} unique controls")
    if len(unique) < 3:
        print("not enough controls to draw a route")
        return
    marks = [
        {"kind": "badge", "element": unique[0].id, "n": 1},
        {"kind": "arrow", "element": unique[0].id, "to_element": unique[1].id},
        {"kind": "badge", "element": unique[1].id, "n": 2},
        {"kind": "circle", "element": unique[2].id},
        {"kind": "note", "element": unique[2].id, "text": "Solve for $x$:\n\n$$x = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}$$"},
    ]
    marks += [{"kind": "highlight", "text_match": w} for w in words]
    print(actuator.mark_screen(snap.id, marks))
    print("marks sent; waiting 25 s for the capture")
    time.sleep(25)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2:])
