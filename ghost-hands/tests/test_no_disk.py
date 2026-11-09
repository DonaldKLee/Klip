"""Security rule 8: screenshots are never written to disk. This guards the code, not one run."""
import ast
from pathlib import Path

from ghost_hands.core.errors import ErrorCode
from ghost_hands.core.tempsweep import sweep_leftovers

SRC = Path(__file__).resolve().parents[1] / "src" / "ghost_hands"
FILE_MAKERS = {"mkstemp", "mkdtemp", "mktemp", "NamedTemporaryFile", "TemporaryFile", "SpooledTemporaryFile", "TemporaryDirectory"}


def _python_files():
    return [p for p in SRC.rglob("*.py")]


def test_no_module_creates_temp_files():
    offenders = []
    for path in _python_files():
        tree = ast.parse(path.read_text(), filename=str(path))
        for node in ast.walk(tree):
            if isinstance(node, ast.Attribute) and node.attr in FILE_MAKERS:
                offenders.append(f"{path.name}:{node.lineno} uses {node.attr}")
            if isinstance(node, ast.ImportFrom) and node.module == "tempfile" and any(a.name in FILE_MAKERS for a in node.names):
                offenders.append(f"{path.name}:{node.lineno} imports a temp file maker")
    assert offenders == []


def test_nothing_runs_the_screencapture_tool():
    offenders = []
    for path in _python_files():
        tree = ast.parse(path.read_text(), filename=str(path))
        for node in ast.walk(tree):
            if isinstance(node, ast.Constant) and isinstance(node.value, str) and "screencapture" in node.value:
                offenders.append(f"{path.name}:{node.lineno}")
    assert offenders == []


def test_a_failed_capture_has_its_own_plain_error_code():
    assert ErrorCode.CAPTURE_FAILED == "CAPTURE_FAILED"


def test_sweep_removes_only_old_screenshot_files(tmp_path):
    (tmp_path / "kirogo-abc.png").write_bytes(b"x")
    (tmp_path / "kirogo-def.png").write_bytes(b"x")
    (tmp_path / "other.png").write_bytes(b"x")
    (tmp_path / "kirogo-note.txt").write_text("keep")
    assert sweep_leftovers(tmp_path) == 2
    assert sorted(p.name for p in tmp_path.iterdir()) == ["kirogo-note.txt", "other.png"]


def test_sweep_never_raises(tmp_path):
    assert sweep_leftovers(tmp_path / "does-not-exist") == 0
