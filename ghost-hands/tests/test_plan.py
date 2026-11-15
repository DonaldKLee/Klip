"""A visible plan: validation, one step in progress, and the done_when check."""

import json

import pytest
from hypothesis import given, strategies as st

from ghost_hands.actions import Actuator
from ghost_hands.core import plan as planning
from ghost_hands.core.errors import ErrorCode, ToolError
from ghost_hands.server import INSTRUCTIONS

from .fakes import FakeBridge, FakeDesktop

text = st.text(alphabet=st.characters(blacklist_categories=("Cs", "Cc")), min_size=1, max_size=40).filter(lambda s: s.strip())


def make():
    bridge = FakeBridge()
    return Actuator(FakeDesktop(), bridge, sleep=lambda s: None, exclude_pids=set()), bridge


def test_a_new_plan_starts_on_its_first_step():
    p = planning.make_plan("Find who does not follow back", ["Load Following", "Load Followers", "Compare"], "Both lists loaded, counts match the profile")
    assert [s.status for s in p.steps] == ["doing", "pending", "pending"]
    assert planning.current(p) == (1, p.steps[0])


@pytest.mark.parametrize(
    "goal,steps,done",
    [("", ["a"], "x"), ("g", [], "x"), ("g", ["a"], ""), ("g", ["a"], "   "), ("g", ["a"] * 13, "x"), ("g", ["x" * 141], "x"), ("g", [1], "x"), ("g", "abc", "x"), (None, ["a"], "x")],
)
def test_a_bad_plan_is_refused_whole(goal, steps, done):
    with pytest.raises(planning.PlanError):
        planning.make_plan(goal, steps, done)


@given(st.lists(text, min_size=1, max_size=12), st.data())
def test_only_one_step_is_ever_in_progress(steps, data):
    p = planning.make_plan("g", steps, "d")
    for _ in range(data.draw(st.integers(0, 15))):
        p = planning.update_plan(p, data.draw(st.integers(1, len(steps))), data.draw(st.sampled_from(planning.STATUSES)))
        assert sum(1 for s in p.steps if s.status == "doing") <= 1
        assert len(p.steps) == len(steps)


def test_finishing_every_step_says_to_check_done_when():
    p = planning.make_plan("g", ["a", "b"], "the count matches")
    assert planning.advice(p) is None
    p = planning.update_plan(planning.update_plan(p, 1, "done"), 2, "done")
    assert planning.finished(p) and planning.advice(p) == planning.CHECK_DONE
    assert planning.summary(p)["done_when"] == "the count matches"


def test_a_blocked_step_says_to_revise_or_tell_the_user():
    p = planning.update_plan(planning.make_plan("g", ["a", "b"], "d"), 1, "blocked", "page needs a login")
    assert planning.advice(p) == planning.BLOCKED_ADVICE


@pytest.mark.parametrize("step,status", [(0, "done"), (3, "done"), (True, "done"), ("1", "done"), (1, "finished"), (1, None)])
def test_a_bad_update_changes_nothing(step, status):
    p = planning.make_plan("g", ["a", "b"], "d")
    with pytest.raises(planning.PlanError):
        planning.update_plan(p, step, status)


def test_the_tools_send_the_plan_to_klip_and_ask_for_no_decision():
    act, bridge = make()
    out = act.set_plan("Do it", ["one", "two"], "it shows")
    assert "Step 1 of 2" in out and "Done when: it shows" in out
    assert bridge.requests == []
    assert bridge.plans[-1]["steps"][0] == {"text": "one", "status": "doing"}
    res = json.loads(act.update_plan(1, "done"))
    assert res["step"] == "2 of 2: two"
    assert bridge.plans[-1]["steps"][0]["status"] == "done"
    assert bridge.requests == []


def test_replacing_a_plan_counts_a_revision():
    act, bridge = make()
    act.set_plan("g", ["a"], "d")
    act.set_plan("g", ["a", "b"], "d")
    assert bridge.plans[-1]["revision"] == 2


def test_no_plan_without_a_bridge_and_no_update_before_a_plan():
    act, bridge = make()
    with pytest.raises(ToolError) as e:
        act.update_plan(1, "done")
    assert e.value.code == ErrorCode.INVALID_ARGUMENT
    bridge.connected = False
    with pytest.raises(ToolError) as e:
        act.set_plan("g", ["a"], "d")
    assert e.value.code == ErrorCode.BRIDGE_UNAVAILABLE


def test_the_plan_shows_in_the_look_progress():
    act, _ = make()
    act.set_plan("Find them", ["Load lists", "Compare"], "both lists fully loaded")
    obs = act.observe(False)
    plan = obs.summary["progress"]["plan"]
    assert plan["done_when"] == "both lists fully loaded" and plan["step"].startswith("1 of 2")


def test_the_instructions_ask_for_a_plan_and_a_done_check():
    assert "set_plan" in INSTRUCTIONS and "done_when" in INSTRUCTIONS
    assert "nothing new loads" in INSTRUCTIONS


def test_a_finished_plan_is_reported_once_then_dropped():
    act, _ = make()
    act.set_plan("g", ["a"], "d")
    act.update_plan(1, "done")
    assert "plan" in act.observe(False).summary["progress"]
    assert "plan" not in act.observe(False).summary["progress"]
