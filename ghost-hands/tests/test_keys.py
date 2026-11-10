import pytest
from hypothesis import given, strategies as st

from ghost_hands.core.errors import ToolError
from ghost_hands.core.keys import KEY_CODES, MODIFIER_ORDER, KeyCombo, parse_combo

combos = st.builds(
    KeyCombo,
    modifiers=st.frozensets(st.sampled_from(MODIFIER_ORDER)),
    key=st.sampled_from(sorted(KEY_CODES)),
)


@given(combos)
def test_parse_format_round_trip(combo):
    assert parse_combo(combo.format()) == combo


@given(combos, st.sampled_from(["upper", "spaces", "alias"]))
def test_spelling_variants_parse_to_the_same_combo(combo, variant):
    text = combo.format()
    if variant == "upper":
        text = text.upper()
    elif variant == "spaces":
        text = " + ".join(text.split("+"))
    else:
        text = text.replace("cmd", "command").replace("alt", "option")
    assert parse_combo(text) == combo


@given(st.text(alphabet="abcdefghijklmnopqrstuvwxyz", min_size=2, max_size=12))
def test_unknown_keys_are_rejected(word):
    from ghost_hands.core.keys import KEY_ALIASES, MODIFIER_ALIASES

    if word in KEY_CODES or word in KEY_ALIASES or word in MODIFIER_ALIASES:
        return
    with pytest.raises(ToolError):
        parse_combo(f"cmd+{word}")


@pytest.mark.parametrize("text", ["", "cmd", "cmd+shift", "a+b", "cmd++a", "+"])
def test_needs_exactly_one_main_key(text):
    with pytest.raises(ToolError):
        parse_combo(text)


# Security rule 1: the policy engine must hear about every character that can submit a form.
# `type_char` presses Return for "\n" only; any other line break goes out as a Unicode string,
# which many apps treat as Return too. Found by the policy-auditor agent.
from ghost_hands.core.keys import LINE_BREAKS, has_line_break  # noqa: E402


@given(st.text(), st.sampled_from(sorted(LINE_BREAKS)), st.integers(min_value=0, max_value=50))
def test_any_line_break_anywhere_is_reported(text, brk, at):
    at = min(at, len(text))
    assert has_line_break(text[:at] + brk + text[at:])


@given(st.text().filter(lambda t: not any(c in LINE_BREAKS for c in t)))
def test_text_without_a_line_break_is_not_reported(text):
    assert not has_line_break(text)
