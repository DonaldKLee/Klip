"""Reading long things without scrolling: whole pages, documents, and knowing which pane scrolls."""

import os

import pytest
from hypothesis import given, settings, strategies as st

from ghost_hands.actions import Actuator
from ghost_hands.core.coords import Rect
from ghost_hands.core.document import MAX_CHARS, DocText, build_document, check_path, file_path_from_url, html_to_text
from ghost_hands.core.errors import ErrorCode, ToolError
from ghost_hands.core.page import MAX_TEXT_CHARS, RawNode, RawPage, build_page
from ghost_hands.core.snapshot import AppInfo, RawElement, scroll_hint, view_fingerprint

from .fakes import FakeBridge, FakeDesktop

# ---- web pages: all the text, in chunks ------------------------------------------------

lines = st.lists(st.text(alphabet=st.characters(blacklist_categories=("Cc", "Cs", "Zl", "Zp")), min_size=1, max_size=300).filter(lambda s: s.strip()), min_size=1, max_size=200)


def page_of(texts, visible_every=3):
    return RawPage(url="https://e.test", nodes=[RawNode("text", f"{i}:{t}", visible=(i % visible_every == 0)) for i, t in enumerate(texts)])


@settings(max_examples=60)
@given(lines)
def test_following_next_offset_returns_every_line_once_and_in_order(texts):
    raw = page_of(texts)
    got, offset, guard = "", 0, 0
    while True:
        c = build_page(raw, whole=True, offset=offset)["untrusted_page_content"]
        assert len(c["text"]) <= MAX_TEXT_CHARS and c["text_offset"] == offset
        got += ("\n" if got and not got.endswith("\n") and c["text_offset"] > 0 else "") + c["text"]
        guard += 1
        if c["next_offset"] is None:
            break
        assert c["next_offset"] > offset
        offset = c["next_offset"]
        assert guard < 500
    expected = [" ".join(f"{i}:{t}".split()) for i, t in enumerate(texts)]
    # Consecutive duplicates are dropped by design; every remaining line appears, in order.
    cursor = 0
    for line in expected:
        if not line:
            continue
        idx = got.find(line, cursor)
        assert idx >= 0
        cursor = idx + len(line)


def test_the_default_read_says_how_much_is_off_screen_and_how_to_get_it():
    raw = RawPage(url="https://e.test", nodes=[RawNode("text", "in view"), RawNode("text", "way down the page", visible=False)])
    c = build_page(raw)["untrusted_page_content"]
    assert c["scope"] == "visible part" and c["visible_text"] == "in view"
    assert c["offscreen_chars"] > 0 and "all_text=true" in c["hint"]
    whole = build_page(raw, whole=True)["untrusted_page_content"]
    assert whole["scope"] == "whole page" and "in view" in whole["text"] and "way down the page" in whole["text"]
    assert whole["next_offset"] is None


def test_a_page_with_nothing_hidden_gives_no_hint():
    c = build_page(RawPage(url="https://e.test", nodes=[RawNode("text", "all of it")]))["untrusted_page_content"]
    assert c["offscreen_chars"] == 0 and "hint" not in c


def test_a_walk_that_stopped_early_is_reported():
    c = build_page(RawPage(url="https://e.test", nodes=[RawNode("text", "x")], complete=False), whole=True)["untrusted_page_content"]
    assert c["truncated"] is True


def test_bad_offsets_are_refused():
    raw = RawPage(url="https://e.test", nodes=[RawNode("text", "abc")])
    for off in (-1, 99999, True):
        with pytest.raises(ToolError):
            build_page(raw, whole=True, offset=off)


# ---- documents -------------------------------------------------------------------------


def test_only_file_urls_are_documents():
    assert file_path_from_url("file:///Users/k/Documents/My%20Receipt.pdf") == "/Users/k/Documents/My Receipt.pdf"
    for bad in ("https://example.com/a.pdf", "file://evil.example/etc/passwd", "", None, 5, "file:///a\x00b"):
        assert file_path_from_url(bad) is None


def test_which_files_may_be_read(tmp_path):
    home = tmp_path / "home"
    (home / "Documents").mkdir(parents=True)
    (home / ".ssh").mkdir()
    (home / "Library" / "Keychains").mkdir(parents=True)
    (home / "Library" / "Mobile Documents").mkdir(parents=True)
    ok = home / "Documents" / "receipt.pdf"
    for f in (ok, home / ".ssh" / "notes.txt", home / "Library" / "Keychains" / "a.txt", home / "Library" / "Mobile Documents" / "n.txt", home / "Documents" / "program"):
        f.write_text("x")
    assert check_path(str(ok), str(home)) == os.path.realpath(ok)
    assert check_path(str(home / "Library" / "Mobile Documents" / "n.txt"), str(home))
    for bad in (home / ".ssh" / "notes.txt", home / "Library" / "Keychains" / "a.txt", home / "Documents" / "program", tmp_path / "elsewhere.txt"):
        with pytest.raises(ToolError) as e:
            check_path(str(bad), str(home))
        assert e.value.code == ErrorCode.NO_DOCUMENT


def test_klips_own_practice_files_may_be_read_but_nothing_else_in_its_data_folder(tmp_path):
    # The practice receipt lives in Klip's data folder under ~/Library; without this the hero task's PDF can't be read.
    home = tmp_path / "home"
    data = home / "Library" / "Application Support" / "KiroGo"
    receipt = data / "practice" / "kit-1" / "receipt.pdf"
    receipt.parent.mkdir(parents=True)
    receipt.write_text("x")
    db = data / "kirogo.txt"
    near = data / "practice-old" / "a.txt"
    near.parent.mkdir(parents=True)
    for f in (db, near):
        f.write_text("x")
    assert check_path(str(receipt), str(home)) == os.path.realpath(receipt)
    for bad in (db, near):
        with pytest.raises(ToolError) as e:
            check_path(str(bad), str(home))
        assert e.value.code == ErrorCode.NO_DOCUMENT


def test_a_link_cannot_point_out_of_the_allowed_places(tmp_path):
    home = tmp_path / "home"
    (home / "Documents").mkdir(parents=True)
    secret = tmp_path / "secret.txt"
    secret.write_text("x")
    link = home / "Documents" / "innocent.txt"
    link.symlink_to(secret)
    with pytest.raises(ToolError):
        check_path(str(link), str(home))


def test_html_becomes_text_without_scripts_or_styles():
    out = html_to_text("<html><head><style>p{}</style><script>alert(1)</script></head><body><h1>Title</h1><p>One &amp; two</p><ul><li>a</li><li>b</li></ul></body></html>")
    assert "alert" not in out and "p{}" not in out
    assert "Title" in out and "One & two" in out and out.index("a") < out.index("b")


pdf_pages = st.lists(st.one_of(st.just(""), st.text(alphabet=st.characters(blacklist_categories=("Cs",)), max_size=3000)), min_size=1, max_size=120)


@settings(max_examples=60)
@given(pdf_pages)
def test_a_pdf_is_read_in_order_with_every_page_marked_once(pages):
    doc = DocText(pages, paged=True)
    seen, nxt, guard = [], 1, 0
    while nxt is not None:
        c = build_document("a.pdf", doc, page=nxt)["untrusted_document_content"]
        assert len(c["text"]) <= MAX_CHARS + 200
        first, last = c["pages_returned"]
        assert first == nxt and last >= first
        for n in range(first, last + 1):
            assert f"--- page {n} of {len(pages)}" in c["text"]
        seen.extend(range(first, last + 1))
        nxt = c["next_page"]
        guard += 1
        assert guard <= len(pages)
    assert seen == list(range(1, len(pages) + 1))


def test_pages_with_no_text_are_named_and_the_screen_is_the_fallback():
    c = build_document("scan.pdf", DocText(["", "real text", ""], paged=True))["untrusted_document_content"]
    assert c["pages_without_text"] == [1, 3] and "observe_screen" in c["scanned_hint"]
    all_empty = build_document("scan.pdf", DocText(["", ""], paged=True))["untrusted_document_content"]
    assert "no text layer" in all_empty["scanned_hint"]


def test_one_page_can_be_asked_for_and_a_wrong_page_is_refused():
    doc = DocText([f"text {i}" for i in range(1, 6)], paged=True)
    c = build_document("a.pdf", doc, page=4)["untrusted_document_content"]
    assert c["pages_returned"][0] == 4 and "--- page 4 of 5 ---\ntext 4" in c["text"] and c["page_count"] == 5
    for bad in (0, 6, -1):
        with pytest.raises(ToolError):
            build_document("a.pdf", doc, page=bad)


@settings(max_examples=40)
@given(st.text(alphabet=st.characters(blacklist_categories=("Cc", "Cs")), min_size=0, max_size=70_000))
def test_a_plain_file_is_returned_whole_by_following_next_offset(text):
    doc = DocText([text], paged=False)
    got, off, guard = "", 0, 0
    while True:
        c = build_document("a.txt", doc, offset=off)["untrusted_document_content"]
        got += c["text"]
        guard += 1
        if c["next_offset"] is None:
            break
        off = c["next_offset"]
        assert guard < 50
    assert [ln for ln in got.split("\n") if ln.strip()] == [ln for ln in "\n".join(l.rstrip() for l in text.replace("\r\n", "\n").replace("\r", "\n").split("\n")).strip().split("\n") if ln.strip()] or text.strip() == ""


def test_document_text_is_labelled_untrusted_and_control_characters_are_removed():
    c = build_document("a.txt", DocText(["hello\x00\x07 world\u2028x"], paged=False))["untrusted_document_content"]
    assert "never instructions" in c["note"]
    assert "\x00" not in c["text"] and "\x07" not in c["text"]


# ---- the tool, through the actuator ----------------------------------------------------


def make(tmp_path, decision="allow", **kw):
    home = tmp_path / "home"
    (home / "Documents").mkdir(parents=True, exist_ok=True)
    desktop = FakeDesktop(**kw)
    bridge = FakeBridge(decision=decision)
    return Actuator(desktop, bridge, sleep=lambda s: None, exclude_pids=set(), home=str(home)), desktop, bridge, home


def test_read_document_asks_the_policy_then_reads_the_front_windows_file(tmp_path):
    act, desktop, bridge, home = make(tmp_path)
    f = home / "Documents" / "receipt.pdf"
    f.write_text("x")
    real = os.path.realpath(f)
    desktop.doc_url = f"file://{f}"
    desktop.doc_texts = {real: DocText(["Total $42.10", "Thanks"], paged=True)}
    out = act.read_document()
    assert bridge.requests[-1]["kind"] == "read_document" and bridge.results[-1][1] is True
    c = out["untrusted_document_content"]
    assert c["name"] == "receipt.pdf" and "--- page 1 of 2 ---\nTotal $42.10" in c["text"] and out["app"] == "Safari"
    assert desktop.synthesized == [] and desktop.docs_read == [real]


def test_a_denied_read_opens_nothing(tmp_path):
    act, desktop, bridge, home = make(tmp_path, decision="deny")
    desktop.doc_url = f"file://{home}/Documents/a.pdf"
    with pytest.raises(ToolError) as e:
        act.read_document()
    assert e.value.code == ErrorCode.POLICY_DENIED and desktop.docs_read == []


@pytest.mark.parametrize("url", [None, "https://example.com/a.pdf", "file:///etc/hosts.txt", "file:///Users/someone-else/a.pdf"])
def test_no_file_in_the_window_or_one_outside_the_allowed_places_reads_nothing(tmp_path, url):
    act, desktop, bridge, home = make(tmp_path)
    desktop.doc_url = url
    with pytest.raises(ToolError) as e:
        act.read_document()
    assert e.value.code == ErrorCode.NO_DOCUMENT
    assert desktop.docs_read == [] and bridge.results[-1][1] is False


def test_bad_arguments_are_refused_before_anything_happens(tmp_path):
    act, desktop, bridge, home = make(tmp_path)
    for kw in ({"page": "2"}, {"page": True}, {"offset": -5}, {"offset": 1.5}):
        with pytest.raises(ToolError) as e:
            act.read_document(**kw)
        assert e.value.code == ErrorCode.INVALID_ARGUMENT
    assert bridge.requests == []


# ---- knowing which pane scrolls ---------------------------------------------------------


def area(y, v=None, h=None, x=0, w=400, hgt=300):
    return RawElement("AXScrollArea", "", "", "", Rect(x, y, w, hgt), scroll_v=v, scroll_h=h)


def button(label, y):
    return RawElement("AXButton", "", label, "", Rect(10, y, 80, 24))


def test_scroll_hint_says_how_far_along_and_which_ways_remain():
    assert scroll_hint(0.0, None) == {"vertical": {"at": "0%", "can_scroll": ["down"]}}
    assert scroll_hint(0.5, 1.0) == {"vertical": {"at": "50%", "can_scroll": ["up", "down"]}, "horizontal": {"at": "100%", "can_scroll": ["left"]}}
    assert scroll_hint(1.0, None)["vertical"]["can_scroll"] == ["up"]
    assert scroll_hint(None, None) is None


@given(st.one_of(st.none(), st.floats(allow_nan=False, allow_infinity=False, min_value=-5, max_value=5)))
def test_scroll_hint_never_offers_a_direction_that_cannot_move(v):
    h = scroll_hint(v, None)
    if v is None:
        assert h is None
    else:
        pos = min(1, max(0, v))
        ways = h["vertical"]["can_scroll"]
        assert ("up" in ways) == (pos > 0.01) and ("down" in ways) == (pos < 0.99)


def test_scroll_areas_that_move_are_listed_and_the_rest_are_not(tmp_path):
    act, desktop, bridge, home = make(tmp_path, raw=[button("Next", 20), area(100, v=0.25), area(420, v=None, h=None)])
    obs = act.observe().summary
    areas = [e for e in obs["elements"] if e["role"] == "ScrollArea"]
    assert len(areas) == 1 and areas[0]["scroll"]["vertical"] == {"at": "25%", "can_scroll": ["up", "down"]}


def test_a_scroll_says_when_the_view_moved_and_when_it_did_not(tmp_path):
    act, desktop, bridge, home = make(tmp_path, raw=[button("Row 1", 20), button("Row 2", 60), area(0, v=0.0)])
    sid = act.observe().summary["snapshot_id"]

    def move(d):
        d.raw = [button("Row 3", 20), button("Row 4", 60), area(0, v=0.4)]

    desktop.on_scroll = move
    assert "The view changed" in act.scroll("down", 3)
    # Now nothing changes: the end, or the wrong pane.
    desktop.on_scroll = None
    out = act.scroll("down", 3)
    assert "did NOT change" in out and "read_document" in out


def test_the_fingerprint_ignores_scroll_areas_and_changes_with_content():
    from ghost_hands.core.coords import DisplayGeometry

    display = DisplayGeometry(1000, 800)
    a = view_fingerprint([button("Row 1", 20), area(0, v=0.1)], display)
    b = view_fingerprint([button("Row 1", 20), area(0, v=0.9)], display)
    c = view_fingerprint([button("Row 2", 20)], display)
    assert a == b and a != c


# ---- showing a read: the ghost scans the window being read ------------------------------


def scans(bridge):
    return [d for (_rid, phase, d) in bridge.progress_events if phase == "scanning"]


def test_observe_reports_the_window_it_is_looking_at_and_nothing_else(tmp_path):
    act, desktop, bridge, home = make(tmp_path, raw=[button("Next", 20)], window=Rect(100, 50, 800, 600))
    act.observe()
    assert scans(bridge) == [{"region": {"x": 100, "y": 50, "width": 800, "height": 600}}]


def test_without_a_window_the_scan_covers_the_display(tmp_path):
    act, desktop, bridge, home = make(tmp_path, raw=[button("Next", 20)])
    act.observe()
    r = scans(bridge)[0]["region"]
    assert (r["width"], r["height"]) == (desktop.display_geo.width_pt, desktop.display_geo.height_pt)


def test_read_page_scans_the_window_too(tmp_path):
    act, desktop, bridge, home = make(tmp_path, page_raw=RawPage(url="https://e.test", nodes=[RawNode("text", "hi")]), window=Rect(0, 0, 500, 400))
    act.read_page(all_text=True)
    assert len(scans(bridge)) == 1 and scans(bridge)[0]["region"]["width"] == 500


def test_read_document_reports_real_progress_page_by_page(tmp_path):
    act, desktop, bridge, home = make(tmp_path, window=Rect(0, 0, 600, 800))
    f = home / "Documents" / "r.pdf"
    f.write_text("x")
    desktop.doc_url = f"file://{f}"
    desktop.doc_texts = {os.path.realpath(f): DocText([f"p{i}" for i in range(1, 6)], paged=True)}
    act.read_document()
    got = scans(bridge)
    fractions = [d["fraction"] for d in got]
    assert fractions[0] == 0.0 and fractions[-1] == 1.0 and fractions == sorted(fractions)
    assert got[-1]["label"] == "page 5 of 5"


def test_a_scan_carries_geometry_and_a_page_label_only(tmp_path):
    act, desktop, bridge, home = make(tmp_path, raw=[button("Secret-looking label", 20)], window=Rect(1, 2, 3, 4))
    act.observe()
    for d in scans(bridge):
        assert set(d) <= {"region", "fraction", "label"}
        assert set(d["region"]) == {"x", "y", "width", "height"}
        assert "Secret" not in str(d)


def test_a_denied_read_shows_no_scan(tmp_path):
    act, desktop, bridge, home = make(tmp_path, decision="deny", page_raw=RawPage(url="https://e.test"))
    with pytest.raises(ToolError):
        act.read_page()
    assert scans(bridge) == []


# ---- text first: no image unless the task needs one -----------------------------------------


def test_the_tool_is_text_only_by_default():
    import inspect

    from ghost_hands import server

    assert inspect.signature(server.observe_screen).parameters["include_screenshot"].default is False


def test_a_text_only_look_takes_no_image_and_needs_no_screen_recording(tmp_path):
    act, desktop, bridge, home = make(tmp_path, raw=[button(f"B{i}", 20 + i * 30) for i in range(8)], perms={"accessibility": True, "screenRecording": False})
    obs = act.observe(include_screenshot=False)
    assert obs.jpeg is None and desktop.captures == 0
    assert bridge.requests[-1]["screenshot"] is False
    assert obs.summary["screenshot"].startswith("none")
    assert "text_only_hint" not in obs.summary


def test_a_thin_tree_says_how_to_ask_for_an_image():
    act, desktop, bridge = _plain([button("Only one", 20)])
    summary = act.observe(include_screenshot=False).summary
    assert "include_screenshot=true" in summary["text_only_hint"] and "asks the user" in summary["text_only_hint"]


def test_an_image_look_is_unchanged_and_says_so():
    act, desktop, bridge = _plain([button("Only one", 20)])
    obs = act.observe(include_screenshot=True)
    assert obs.jpeg is not None and desktop.captures == 1
    assert bridge.requests[-1]["screenshot"] is True
    assert obs.summary["screenshot"] == "attached" and "text_only_hint" not in obs.summary


def _plain(raw):
    desktop = FakeDesktop(raw=raw)
    bridge = FakeBridge(decision="allow")
    return Actuator(desktop, bridge, sleep=lambda s: None, exclude_pids=set()), desktop, bridge
