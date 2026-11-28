import json
from pathlib import Path

import pytest

from app.llm.fake import FakeLLMClient
from app.schemas.tailoring import JDAnalysis
from app.services.jd_analysis import MIN_JD_CHARACTERS, JDTooShortError, analyze_jd

FIXTURES = Path(__file__).parent / "fixtures"
SAMPLE_JD_DIR = Path(__file__).resolve().parents[2] / "samples" / "jd"
SAMPLE_JDS = sorted(SAMPLE_JD_DIR.glob("*.txt")) if SAMPLE_JD_DIR.is_dir() else []

# A response that names things most JDs will not contain, to exercise grounding.
GENERIC_RESPONSE = json.dumps(
    {
        "role_title": "Chief Llama Officer",
        "required_skills": ["Quantum basket weaving"],
        "preferred_skills": [],
        "responsibilities": ["Herd llamas across the Andes"],
        "tools": ["LlamaDB"],
        "seniority": "Principal Llama",
    }
)


def test_golden_backend_engineer_jd() -> None:
    jd_text = (FIXTURES / "jd" / "backend_engineer.txt").read_text(encoding="utf-8")
    expected = JDAnalysis.model_validate_json((FIXTURES / "jd" / "backend_engineer.expected.json").read_text())
    fake = FakeLLMClient.from_fixtures(FIXTURES / "llm", "jd_analysis_backend")

    result = analyze_jd(jd_text, transport=fake)

    assert result == expected
    assert jd_text.strip() in fake.prompts[0]


def test_items_not_in_the_jd_are_dropped_not_inferred() -> None:
    jd_text = (FIXTURES / "jd" / "backend_engineer.txt").read_text(encoding="utf-8")
    inferred = json.dumps(
        {
            "role_title": "Backend Engineer II",  # not the stated title
            "required_skills": ["strong   PYTHON"],  # same words, different case and spacing
            "preferred_skills": ["Go"],
            "responsibilities": [],
            "tools": ["Docker"],  # commonly paired with Kubernetes, but not stated
            "seniority": "Mid-level",
        }
    )

    result = analyze_jd(jd_text, transport=FakeLLMClient([inferred]))

    assert result.role_title is None
    assert result.required_skills == ["strong   PYTHON"]
    assert result.preferred_skills == [] and result.tools == []
    assert result.seniority is None
    assert result.dropped_ungrounded == 4


@pytest.mark.parametrize("text", ["", "   ", "Senior engineer wanted. Python.", "x" * (MIN_JD_CHARACTERS - 1)])
def test_short_jds_are_rejected_before_calling_the_llm(text: str) -> None:
    fake = FakeLLMClient([])

    with pytest.raises(JDTooShortError, match=f"at least {MIN_JD_CHARACTERS} characters"):
        analyze_jd(text, transport=fake)

    assert fake.calls == 0


def test_length_check_ignores_surrounding_whitespace() -> None:
    # role_title is grounded (a substring of the padding) so this doesn't also trip the
    # "doesn't look like a job description" check this test isn't about.
    grounded_response = json.dumps({**json.loads(GENERIC_RESPONSE), "role_title": "yyyyy"})
    fake = FakeLLMClient([grounded_response])

    analyze_jd("\n\n" + "y" * MIN_JD_CHARACTERS + "\n\n", transport=fake)

    assert fake.calls == 1


@pytest.mark.skipif(not SAMPLE_JDS, reason="no .txt files in samples/jd/")
@pytest.mark.parametrize("path", SAMPLE_JDS, ids=lambda p: p.name)
def test_sample_jds_are_sent_whole_and_results_grounded(path: Path) -> None:
    jd_text = path.read_text(encoding="utf-8")
    fake = FakeLLMClient([GENERIC_RESPONSE])

    result = analyze_jd(jd_text, transport=fake)

    assert jd_text.strip() in fake.prompts[0]
    normalised_jd = " ".join(jd_text.casefold().split())
    for value in [result.role_title, result.seniority, *result.required_skills, *result.tools]:
        if value is not None:
            assert " ".join(value.casefold().split()) in normalised_jd
