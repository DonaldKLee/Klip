"""Scroll idle and the front tab's domain: off until main asks, host only, never more."""

import io
import ipaddress
import json
import re

from hypothesis import given
from hypothesis import strategies as st

from ghost_hands.core.sensing import MAX_DOMAIN, build_sample, clean_domain, clean_idle
from ghost_hands.core.snapshot import AppInfo
from ghost_hands.sense import SenseLoop

from .fakes import BROWSER, FakeSensors

HOST = re.compile(r"^[a-z0-9-]+(\.[a-z0-9-]+)+$")


def loop(sensors):
    out = io.StringIO()
    return SenseLoop(sensors, out, clock=lambda: 1_793_500_000.0), out


def on(lp, **extra):
    lp.configure({"watch": [BROWSER.bundle_id], "browsers": [BROWSER.bundle_id], "scroll": True, "domain": True, **extra})


def test_nothing_new_is_read_until_main_turns_it_on():
    sensors = FakeSensors()
    lp, out = loop(sensors)
    lp.configure({"watch": [BROWSER.bundle_id], "browsers": [BROWSER.bundle_id]})
    lp.tick()
    msg = json.loads(out.getvalue())
    assert msg["scrollIdleS"] is None and msg["domain"] is None
    assert sensors.urls_read == [] and sensors.scroll_reads == 0


def test_only_the_host_leaves():
    sensors = FakeSensors()
    lp, out = loop(sensors)
    on(lp)
    lp.tick()
    line = out.getvalue()
    msg = json.loads(line)
    assert msg["domain"] == "news.example.com"
    assert msg["scrollIdleS"] == 4.0
    for secret in ("story", "id=7", "#top", "pw@", "8443", "://"):
        assert secret not in line  # no scheme, path, query, fragment, port or user info


def test_domain_needs_a_watched_browser_and_accessibility():
    sensors = FakeSensors()
    lp, _ = loop(sensors)
    lp.configure({"watch": [], "browsers": [BROWSER.bundle_id], "domain": True})
    assert lp.tick()["domain"] is None
    lp.configure({"watch": [BROWSER.bundle_id], "browsers": []})
    assert lp.tick()["domain"] is None
    assert sensors.urls_read == []
    mail = FakeSensors(app=AppInfo("Mail", "com.apple.mail", 77))
    lp2, _ = loop(mail)
    lp2.configure({"watch": ["com.apple.mail"], "browsers": [BROWSER.bundle_id], "domain": True})
    assert lp2.tick()["domain"] is None and mail.urls_read == []
    blind = FakeSensors(ax=False)
    lp3, _ = loop(blind)
    on(lp3)
    assert lp3.tick()["domain"] is None and blind.urls_read == []


def test_turning_it_off_stops_the_reads():
    sensors = FakeSensors()
    lp, _ = loop(sensors)
    on(lp)
    lp.tick()
    lp.configure({"scroll": False, "domain": False})
    s = lp.tick()
    assert s["domain"] is None and s["scrollIdleS"] is None
    assert len(sensors.urls_read) == 1 and sensors.scroll_reads == 1


def test_bad_switch_values_are_ignored():
    lp, _ = loop(FakeSensors())
    lp.configure({"scroll": "yes", "domain": 1, "browsers": "com.apple.Safari"})
    assert lp.scroll is False and lp.domain is False and lp.browsers == set()


def test_examples():
    assert clean_domain("https://www.YouTube.com/shorts/abc") == "www.youtube.com"
    assert clean_domain("http://a.b.co.uk:80/") == "a.b.co.uk"
    assert clean_domain("https://user@host.example.org") == "host.example.org"
    assert clean_domain("https://bücher.de/x") == "xn--bcher-kva.de"
    for bad in ("file:///Users/me/a.pdf", "about:blank", "chrome://settings", "javascript:alert(1)", "https://localhost:3000", "http://127.0.0.1/", "http://[::1]/", "https://192.168.1.4", "http://printer.local/", "http://intranet/", "https://foo.internal/x", "x.com/path", "", None, 7):
        assert clean_domain(bad) is None, bad


@given(st.text(max_size=600))
def test_output_is_none_or_a_bare_lowercase_host(raw):
    out = clean_domain(raw)
    if out is not None:
        assert HOST.match(out) and len(out) <= MAX_DOMAIN
        assert out == out.lower() and out != "localhost" and not out.endswith(".local")
        try:
            ipaddress.ip_address(out)
            raise AssertionError("an IP address got through")
        except ValueError:
            pass


hosts = st.lists(st.from_regex(r"[a-zA-Z0-9]([a-zA-Z0-9-]{0,10}[a-zA-Z0-9])?", fullmatch=True), min_size=1, max_size=4).map(".".join)
tlds = st.sampled_from(["com", "org", "io", "co.uk", "dev", "local", "localhost", "1", "internal"])


@given(st.sampled_from(["http", "https", "HTTPS", "ftp", "file"]), st.one_of(st.none(), st.text(alphabet="abc:", max_size=8)), hosts, tlds, st.one_of(st.none(), st.integers(0, 65535)), st.text(max_size=40))
def test_urls_keep_only_their_host_and_cleaning_is_idempotent(scheme, user, host, tld, port, rest):
    url = f"{scheme}://{user + '@' if user else ''}{host}.{tld}{':' + str(port) if port is not None else ''}/{rest}"
    out = clean_domain(url)
    if out is not None:
        assert scheme.lower() in ("http", "https")
        assert out == f"{host}.{tld}".lower()
        assert ":" not in out and "/" not in out and "@" not in out
    assert clean_domain(out) == out


@given(st.text(max_size=300))
def test_cleaning_is_idempotent_on_any_text(raw):
    once = clean_domain(raw)
    assert clean_domain(once) == once


@given(st.one_of(st.none(), st.booleans(), st.floats(allow_nan=True, allow_infinity=True), st.integers(-(2**60), 2**60), st.text(max_size=5)))
def test_scroll_idle_is_none_or_in_range(value):
    out = clean_idle(value)
    assert out is None or (isinstance(out, float) and 0 <= out <= 86_400)
    s = build_sample(1, BROWSER, None, False, 1.0, None, True, scroll_idle_s=value, domain="https://example.com/a?b")
    assert s["scrollIdleS"] == out and s["domain"] == "example.com"
    assert len(json.dumps(s)) < 4096
