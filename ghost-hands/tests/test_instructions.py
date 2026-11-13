"""The agent's instructions name key combos for the hero task's route; each must be one press_keys accepts."""

from ghost_hands.core.keys import parse_combo
from ghost_hands.server import INSTRUCTIONS

# Replace a field's value, move between form fields, and move a file in Finder (copy, then Move Item Here).
HERO_ROUTE_KEYS = ("cmd+a", "tab", "cmd+c", "cmd+alt+v")


def test_the_hero_route_keys_are_named_and_parse():
    for combo in HERO_ROUTE_KEYS:
        assert f'"{combo}"' in INSTRUCTIONS
        assert parse_combo(combo).format() == combo


def test_the_instructions_say_how_to_read_a_document_in_another_app():
    assert "open_app that app first" in INSTRUCTIONS
    assert "adds to what the field already holds" in INSTRUCTIONS
