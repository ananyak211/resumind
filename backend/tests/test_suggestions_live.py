"""End-to-end run against the real LLM (via OpenRouter) on each sample resume + JD pair.

Pairs are samples/<name>.docx with samples/jd/<name>.txt. Costs money, so it only
runs with RUN_LLM_INTEGRATION=1 and an API key:

    RUN_LLM_INTEGRATION=1 pytest tests/test_suggestions_live.py
"""

import os
from pathlib import Path

import pytest

from app.config import get_settings
from app.services.fact_check import check_deterministic
from app.services.parsing import parse_docx
from app.services.suggestions import generate_suggestions, nearby_context
from app.storage.base import MasterResume, StoredJD
from app.storage.memory import InMemoryJDStore, InMemoryResumeStore

SAMPLES_DIR = Path(__file__).resolve().parents[2] / "samples"
PAIRS = sorted(
    (resume, SAMPLES_DIR / "jd" / f"{resume.stem}.txt")
    for resume in SAMPLES_DIR.glob("*.docx")
    if (SAMPLES_DIR / "jd" / f"{resume.stem}.txt").is_file()
)

pytestmark = [
    pytest.mark.skipif(os.environ.get("RUN_LLM_INTEGRATION") != "1", reason="set RUN_LLM_INTEGRATION=1 to call the API"),
    pytest.mark.skipif(
        get_settings().openrouter_api_key is None and "OPENROUTER_API_KEY" not in os.environ, reason="no API key"
    ),
    pytest.mark.skipif(not PAIRS, reason="no samples/<name>.docx with matching samples/jd/<name>.txt"),
]


@pytest.mark.parametrize(("resume_path", "jd_path"), PAIRS, ids=[r.stem for r, _ in PAIRS])
def test_sample_pair_returns_only_fact_checked_suggestions(resume_path: Path, jd_path: Path) -> None:
    before = resume_path.read_bytes()
    resumes = InMemoryResumeStore([MasterResume(id=resume_path.stem, path=resume_path)])
    jds = InMemoryJDStore([StoredJD(id=jd_path.stem, text=jd_path.read_text(encoding="utf-8"))])

    result = generate_suggestions(resume_path.stem, jd_path.stem, resumes=resumes, jds=jds)

    tree = parse_docx(resume_path)
    blocks = {block.id: block for block in tree.iter_blocks()}
    not_supported = {r.text for r in result.not_supported}
    for suggestion in result.suggestions:
        assert suggestion.bullet_id in blocks
        assert suggestion.original == blocks[suggestion.bullet_id].text
        assert suggestion.suggested != suggestion.original
        assert suggestion.supporting_requirement not in not_supported
        context = [b.text for b in nearby_context(tree, suggestion.bullet_id)]
        assert check_deterministic(suggestion.original, suggestion.suggested, context).passed, suggestion.bullet_id
    assert resume_path.read_bytes() == before
