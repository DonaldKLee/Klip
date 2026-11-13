"""Knowing whether the last step worked, and what to try next (Remote control's work loop).

An agent that acts blind repeats a step that did nothing, or gives up. After every look, this
compares what is on screen with the last look. If actions ran and nothing changed, the result
says so and gives advice that escalates with each failure in a row: look again, switch to
the keyboard, reset (close and reopen, go back), then restart the app or take another route.
It also lists what was tried lately, so the agent does not repeat itself.

Only fingerprints of what was on screen (roles, short labels and rough places) and one-line
summaries of Klip's own actions are kept, in memory, for the life of the server. Pure.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

# Actions that change something, so a look afterwards should show a difference.
ACTING_KINDS = frozenset({"click", "type", "keys", "scroll", "drag", "open_app", "quit_app"})

KEEP_RECENT = 8
SHOW_RECENT = 6

GOAL_CHECK = "Before you act: say the goal in one line, what changed since your last look, and the single next step that moves you toward it."

_ADVICE = (
    "Your last step changed nothing on screen. Do not repeat it. Look at the screenshot again: is the target where you thought, is something in front of it (a menu, sheet, popover or dialog), is the page still loading, or is the focus in the wrong window?",
    "Two steps in a row changed nothing. Change the method, not the target: use the keyboard instead of the mouse (tab, arrows, return, cmd+f, cmd+l), scroll the pane that holds it, or press escape to clear what is in front.",
    "Three in a row. Reset and re-plan from what you can see: close the window or tab (cmd+w) and open it again, go back (cmd+[), or open the app again with open_app so it comes to the front.",
    "Still stuck. Restart the app: quit_app, then open_app (it asks the user first, because unsaved work can be lost). Or take another route to the same goal: the website instead of the app, another app, a search. If an app is frozen, quit_app with force=true is the last resort.",
)
_GIVE_UP = "Every route you tried failed. Stop and tell the user exactly what you tried, what you saw each time, and what is blocking you. Do not keep repeating steps."


def stuck_advice(unchanged_in_a_row: int) -> str | None:
    """What to do after this many acted-on looks that showed no change; None while things are moving."""
    if unchanged_in_a_row <= 0:
        return None
    if unchanged_in_a_row > len(_ADVICE) + 2:
        return _GIVE_UP
    return _ADVICE[min(unchanged_in_a_row, len(_ADVICE)) - 1]


@dataclass
class Progress:
    last_view: tuple | None = None
    last_app: str | None = None
    acted_since_look: int = 0
    unchanged: int = 0
    recent: list[str] = field(default_factory=list)

    def acted(self, kind: object) -> None:
        if kind in ACTING_KINDS:
            self.acted_since_look += 1

    def did(self, summary: str) -> None:
        """A step that ran: its one-line summary, never what was typed."""
        self.recent = [*self.recent, " ".join(str(summary).split())[:90]][-KEEP_RECENT:]

    def looked(self, view: tuple, app: str | None) -> dict[str, Any]:
        """The state after a look at the screen, and what to tell the agent about it."""
        # An empty view is a look that read nothing: it says nothing about whether the screen changed.
        known = bool(view) and self.last_view is not None and bool(self.last_view)
        changed: bool | None = None
        if known:
            changed = view != self.last_view or app != self.last_app
        acted = self.acted_since_look
        # Only a look that follows steps says whether they worked. A look with no step in between
        # (or one that read nothing) leaves the count alone, so looking again never hides being stuck.
        if acted > 0:
            if changed is False:
                self.unchanged += 1
            elif changed is True:
                self.unchanged = 0
        self.last_view, self.last_app, self.acted_since_look = view, app, 0
        out: dict[str, Any] = {"inputs_since_last_look": acted}
        if changed is not None:
            out["changed_since_last_look"] = changed
        advice = stuck_advice(self.unchanged)
        if self.unchanged > 0:
            out["unchanged_in_a_row"] = self.unchanged
        if self.recent:
            out["recently_tried"] = self.recent[-SHOW_RECENT:]
        out["next_step"] = advice if advice else GOAL_CHECK
        return out
