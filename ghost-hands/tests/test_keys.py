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
