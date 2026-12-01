"""sent-image-preview: the copy shown in Klip's chat is small, a real JPEG, and made in memory."""
import io

from hypothesis import given, settings, strategies as st
from PIL import Image

from ghost_hands.actions import Actuator
from ghost_hands.core.thumbnail import MAX_BYTES, MAX_SIDE, thumbnail


def _jpeg(w: int, h: int, noise: bool = False) -> bytes:
    img = Image.effect_noise((w, h), 80).convert("RGB") if noise else Image.new("RGB", (w, h), (40, 90, 160))
    out = io.BytesIO()
    img.save(out, format="JPEG", quality=95)
    return out.getvalue()


@settings(max_examples=25, deadline=None)
@given(st.integers(min_value=1, max_value=2400), st.integers(min_value=1, max_value=1600), st.booleans())
def test_any_image_comes_out_small(w, h, noise):
    small = thumbnail(_jpeg(w, h, noise))
    assert small is not None
    assert small[:3] == b"\xff\xd8\xff"
    assert len(small) <= MAX_BYTES
    with Image.open(io.BytesIO(small)) as im:
        assert max(im.size) <= MAX_SIDE


@given(st.binary(max_size=64))
def test_bytes_that_are_not_an_image_give_nothing(data):
    if data[:3] != b"\xff\xd8\xff":
        assert thumbnail(data) is None


def _actuator():
    from tests.fakes import FakeBridge, FakeDesktop

    desktop, bridge = FakeDesktop(), FakeBridge()
    return Actuator(desktop, bridge, sleep=lambda s: None, exclude_pids=set()), desktop, bridge


def test_an_image_look_sends_a_copy_of_that_image_under_its_request_id():
    act, desktop, bridge = _actuator()
    desktop.capture_jpeg = lambda image, exclude, quality=70: _jpeg(1200, 800)
    act.observe(include_screenshot=True)
    assert len(bridge.images) == 1
    rid, data = bridge.images[0]
    assert rid == "r1"
    assert data and all(c.isalnum() or c in "+/=" for c in data)


def test_a_text_only_look_sends_no_image():
    act, desktop, bridge = _actuator()
    act.observe(include_screenshot=False)
    assert bridge.images == []


def test_a_broken_thumbnail_never_fails_the_look(monkeypatch):
    import ghost_hands.actions as actions

    act, desktop, bridge = _actuator()
    desktop.capture_jpeg = lambda image, exclude, quality=70: _jpeg(100, 100)

    def boom(_):
        raise RuntimeError("decompression bomb")

    monkeypatch.setattr(actions, "thumbnail", boom)
    obs = act.observe(include_screenshot=True)
    assert obs.jpeg is not None
    assert bridge.images == []
