"""Run the parser and writer over real resumes in samples/ (gitignored, so usually local only)."""

from pathlib import Path

import pytest

from app.services.parsing import parse_docx
from app.services.writing import apply_changes
from tests.test_parsing import assert_locations_round_trip, assert_tree_invariants
from tests.test_writing import assert_round_trip, sample_change_set

SAMPLES_DIR = Path(__file__).resolve().parents[2] / "samples"
SAMPLE_FILES = sorted(SAMPLES_DIR.glob("*.docx")) if SAMPLES_DIR.is_dir() else []

pytestmark = [
    pytest.mark.skipif(not SAMPLE_FILES, reason="no .docx files in samples/"),
    pytest.mark.parametrize("path", SAMPLE_FILES, ids=lambda p: p.name),
]


def test_sample_resume_parses_consistently(path: Path) -> None:
    tree = parse_docx(path)

    assert tree.sections, "parser returned no sections"
    assert_locations_round_trip(path, tree)
    assert_tree_invariants(tree)


def test_sample_resume_round_trips_three_changes(path: Path, tmp_path: Path) -> None:
    original_bytes = path.read_bytes()
    change_set = sample_change_set(parse_docx(path))
    assert change_set, "no editable bullets or text found"

    warnings = apply_changes(path, change_set, tmp_path / "tailored.docx")

    assert path.read_bytes() == original_bytes
    assert_round_trip(path, tmp_path / "tailored.docx", change_set, warnings)
