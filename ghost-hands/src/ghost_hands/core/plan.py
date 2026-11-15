"""A visible plan: what the agent will do, and how it will know it is done.

The agent writes a short plan before a task of more than a few steps, with a `done_when` that
can be checked against what it has seen (a count, a visible state). It marks steps as it goes
and, before it finishes or gives up, checks `done_when`. Klip shows the plan as a checklist.

A plan is bookkeeping. It never grants anything: every action still waits for the policy
engine's decision. Pure; the server keeps one plan in memory and sends a copy to Klip each time
it changes.
"""

from __future__ import annotations

from dataclasses import dataclass, replace
from typing import Any

STATUSES = ("pending", "doing", "done", "skipped", "blocked")
MAX_STEPS = 12
MAX_STEP_CHARS = 140
MAX_GOAL_CHARS = 200
MAX_DONE_CHARS = 200
MAX_NOTE_CHARS = 140

CHECK_DONE = "All steps are marked done. Before you finish, check done_when against what you have actually seen. If it is not met, say which part is missing and why, instead of handing over a partial answer."
BLOCKED_ADVICE = "A step is blocked. Revise the plan with set_plan if another route exists, or tell the user exactly what blocks you."


class PlanError(ValueError):
    """The plan or the update is not valid; the message says what to fix."""


@dataclass(frozen=True)
class Step:
    text: str
    status: str = "pending"
    note: str = ""


@dataclass(frozen=True)
class Plan:
    goal: str
    done_when: str
    steps: tuple[Step, ...]
    revision: int = 1


def _clean(value: object, name: str, limit: int, allow_empty: bool = False) -> str:
    if not isinstance(value, str):
        raise PlanError(f"{name} must be text")
    text = " ".join(value.split())
    if not text and not allow_empty:
        raise PlanError(f"{name} can't be empty")
    if len(text) > limit:
        raise PlanError(f"{name} is longer than {limit} characters")
    return text


def make_plan(goal: object, steps: object, done_when: object, revision: int = 1) -> Plan:
    """A new plan with its first step in progress."""
    g = _clean(goal, "goal", MAX_GOAL_CHARS)
    d = _clean(done_when, "done_when", MAX_DONE_CHARS)
    if not isinstance(steps, (list, tuple)) or not 1 <= len(steps) <= MAX_STEPS:
        raise PlanError(f"steps must be a list of 1 to {MAX_STEPS} short steps")
    texts = [_clean(s, "a step", MAX_STEP_CHARS) for s in steps]
    built = tuple(Step(t, "doing" if i == 0 else "pending") for i, t in enumerate(texts))
    return Plan(g, d, built, revision)


def update_plan(plan: Plan, step: object, status: object, note: object = "") -> Plan:
    """Mark step number `step` (1 is the first). Only one step is in progress at a time."""
    if isinstance(step, bool) or not isinstance(step, int) or not 1 <= step <= len(plan.steps):
        raise PlanError(f"step must be a number from 1 to {len(plan.steps)}")
    if status not in STATUSES:
        raise PlanError(f"status must be one of: {', '.join(STATUSES)}")
    n = _clean(note if note is not None else "", "note", MAX_NOTE_CHARS, allow_empty=True)
    steps = list(plan.steps)
    if status == "doing":
        steps = [replace(s, status="pending") if s.status == "doing" else s for s in steps]
    steps[step - 1] = replace(steps[step - 1], status=str(status), note=n)
    return replace(plan, steps=tuple(steps))


def finished(plan: Plan) -> bool:
    return all(s.status in ("done", "skipped") for s in plan.steps)


def advice(plan: Plan) -> str | None:
    """What to do next, when the plan says something needs saying."""
    if any(s.status == "blocked" for s in plan.steps):
        return BLOCKED_ADVICE
    if finished(plan):
        return CHECK_DONE
    return None


def current(plan: Plan) -> tuple[int, Step] | None:
    """The step in progress, else the first one still to do."""
    for i, s in enumerate(plan.steps, 1):
        if s.status == "doing":
            return i, s
    for i, s in enumerate(plan.steps, 1):
        if s.status == "pending":
            return i, s
    return None


def summary(plan: Plan) -> dict[str, Any]:
    """A few lines for observe_screen's "progress" section: where the agent is and what done means."""
    out: dict[str, Any] = {"goal": plan.goal, "done_when": plan.done_when}
    cur = current(plan)
    if cur:
        out["step"] = f"{cur[0]} of {len(plan.steps)}: {cur[1].text}"
    out["steps_left"] = sum(1 for s in plan.steps if s.status in ("pending", "doing"))
    a = advice(plan)
    if a:
        out["advice"] = a
    return out


def wire(plan: Plan) -> dict[str, Any]:
    """What goes to Klip over the bridge (it checks every field again)."""
    return {"goal": plan.goal, "doneWhen": plan.done_when, "steps": [{"text": s.text, "status": s.status} for s in plan.steps], "revision": plan.revision}
