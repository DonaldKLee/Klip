"""A web form field named by a <label for> gets that label (AXTitleUIElement). The AX reads are faked:
no real accessibility call is made, nothing on screen is touched."""

import pytest

from ghost_hands.core.coords import Rect
from ghost_hands.core.snapshot import RawElement

quartz = pytest.importorskip("ghost_hands.macos.quartz")


class Node:
    def __init__(self, **attrs):
        self.attrs = attrs


def fake_ax(monkeypatch):
    monkeypatch.setattr(quartz, "_ax_value", lambda el, attr: el.attrs.get(attr) if isinstance(el, Node) else None)


def field(label="", role="AXTextField", subrole=""):
    return RawElement(role=role, subrole=subrole, label=label, value="", frame=Rect(0, 0, 100, 20))


def test_an_unnamed_field_takes_its_label_elements_text(monkeypatch):
    fake_ax(monkeypatch)
    label = Node(AXRole="AXGroup", AXChildren=[Node(AXRole="AXStaticText", AXValue="Taxi to   airport")])
    out = quartz._with_title_element(field(), Node(AXTitleUIElement=label))
    assert out.label == "Taxi to airport"


def test_a_label_elements_own_value_wins(monkeypatch):
    fake_ax(monkeypatch)
    out = quartz._with_title_element(field(), Node(AXTitleUIElement=Node(AXValue="Total")))
    assert out.label == "Total"


def test_a_named_field_a_password_field_and_a_button_are_left_alone(monkeypatch):
    fake_ax(monkeypatch)
    el = Node(AXTitleUIElement=Node(AXValue="Other"))
    assert quartz._with_title_element(field("Parking"), el).label == "Parking"
    assert quartz._with_title_element(field(subrole="AXSecureTextField"), el).label == ""
    assert quartz._with_title_element(field(role="AXButton"), el).label == ""
    assert quartz._with_title_element(None, el) is None


def test_no_label_element_keeps_the_field_as_it_was(monkeypatch):
    fake_ax(monkeypatch)
    raw = field()
    assert quartz._with_title_element(raw, Node()) is raw
    assert quartz._with_title_element(raw, Node(AXTitleUIElement=Node(AXValue="   "))) is raw
