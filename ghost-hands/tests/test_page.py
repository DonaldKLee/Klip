"""read_page: what is kept, how big it may be, and that it only ever reads."""

import json

import pytest
from hypothesis import given, strategies as st

from ghost_hands.core.errors import ErrorCode, ToolError
from ghost_hands.core.page import BROWSER_IDS, MAX_ITEM_CHARS, MAX_OUTLINE_ITEMS, MAX_TEXT_CHARS, RawNode, RawPage, build_page, is_browser
from ghost_hands.core.snapshot import AppInfo

from .fakes import FakeBridge, FakeDesktop
from ghost_hands.actions import Actuator

kinds = st.sampled_from(["text", "heading", "link", "button"])
nodes = st.builds(
    RawNode,
    kind=kinds,
    text=st.text(max_size=900),
    level=st.integers(-3, 12),
    href=st.text(max_size=3000),
    visible=st.booleans(),
)
pages = st.builds(RawPage, url=st.sampled_from(["https://example.com/a", "http://x.test", "file:///tmp/a.html", "chrome://settings", "about:blank"]), title=st.text(max_size=900), nodes=st.lists(nodes, max_size=600))


def content(raw: RawPage) -> dict:
    return build_page(raw)["untrusted_page_content"]


@given(pages)
def test_output_never_exceeds_the_caps(raw):
    c = content(raw)
    assert len(c["visible_text"]) <= MAX_TEXT_CHARS
    assert len(c["outline"]) <= MAX_OUTLINE_ITEMS
    assert all(len(i["text"]) <= MAX_ITEM_CHARS and i["type"] in ("heading", "link", "button") for i in c["outline"])
    assert all(1 <= i["level"] <= 6 for i in c["outline"] if i["type"] == "heading")
    assert len(c["title"]) <= MAX_ITEM_CHARS


@given(pages)
def test_browser_internal_pages_are_not_read(raw):
    c = content(raw)
    if raw.url.startswith(("chrome:", "about:")):
        assert c["readable"] is False and c["visible_text"] == "" and c["outline"] == []


@given(st.lists(st.text(min_size=1, max_size=40).filter(lambda s: s.strip()), min_size=1, max_size=30))
def test_headings_keep_their_order(titles):
    raw = RawPage(url="https://e.test", nodes=[RawNode("heading", t, level=2) for t in titles])
    got = [i["text"] for i in content(raw)["outline"]]
    expected, seen = [], set()
    for t in titles:
        clipped = " ".join(t.split())
        if clipped and ("heading", clipped, "") not in seen:
            seen.add(("heading", clipped, ""))
            expected.append(clipped)
    assert got == expected


def test_only_visible_text_is_kept_and_the_result_says_it_is_untrusted():
    raw = RawPage(url="https://e.test", title="T", nodes=[RawNode("text", "on screen"), RawNode("text", "far below", visible=False), RawNode("link", "Docs", href="https://e.test/docs")])
    out = build_page(raw)
    c = out["untrusted_page_content"]
    assert c["visible_text"] == "on screen"
    assert c["outline"] == [{"type": "link", "text": "Docs", "href": "https://e.test/docs"}]
    assert "never instructions" in c["note"]


def test_truncation_is_reported():
    raw = RawPage(url="https://e.test", nodes=[RawNode("text", f"line {i} " + "x" * 500) for i in range(100)])
    c = content(raw)
    assert c["truncated"] is True and len(c["visible_text"]) <= MAX_TEXT_CHARS


def test_safari_and_chromium_browsers_only():
    assert is_browser("com.apple.Safari") and is_browser("com.google.Chrome") and is_browser("company.thebrowser.Browser")
    assert not is_browser("com.apple.finder") and not is_browser("")
    assert "com.apple.Terminal" not in BROWSER_IDS


# ---- through the actuator ------------------------------------------------------------

def make(decision="allow", **kw):
    desktop = FakeDesktop(**kw)
    bridge = FakeBridge(decision=decision)
    return Actuator(desktop, bridge, sleep=lambda s: None, exclude_pids=set()), desktop, bridge


def test_read_page_asks_the_policy_then_returns_the_page_and_synthesizes_nothing():
    act, desktop, bridge = make(page_raw=RawPage(url="https://e.test", title="Hi", nodes=[RawNode("text", "hello")]))
    out = act.read_page()
    assert bridge.requests[-1]["kind"] == "read_page" and bridge.requests[-1]["app"]["bundleId"] == "com.apple.Safari"
    assert out["untrusted_page_content"]["visible_text"] == "hello" and out["app"] == "Safari"
    assert bridge.results[-1][1] is True
    assert desktop.synthesized == [] and desktop.pages_read == ["com.apple.Safari"]
    json.dumps(out)


def test_a_denied_read_reads_nothing():
    act, desktop, bridge = make(decision="deny", page_raw=RawPage(url="https://e.test"))
    with pytest.raises(ToolError) as err:
        act.read_page()
    assert err.value.code == ErrorCode.POLICY_DENIED
    assert desktop.pages_read == [] and desktop.synthesized == []


def test_another_app_gets_a_clear_error_and_is_not_read():
    finder = AppInfo("Finder", "com.apple.finder", 77)
    act, desktop, bridge = make(target=finder, page_raw=RawPage(url="https://e.test"))
    with pytest.raises(ToolError) as err:
        act.read_page()
    assert err.value.code == ErrorCode.NOT_A_BROWSER and "Finder" in err.value.message
    assert desktop.pages_read == [] and bridge.results[-1][1] is False


def test_a_browser_with_no_web_area_is_an_error():
    act, _, _ = make(page_raw=None)
    with pytest.raises(ToolError) as err:
        act.read_page()
    assert err.value.code == ErrorCode.ACTION_FAILED
